import "server-only";
import type { DateFixKind, DateFixRequest, DateFixSide, LatePaymentAction, LatePaymentRow } from "@/data/contracts/late-payment";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import type { Contract } from "@/modules/contracts/types";
import { approvedCollectionMilestone, exceedsLateLimit, lateSummary, netVerifiedCentavos } from "@/modules/finance/rules";
import type { Payment } from "@/modules/finance/types";
import { canSeeContractRecord } from "@/modules/identity/record-scope";
import { computeValidityEnd, deemedClaimDate, extraYearsOf } from "@/modules/membership/rules";
import type { Membership } from "@/modules/membership/types";
import { parseManilaDateOnly } from "@/shared/lib/dates";
import { humanize } from "@/shared/lib/humanize";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { dbRead, listAll } from "@/server/db";
import {
  contractColumns, loadContract, loadCustomers, loadMembership, loadMemberships, loadPaymentsOfContract,
} from "@/server/repositories/records";
import { assertSecondPerson, conflict, invalid, newId, notFound, nowIso, today, transact, type AuditSpec } from "@/server/services/common";
import { saveLateReview, withLateHold } from "@/server/services/late-hold";

type Payload = { paymentId?: string; seq?: number; label: string; from: string | null; to: string };
type RequestRow = {
  id: string; contract: { id: string } | null; kind: string; status: string; payload: Payload;
  reason: string; proofReference: string; requestedByUser: string; decision: DateFixRequest["decision"]; createdAt: string;
};
const REQUEST_FIELDS = "id contract { id } kind status payload reason proofReference requestedByUser decision createdAt";

async function requestsOf(contractId: string): Promise<RequestRow[]> {
  return listAll<RequestRow>("vipServiceRequests", REQUEST_FIELDS, { where: '{ contract: { id: { eq: $c } }, kind: { in: ["payment_date", "due_date"] } }', orderBy: "[{ createdAt: DESC }, { id: ASC }]", variableDefinitions: "$c: UUID!", variables: { c: contractId } });
}

/** The corrected receipts and schedule, without saving anything. The counted month never moves (doc 07, 2026-12-27). */
function corrected(contract: Contract, payments: Payment[], kind: DateFixKind, payload: Payload) {
  if (kind === "due_date") {
    return { contract: { ...contract, schedule: contract.schedule.map((line) => (line.seq === payload.seq ? { ...line, dueDate: payload.to } : line)) }, payments };
  }
  return {
    contract,
    payments: payments.map((payment) => {
      if (payment.id !== payload.paymentId) return payment;
      const counted = payment.countedDate ?? payment.paidDate;
      const follows = counted === payment.paidDate && counted.slice(0, 7) === payload.to.slice(0, 7);
      return { ...payment, paidDate: payload.to, countedDate: follows ? payload.to : counted };
    }),
  };
}

const settlementOf = (contract: Contract, payments: Payment[]): string | null => {
  const milestone = approvedCollectionMilestone(contract.priceCentavos, payments, 10_000);
  return milestone ? milestone.countedDate ?? milestone.date : null;
};

/** A deemed card claim follows the settlement date, so a moved settlement moves the claim and the validity. */
function cardAfter(contract: Contract, membership: Membership, settlement: string | null) {
  const unchanged = { cardClaimDate: membership.cardClaimDate, cardClaimKind: membership.cardClaimKind, validityEndDate: membership.validityEndDate };
  if (membership.cardClaimKind !== "deemed" || !settlement || settlement === membership.fullSettlementDate) return unchanged;
  const deadline = deemedClaimDate(settlement);
  const years = (contract as Contract & { validityYears?: number }).validityYears;
  if (!deadline || deadline > today() || !years) return { cardClaimDate: null, cardClaimKind: null, validityEndDate: null };
  return { cardClaimDate: deadline, cardClaimKind: "deemed" as const, validityEndDate: computeValidityEnd(deadline, years + extraYearsOf(membership.cardState)) };
}

function effectOf(contract: Contract, membership: Membership, payments: Payment[], kind: DateFixKind, payload: Payload) {
  const side = (at: { contract: Contract; payments: Payment[] }, settlement: string | null, validUntil: string | null | undefined): DateFixSide => {
    const summary = lateSummary(at.contract, at.payments, today());
    return { count: summary.count, days: summary.days, overLimit: exceedsLateLimit(summary), fullSettlementDate: settlement, validUntil: validUntil ?? null };
  };
  const next = corrected(contract, payments, kind, payload);
  const before = settlementOf(contract, payments);
  const after = settlementOf(next.contract, next.payments);
  // The stored settlement date only moves when the correction moves it.
  const moved = before !== after;
  const card = cardAfter(contract, membership, moved ? after : membership.fullSettlementDate ?? null);
  return {
    next,
    settlement: moved ? after : membership.fullSettlementDate ?? null,
    card,
    effect: {
      before: side({ contract, payments }, membership.fullSettlementDate ?? null, membership.validityEndDate),
      after: side(next, moved ? after : membership.fullSettlementDate ?? null, card.validityEndDate),
    },
  };
}

function toRequest(row: RequestRow): DateFixRequest {
  return {
    id: row.id, kind: row.kind as DateFixKind, status: row.status as DateFixRequest["status"], label: row.payload.label,
    from: row.payload.from, to: row.payload.to, reason: row.reason, proofReference: row.proofReference,
    requestedBy: row.requestedByUser, decision: row.decision ?? null,
  };
}

async function visible(actor: Actor, membershipId: string) {
  const membership = await loadMembership(membershipId);
  if (!membership) throw notFound("Membership");
  const found = await loadContract(membership.contractId);
  if (!found || !canSeeContractRecord(actor.identity, found.contract)) throw notFound("Membership");
  return { membership, contract: found.contract, version: found.version };
}

async function build(actor: Actor, stored: Membership, contract: Contract, customerName: string): Promise<LatePaymentRow> {
  const payments = await loadPaymentsOfContract(contract.id, null);
  const membership = await withLateHold(actor, stored, contract, payments);
  const requests = await requestsOf(contract.id);
  return {
    membershipId: membership.id, contractId: contract.id, customerName, cardId: membership.cardId,
    late: lateSummary(contract, payments, today()),
    review: membership.lateReview ?? null,
    receipts: payments.filter((payment) => netVerifiedCentavos(payment) > 0).map((payment) => ({
      id: payment.id, label: `${payment.referenceNo ?? "Receipt"} · ${humanize(payment.purpose)}`, paidDate: payment.paidDate, amountCentavos: netVerifiedCentavos(payment),
    })),
    dueDates: contract.schedule.map((line) => ({ seq: line.seq, label: line.label, dueDate: line.dueDate, amountCentavos: line.amountCentavos })),
    requests: requests.map((row) => ({
      ...toRequest(row),
      effect: row.status === "pending" ? effectOf(contract, membership, payments, row.kind as DateFixKind, row.payload).effect : null,
    })),
  };
}

/** Memberships with any lateness, a missing due date, a review or a date fix (doc 09, 2026-12-27). */
export async function list(actor: Actor): Promise<LatePaymentRow[]> {
  requireModuleAction(actor, "stay-points", "view");
  const [memberships, customers] = await Promise.all([loadMemberships(), loadCustomers()]);
  const names = new Map(customers.map((customer) => [customer.id, customer.displayName]));
  const rows: LatePaymentRow[] = [];
  for (const membership of memberships) {
    if (membership.status === "cancelled") continue;
    const found = await loadContract(membership.contractId);
    if (!found || !canSeeContractRecord(actor.identity, found.contract)) continue;
    const row = await build(actor, membership, found.contract, names.get(membership.customerId) ?? "Unknown customer");
    if (row.late.count || row.late.noDueDate.length || row.review || row.requests.length) rows.push(row);
  }
  return rows;
}

async function rowFor(actor: Actor, membershipId: string): Promise<LatePaymentRow> {
  const { membership, contract } = await visible(actor, membershipId);
  const name = (await loadCustomers()).find((customer) => customer.id === membership.customerId)?.displayName ?? "Unknown customer";
  return build(actor, membership, contract, name);
}

async function requestFix(actor: Actor, input: Extract<LatePaymentAction, { action: "request-fix" }>): Promise<LatePaymentRow> {
  requireOperation(actor, "vip.datefix.request");
  const { membership, contract } = await visible(actor, input.membershipId);
  const reason = input.reason.trim();
  const proofReference = input.proofReference.trim();
  if (!reason) throw invalid("Enter the reason for the correction.", { reason: "Enter the reason." });
  if (!proofReference) throw invalid("Enter where the proof is kept.", { proofReference: "Enter the proof reference." });
  if (!parseManilaDateOnly(input.newDate)) throw invalid("Enter the correct date.", { newDate: "Enter the correct date." });
  let payload: Payload;
  if (input.kind === "payment_date") {
    const payment = (await loadPaymentsOfContract(contract.id, null)).find((item) => item.id === input.target);
    if (!payment || payment.status !== "verified") throw invalid("Choose an approved receipt of this contract.", { target: "Choose a receipt." });
    if (input.newDate > today()) throw invalid("A receipt date cannot be in the future.", { newDate: "A receipt date cannot be in the future." });
    payload = { paymentId: payment.id, label: payment.referenceNo ?? "Receipt", from: payment.paidDate, to: input.newDate };
  } else {
    if (contract.status !== "finalized") throw conflict("not_finalized", "Only a finalized contract needs a date fix. Edit the draft instead.");
    const line = contract.schedule.find((item) => String(item.seq) === input.target);
    if (!line) throw invalid("Choose a payment of the schedule.", { target: "Choose a payment." });
    payload = { seq: line.seq, label: line.label, from: line.dueDate, to: input.newDate };
  }
  if (payload.from === payload.to) throw invalid("The new date is the same as the current one.", { newDate: "Enter a different date." });
  const open = (await requestsOf(contract.id)).some((row) => row.status === "pending" && row.payload.paymentId === payload.paymentId && row.payload.seq === payload.seq);
  if (open) throw conflict("fix_pending", "A date fix for this item is already waiting for approval.");
  const id = newId();
  await transact(actor, {
    variableDefinitions: "$d: VipServiceRequest_Data!",
    fields: "request: vipServiceRequest_insert(data: $d)",
    variables: { d: { id, contractId: contract.id, kind: input.kind, status: "pending", payload, reason, proofReference, requestedByUser: actor.userId } },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.DATE_FIX_REQUESTED, entityType: "membership", entityId: membership.id, details: { module: "stay-points", displayReference: payload.label, previousValue: payload.from ?? "", newValue: payload.to, reason: `${reason} Proof: ${proofReference}`, relatedRecordIds: [id, contract.id] } }],
  });
  return rowFor(actor, membership.id);
}

const DECIDE = 'request: vipServiceRequest_updateMany(where: { id: { eq: $fix }, status: { eq: "pending" } }, data: { status: $status, decision: $decision }) @check(expr: "this == 1", message: "ALREADY_DECIDED")';

async function decideFix(actor: Actor, input: Extract<LatePaymentAction, { action: "decide-fix" }>): Promise<LatePaymentRow> {
  requireOperation(actor, "vip.datefix.approve");
  const request = (await dbRead<{ vipServiceRequest: RequestRow | null }>(`query($id: UUID!) { vipServiceRequest(id: $id) { ${REQUEST_FIELDS} } }`, { id: input.requestId })).vipServiceRequest;
  if (!request || request.status !== "pending" || request.kind === "card_replacement") throw conflict("not_pending", "Choose a date fix that is waiting for approval.");
  const membershipRow = (await loadMemberships()).find((item) => item.contractId === request.contract?.id);
  if (!membershipRow) throw notFound("Membership");
  const { membership, contract, version } = await visible(actor, membershipRow.id);
  const note = input.note.trim();
  assertSecondPerson(actor, request.requestedByUser, note);
  if (!input.approved && !note) throw invalid("Enter why the date fix is rejected.", { note: "Enter a reason." });
  const decision = { actorId: actor.userId, date: today(), note };
  const decided = { fix: request.id, status: input.approved ? "approved" : "rejected", decision };
  const audit: AuditSpec[] = [{ action: input.approved ? BUSINESS_AUDIT_ACTIONS.DATE_FIX_APPROVED : BUSINESS_AUDIT_ACTIONS.DATE_FIX_REJECTED, entityType: "membership", entityId: membership.id, details: { module: "stay-points", displayReference: request.payload.label, previousValue: request.payload.from ?? "", newValue: request.payload.to, reason: note || request.reason, relatedRecordIds: [request.id, contract.id] } }];
  const markers = { ALREADY_DECIDED: conflict("already_decided", "This date fix was decided by someone else."), STALE_CONTRACT: conflict("retry", "The contract changed. Reload and try again.") };
  if (!input.approved) {
    await transact(actor, { variableDefinitions: "$fix: UUID!, $status: String!, $decision: Any!", fields: DECIDE, variables: decided, audit, markers });
    return rowFor(actor, membership.id);
  }
  const payments = await loadPaymentsOfContract(contract.id, null);
  const kind = request.kind as DateFixKind;
  const current = kind === "due_date"
    ? contract.schedule.find((line) => line.seq === request.payload.seq)?.dueDate ?? null
    : payments.find((payment) => payment.id === request.payload.paymentId && payment.status === "verified")?.paidDate;
  if (current !== request.payload.from) throw conflict("date_changed", "This date changed after the request. Reject it and make a new one.");
  const { next, settlement, card } = effectOf(contract, membership, payments, kind, request.payload);
  const definitions = ["$fix: UUID!", "$status: String!", "$decision: Any!", "$contract: UUID!", "$version: Int!", "$next: Int!"];
  const fields = [DECIDE];
  const variables: Record<string, unknown> = { ...decided, contract: contract.id, version, next: version + 1 };
  const note2 = `${request.payload.label}: ${request.payload.from ?? "no date"} to ${request.payload.to}. ${request.reason}`;
  let contractData = "collectionVersion: $next";
  if (kind === "due_date") {
    contract.history.push({ at: nowIso(), actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.DATE_FIX_APPROVED, note: note2 });
    definitions.push("$details: Any!");
    variables["details"] = contractColumns({ ...next.contract, history: contract.history }).details;
    contractData += ", details: $details";
  } else {
    const payment = next.payments.find((item) => item.id === request.payload.paymentId)!;
    const stored = await dbRead<{ payment: { details: Record<string, unknown> | null } | null }>(`query($id: UUID!) { payment(id: $id) { details } }`, { id: payment.id });
    const event = { at: nowIso(), actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.DATE_FIX_APPROVED, note: note2 };
    definitions.push("$payment: UUID!", "$paid: Date!", "$counted: Date!", "$paymentDetails: Any!");
    Object.assign(variables, { payment: payment.id, paid: payment.paidDate, counted: payment.countedDate, paymentDetails: { ...(stored.payment?.details ?? {}), history: [...payment.history, event] } });
    fields.push("payment: payment_update(id: $payment, data: { paidDate: $paid, countedDate: $counted, details: $paymentDetails })");
  }
  fields.push(`bump: contract_updateMany(where: { id: { eq: $contract }, collectionVersion: { eq: $version } }, data: { ${contractData} }) @check(expr: "this == 1", message: "STALE_CONTRACT")`);
  if (settlement !== (membership.fullSettlementDate ?? null)) {
    definitions.push("$member: UUID!", "$settlement: Date", "$claim: Date", "$kind: String", "$end: Date");
    Object.assign(variables, { member: membership.id, settlement, claim: card.cardClaimDate ?? null, kind: card.cardClaimKind ?? null, end: card.validityEndDate ?? null });
    fields.push("member: membership_updateMany(where: { id: { eq: $member } }, data: { fullSettlementDate: $settlement, cardClaimDate: $claim, cardClaimKind: $kind, validityEndDate: $end, version_update: { inc: 1 } })");
  }
  await transact(actor, { variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables, audit, markers });
  return rowFor(actor, membership.id);
}

async function review(actor: Actor, input: Extract<LatePaymentAction, { action: "recheck" | "confirm-loss" }>): Promise<LatePaymentRow> {
  requireOperation(actor, "vip.latepay.review");
  const { membership, contract } = await visible(actor, input.membershipId);
  if (membership.lateReview?.status !== "held") throw conflict("not_held", "This membership has no late payment hold to review.");
  const summary = lateSummary(contract, await loadPaymentsOfContract(contract.id, null), today());
  const base = { date: today(), count: summary.count, days: summary.days, actorId: actor.userId };
  if (input.action === "recheck") {
    if (exceedsLateLimit(summary)) throw conflict("still_late", `Still over the limit: ${summary.count} late payments, ${summary.days} days. Approve a date fix first, or confirm the loss.`);
    await saveLateReview(actor, membership, { ...base, status: "cleared" }, BUSINESS_AUDIT_ACTIONS.LATE_PAYMENT_RECHECKED);
  } else {
    const reason = input.reason.trim();
    if (!reason) throw invalid("Enter a written reason.", { reason: "Enter a written reason." });
    await saveLateReview(actor, membership, { ...base, status: "lost", reason }, BUSINESS_AUDIT_ACTIONS.LATE_PAYMENT_LOSS_CONFIRMED);
  }
  return rowFor(actor, membership.id);
}

export async function act(actor: Actor, input: LatePaymentAction): Promise<LatePaymentRow> {
  requireModuleAction(actor, "stay-points", "view");
  switch (input.action) {
    case "request-fix": return requestFix(actor, input);
    case "decide-fix": return decideFix(actor, input);
    case "recheck":
    case "confirm-loss": return review(actor, input);
    default: throw invalid("Choose a valid late payment action.");
  }
}
