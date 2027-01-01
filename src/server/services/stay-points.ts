import "server-only";
import type { MembershipPoints, StayPointsAction } from "@/data/contracts/stay-points";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { portalNotice } from "@/modules/customer-portal/access";
import { pointsUse } from "@/modules/customer-portal/points-use";
import { receiptKey } from "@/modules/customer-portal/receipts";
import { canSeeContractRecord } from "@/modules/identity/record-scope";
import type { Membership } from "@/modules/membership/types";
import { WAIVER_GROUNDS } from "@/modules/stay-points/types";
import { addDaysToDate, parseManilaDateOnly } from "@/shared/lib/dates";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { dbRead, listAll, uniqueViolation } from "@/server/db";
import { centavosToInt64, int64ToCentavos } from "@/server/money";
import {
  loadContract, loadCustomers, loadLedgerEntries, loadMembership, loadMembershipForContract, loadMembershipSpends, loadMemberships, loadMovements, loadWaiversOfMembership,
} from "@/server/repositories/records";
import { assertSecondPerson, conflict, invalid, newId, notFound, today, transact, versionedUpdate } from "@/server/services/common";
import { nextFreeCashDocumentNo, paperNumberTaken } from "@/server/services/payments";
import { PAPER_CLAIM_DEFINITION, PAPER_CLAIM_FIELD, paperNumberClaim, paperNumberConflict, paperNumberSequenceConflict } from "@/server/services/paper-numbers";
import { resolveCardCode } from "@/server/services/card-scan";
import { declineReceipt, loadWaitingReceipt, saveReceiptFields } from "@/server/services/portal-receipts";
import { ledgerOf } from "@/server/services/stay-ledger";
import { loadRecords } from "@/server/services/vip-work/store";

/** What the view of every card needs, so a list reads it once. */
async function sharedFacts(membershipId?: string) {
  const [customers, stays, slips] = await Promise.all([loadCustomers(), loadRecords("stay", { membershipId }), loadRecords("slip", { membershipId })]);
  return { customers, stays, slips };
}

/** The membership's points view for one visible membership; null when the viewer may not see its contract. */
async function build(actor: Actor, membership: Membership, shared?: Awaited<ReturnType<typeof sharedFacts>>): Promise<MembershipPoints | null> {
  const contract = await loadContract(membership.contractId);
  if (!contract || !canSeeContractRecord(actor.identity, contract.contract)) return null;
  const [{ spends, refunds }, waivers, movements, { customers, stays, slips }] = await Promise.all([loadMembershipSpends(membership.id), loadWaiversOfMembership(membership.id), loadMovements(membership.id), shared ?? sharedFacts(membership.id)]);
  const ledger = await ledgerOf(actor, membership, contract.contract);
  const ofCard = (item: { membershipRef: string | null }) => item.membershipRef === membership.id;
  const customer = customers.find((item) => item.id === membership.customerId);
  const replaced = contract.contract.replacesContractId ? await loadMembershipForContract(contract.contract.replacesContractId) : null;
  const heldFromOldCard = replaced ? (await loadLedgerEntries(replaced.id)).filter((entry) => entry.type === "held").reduce((sum, entry) => sum + entry.points, 0) : 0;
  return {
    // Once the Upgrade Agreement points are credited, nothing is held any more.
    heldFromOldCard: ledger?.entries.some((entry) => entry.type === "carry_in" && entry.tranche === 0) ? 0 : heldFromOldCard,
    membershipId: membership.id, customerName: customer?.displayName ?? "Unknown customer", productCode: membership.productCode,
    cardId: membership.cardId, status: membership.status, financialHold: membership.financialHold, cardClaimDate: membership.cardClaimDate, spends, refunds, waivers, ledger,
    uses: pointsUse(movements, stays.filter(ofCard), slips.filter(ofCard), today()).map(({ customerId: _holder, ...line }) => line),
  };
}

export async function list(actor: Actor): Promise<MembershipPoints[]> {
  requireModuleAction(actor, "stay-points", "view");
  const memberships = (await loadMemberships()).filter((item) => item.cardId);
  const shared = await sharedFacts();
  const rows: MembershipPoints[] = [];
  for (const membership of memberships) {
    const row = await build(actor, membership, shared);
    // Record scope: a membership the viewer may not see is simply absent, never a failed list (doc 09 §22).
    if (row) rows.push(row);
  }
  return rows;
}

export async function venues(actor: Actor) {
  requireOperation(actor, "stay-points.enter");
  requireModuleAction(actor, "stay-points", "create");
  const outlets = await listAll<{ id: string; name: string; type: string; status: string }>("outlets", "id name type status");
  return outlets.filter((outlet) => outlet.status === "active").map(({ id, name, type }) => ({ id, name, type: type as never }));
}

type NewBill = {
  membershipId: string; venueId: string; date: string; grossCentavos: number; excludedCentavos: number;
  holder: "primary" | "supplementary"; description: string;
  /** The paper or POS receipt number; empty to have the system issue one. */
  reference: string;
  /** The member app receipt this bill saves, marked in the same transaction. */
  receiptId?: string;
  /** The card was found by scanning its QR code. */
  scanned?: boolean;
};

/** Saves one checked bill as submitted, claiming its receipt number in the same transaction. */
export async function insertBill(actor: Actor, bill: NewBill): Promise<void> {
  const supplied = bill.reference;
  const id = newId();
  const saved = bill.receiptId ? saveReceiptFields(bill.receiptId, id, actor) : null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const reference = supplied || await nextFreeCashDocumentNo(bill.date, "stay_points_bill");
    const claim = paperNumberClaim(reference, bill.date, attempt);
    try {
      await transact(actor, {
        variableDefinitions: `$d: ResortSpend_Data!, ${PAPER_CLAIM_DEFINITION}${saved ? `, ${saved.definitions}` : ""}`,
        fields: `bill: resortSpend_insert(data: $d)\n${PAPER_CLAIM_FIELD}\n${saved?.fields ?? ""}`,
        variables: {
          d: {
            id, membershipId: bill.membershipId, venueId: bill.venueId, date: bill.date,
            grossCentavos: centavosToInt64(bill.grossCentavos), excludedCentavos: centavosToInt64(bill.excludedCentavos),
            amountCentavos: centavosToInt64(bill.grossCentavos - bill.excludedCentavos),
            status: "submitted", verificationRef: reference, holder: bill.holder, description: bill.description.trim(),
            enteredById: actor.userId, refunds: [],
          },
          claim: claim.data, ...saved?.variables,
        },
        markers: saved?.markers,
        audit: [{ action: BUSINESS_AUDIT_ACTIONS.RESORT_BILL_ENTERED, entityType: "resort-spend", entityId: id, details: { module: "stay-points", displayReference: reference, newValue: "submitted", relatedRecordIds: [bill.membershipId], ...(bill.scanned ? { reason: "Card QR code scanned" } : {}) } },
          ...(bill.receiptId ? [{ action: BUSINESS_AUDIT_ACTIONS.MEMBER_RECEIPT_SAVED, entityType: "member-receipt", entityId: bill.receiptId, details: { module: "stay-points" as const, displayReference: reference, previousValue: "sent", newValue: "saved", relatedRecordIds: [bill.membershipId, id] } }] : [])],
      });
      return;
    } catch (error) {
      // The bill is written before the claim, so two people saving one number at the same moment can meet either guard.
      if (paperNumberConflict(error) || uniqueViolation(error) === BILL_NUMBER_INDEX) {
        if (supplied) throw conflict("duplicate_number", "This official receipt number is already used.");
        continue;
      }
      if (paperNumberSequenceConflict(error)) continue;
      throw error;
    }
  }
  throw conflict("number_busy", "Could not assign a receipt number. Try again.");
}

/** Bill entry, approval, refund and Compassionate Waiver actions (doc 09 §11–14). */
export async function act(actor: Actor, input: StayPointsAction): Promise<MembershipPoints> {
  switch (input.action) {
    case "enter": {
      requireOperation(actor, "stay-points.enter");
      requireModuleAction(actor, "stay-points", "create");
      // A scanned code opens this one card for this one bill, so counter staff need no access to other records (doc 10, staff QR rules).
      const membership = input.scannedCode ? await scannedMembership(input.scannedCode, input.membershipId) : await loadVisibleMembershipFor(actor, input.membershipId);
      const contract = (await loadContract(membership.contractId))!.contract;
      const receipt = input.receiptId ? await loadWaitingReceipt(input.receiptId) : null;
      if (receipt && receipt.membershipId !== membership.id) throw notFound("Receipt");
      if (!membership.cardId) throw conflict("no_card", "The membership has no VIP Number.");
      if (membership.cardState?.stopped) throw conflict("card_stopped", "This card is stopped. Approve its replacement first.");
      if (!parseManilaDateOnly(input.date) || input.date > today()) throw invalid("Enter a valid bill date on or before today.", { date: "Enter a valid bill date on or before today." });
      const outlet = (await listAll<{ id: string; status: string }>("outlets", "id status")).find((row) => row.id === input.venueId && row.status === "active");
      if (!outlet) throw invalid("Select an AFhomes Direct Operation.", { venueId: "Select an AFhomes Direct Operation." });
      const allowsSupplementary = (contract.benefits?.supplementaryHolders ?? 0) > 0;
      if (input.holder !== "primary" && !(input.holder === "supplementary" && allowsSupplementary)) {
        throw invalid("Only a membership whose product allows an extra cardholder can use extra cardholder spend.");
      }
      if (![input.grossCentavos, input.excludedCentavos].every(Number.isSafeInteger) || input.grossCentavos <= 0
        || input.excludedCentavos < 0 || input.excludedCentavos >= input.grossCentavos) {
        throw invalid("Enter a positive gross amount and exclusions below the gross amount.");
      }
      // A receipt from a member keeps its own printed number, so the same paper is never counted twice.
      const supplied = receipt?.receiptNumber ?? input.reference?.trim() ?? "";
      if (supplied && (await paperNumberTaken(supplied) || await onCardAlready(membership.id, supplied))) throw conflict("duplicate_number", "This official receipt number is already used.");
      await insertBill(actor, { ...input, membershipId: membership.id, reference: supplied, receiptId: receipt?.id, scanned: Boolean(input.scannedCode) });
      return (await build(actor, (await loadMembership(membership.id))!)) ?? hiddenRecord(membership);
    }
    case "approve": {
      requireOperation(actor, "stay-points.approve");
      const spend = await loadSpendRow(input.spendId);
      const membership = await loadVisibleMembershipFor(actor, spend.membershipId);
      if (spend.status === "submitted") {
        await transact(actor, {
          variableDefinitions: "$id: UUID!, $by: UUID!, $at: Date!",
          fields: 'row: resortSpend_updateMany(where: { id: { eq: $id }, status: { eq: "submitted" } }, data: { status: "verified", approvedById: $by, approvedDate: $at })\nquery @redact { s: resortSpend(id: $id) @check(expr: "response.row == 1", message: "ALREADY_DECIDED") { id } }',
          variables: { id: spend.id, by: actor.userId, at: today() },
          audit: [{ action: BUSINESS_AUDIT_ACTIONS.RESORT_BILL_APPROVED, entityType: "resort-spend", entityId: spend.id, details: { module: "stay-points", displayReference: spend.verificationRef, previousValue: "submitted", newValue: "verified", relatedRecordIds: [membership.id], reason: spend.enteredBy === actor.userId ? "Self-approval. The approver also entered this bill." : undefined } }],
          markers: { ALREADY_DECIDED: conflict("already_decided", "This bill was decided by someone else.") },
        });
      } else if (spend.status !== "verified") {
        throw conflict("not_approvable", "Only submitted resort bills can be approved.");
      }
      // A bill approved late still releases a due tranche on its approval date (owner ruling 2026-11-19);
      // ledgerOf persists the release and its audit.
      await ledgerOf(actor, membership, (await loadContract(membership.contractId))!.contract);
      return (await build(actor, membership))!;
    }
    case "decline": {
      requireOperation(actor, "stay-points.approve");
      const spend = await loadSpendRow(input.spendId);
      const membership = await loadVisibleMembershipFor(actor, spend.membershipId);
      if (spend.status !== "submitted") throw conflict("not_declinable", "Only a bill that is not approved yet can be declined. Record a refund for an approved bill.");
      const reason = input.reason.trim();
      if (!reason) throw invalid("Enter a reason.", { reason: "Enter a reason." });
      await transact(actor, {
        variableDefinitions: "$id: UUID!",
        fields: 'row: resortSpend_updateMany(where: { id: { eq: $id }, status: { eq: "submitted" } }, data: { status: "voided" }) @check(expr: "this == 1", message: "ALREADY_DECIDED")',
        variables: { id: spend.id },
        audit: [{ action: BUSINESS_AUDIT_ACTIONS.RESORT_BILL_DECLINED, entityType: "resort-spend", entityId: spend.id, details: { module: "stay-points", displayReference: spend.verificationRef, previousValue: "submitted", newValue: "voided", reason, relatedRecordIds: [membership.id] } }],
        markers: { ALREADY_DECIDED: conflict("already_decided", "This bill was decided by someone else.") },
      });
      return (await build(actor, membership))!;
    }
    case "decline-receipt": {
      requireOperation(actor, "stay-points.approve");
      const receipt = await loadWaitingReceipt(input.receiptId);
      const membership = await loadVisibleMembershipFor(actor, receipt.membershipId);
      await declineReceipt(actor, receipt, input.reason);
      return (await build(actor, membership))!;
    }
    case "refund": {
      requireOperation(actor, "stay-points.refund");
      requireModuleAction(actor, "stay-points", "delete");
      const spend = await loadSpendRow(input.spendId);
      const membership = await loadVisibleMembershipFor(actor, spend.membershipId);
      if (spend.status !== "verified") throw conflict("not_verified", "Only approved resort bills can be refunded.");
      if (!parseManilaDateOnly(input.date) || input.date < spend.date || input.date > today()) throw invalid("Enter a refund date from the bill date through today.", { date: "Enter a refund date from the bill date through today." });
      const refunded = spend.refunds.reduce((sum, item) => sum + Number(item.amountCentavos), 0);
      if (!Number.isSafeInteger(input.amountCentavos) || input.amountCentavos <= 0 || input.amountCentavos > spend.amountCentavos - refunded) {
        throw invalid("The refund must be positive and cannot exceed the remaining qualifying amount.");
      }
      const reason = input.reason.trim();
      if (!reason) throw invalid("Enter a reason for the refund.", { reason: "Enter a reason for the refund." });
      // Record a gift earned before the refund's own date: a refund never takes back an earned gift (doc 09 §13.3). A gift of that
      // date or later is decided after the refund is saved, because the refund counts against it (§13.2).
      await ledgerOf(actor, membership, (await loadContract(membership.contractId))!.contract, today(), input.date);
      const refunds = [...spend.refunds, { id: newId(), spendId: spend.id, date: input.date, amountCentavos: input.amountCentavos, reason, actorId: actor.userId }];
      await transact(actor, {
        variableDefinitions: "$id: UUID!, $v: Int!, $refunds: Any!",
        fields: versionedUpdate("resortSpend", "row", "id", "v", "refunds: $refunds"),
        variables: { id: spend.id, v: spend.version, refunds },
        audit: [{ action: BUSINESS_AUDIT_ACTIONS.RESORT_BILL_REFUNDED, entityType: "resort-spend", entityId: spend.id, details: { module: "stay-points", displayReference: spend.verificationRef, newValue: String(input.amountCentavos), reason, relatedRecordIds: [membership.id] } }],
      });
      return (await build(actor, membership))!;
    }
    case "request-waiver": {
      requireOperation(actor, "stay-points.waiver");
      const membership = await loadVisibleMembershipFor(actor, input.membershipId);
      const ledger = await ledgerOf(actor, membership, (await loadContract(membership.contractId))!.contract);
      const tranche = ledger?.tranches.find((item) => item.number === input.tranche);
      if (!tranche || tranche.releaseDate || tranche.status === "forfeited") throw conflict("not_eligible", "Select a yearly gift that is still eligible for an exception.");
      if (!parseManilaDateOnly(input.date) || input.date <= tranche.dueDate || input.date > (addDaysToDate(tranche.dueDate, 60) ?? tranche.dueDate) || input.date > today()) {
        throw invalid("Record the written request received within 60 days after the affected gift year ended.", { date: "Record the written request received within 60 days after the affected gift year ended." });
      }
      if (!WAIVER_GROUNDS.includes(input.ground) || !input.supportingReference.trim()) throw invalid("Select a valid ground and enter the supporting document reference.");
      const waivers = await loadWaiversOfMembership(membership.id);
      if (waivers.some((item) => item.tranche === input.tranche && item.decision?.granted !== false)) throw conflict("waiver_exists", "An exception request for this yearly gift already exists.");
      const id = newId();
      await transact(actor, {
        variableDefinitions: "$d: StayPointsWaiver_Data!",
        fields: "waiver: stayPointsWaiver_insert(data: $d)",
        variables: { d: { id, membershipId: membership.id, tranche: input.tranche, date: input.date, ground: input.ground, supportingReference: input.supportingReference.trim(), requestedById: actor.userId } },
        audit: [{ action: BUSINESS_AUDIT_ACTIONS.COMPASSIONATE_WAIVER_REQUESTED, entityType: "membership", entityId: membership.id, details: { module: "stay-points", displayReference: membership.cardId, newValue: String(input.tranche), reason: input.ground, relatedRecordIds: [id] } }],
      });
      return (await build(actor, membership))!;
    }
    case "decide-waiver": {
      requireOperation(actor, "stay-points.waiver");
      const waiverRow = await dbRead<{ stayPointsWaiver: { id: string; membership: { id: string } | null; tranche: number; decision: unknown; requestedBy: { id: string } | null } | null }>(
        `query($id: UUID!) { stayPointsWaiver(id: $id) { id membership { id } tranche decision requestedBy { id } } }`, { id: input.waiverId });
      const waiver = waiverRow.stayPointsWaiver;
      if (!waiver || waiver.decision) throw conflict("not_pending", "Select a pending exception request.");
      const membership = await loadVisibleMembershipFor(actor, waiver.membership?.id ?? "");
      const ledger = await ledgerOf(actor, membership, (await loadContract(membership.contractId))!.contract);
      const tranche = ledger?.tranches.find((item) => item.number === waiver.tranche);
      if (input.granted && (!tranche || tranche.releaseDate || tranche.status === "forfeited" || !membership.validityEndDate)) {
        throw conflict("not_eligible", "This yearly gift can no longer be given by exception.");
      }
      if (input.granted && (!input.releaseDate || !parseManilaDateOnly(input.releaseDate) || input.releaseDate <= today() || input.releaseDate > membership.validityEndDate!)) {
        throw invalid("Enter the next administrative cycle date before expiry.", { releaseDate: "Enter the next administrative cycle date before expiry." });
      }
      const reason = input.reason.trim();
      if (!reason) throw invalid("Enter a written decision reason.", { reason: "Enter a written decision reason." });
      assertSecondPerson(actor, waiver.requestedBy?.id ?? "", reason);
      const decision = { granted: input.granted, date: today(), actorId: actor.userId, reason, releaseDate: input.granted ? input.releaseDate : null };
      await transact(actor, {
        variableDefinitions: "$id: UUID!, $d: Any!",
        fields: 'row: stayPointsWaiver_updateMany(where: { id: { eq: $id }, decision: { isNull: true } }, data: { decision: $d })\nquery @redact { w: stayPointsWaiver(id: $id) @check(expr: "response.row == 1", message: "ALREADY_DECIDED") { id } }',
        variables: { id: waiver.id, d: decision },
        audit: [{ action: input.granted ? BUSINESS_AUDIT_ACTIONS.COMPASSIONATE_WAIVER_GRANTED : BUSINESS_AUDIT_ACTIONS.COMPASSIONATE_WAIVER_REFUSED, entityType: "membership", entityId: membership.id, details: { module: "stay-points", displayReference: membership.cardId, newValue: String(waiver.tranche), reason, relatedRecordIds: [waiver.id] } }],
        markers: { ALREADY_DECIDED: conflict("already_decided", "This exception was decided by someone else.") },
      });
      // A granted waiver releases its tranche in the next administrative cycle; the ledger records it.
      await ledgerOf(actor, membership, (await loadContract(membership.contractId))!.contract);
      return (await build(actor, membership))!;
    }
    default:
      throw invalid("Choose a valid Stay Points action.");
  }
}

const BILL_NUMBER_INDEX = "resort_spend_verificationRef_uidx";

/** True when this card has a bill with the same number written another way: "OR 20177" and "20177" are one paper. */
async function onCardAlready(membershipId: string, number: string): Promise<boolean> {
  const bills = await listAll<{ verificationRef: string | null }>("resortSpends", "verificationRef", { where: '{ membership: { id: { eq: $m } }, status: { ne: "voided" } }', variableDefinitions: "$m: UUID!", variables: { m: membershipId } });
  return bills.some((bill) => bill.verificationRef && receiptKey(bill.verificationRef) === receiptKey(number));
}

/** What counter staff without access to the record get back: only that the bill was saved. */
const hiddenRecord = (membership: Membership): MembershipPoints => ({
  membershipId: membership.id, customerName: "", productCode: membership.productCode, cardId: membership.cardId, status: membership.status, financialHold: membership.financialHold,
  spends: [], refunds: [], waivers: [], ledger: null,
});

/** The scanned card, only when it is the one the bill is for and the card can be used today. */
async function scannedMembership(code: string, membershipId: string): Promise<Membership> {
  const { membership } = await resolveCardCode(code);
  if (membership.id !== membershipId) throw conflict("card_code_other", "The scanned QR code is for another card. Scan it again.");
  if (portalNotice(membership, today())) throw conflict("card_stopped", "This card cannot be used right now.");
  return membership;
}

type SpendRow = { id: string; membershipId: string; date: string; amountCentavos: number; status: string; verificationRef: string | null; enteredBy: string | null; refunds: Array<Record<string, unknown>>; version: number };

async function loadSpendRow(id: string): Promise<SpendRow> {
  const result = await dbRead<{ resortSpend: { id: string; membership: { id: string } | null; date: string; amountCentavos: string; status: string; verificationRef: string | null; enteredBy: { id: string } | null; refunds: unknown; version: number } | null }>(
    `query($id: UUID!) { resortSpend(id: $id) { id membership { id } date amountCentavos status verificationRef enteredBy { id } refunds version } }`, { id });
  const row = result.resortSpend;
  if (!row) throw notFound("Resort bill");
  return {
    id: row.id, membershipId: row.membership?.id ?? "", date: row.date, amountCentavos: int64ToCentavos(row.amountCentavos),
    status: row.status, verificationRef: row.verificationRef, enteredBy: row.enteredBy?.id ?? null,
    refunds: (row.refunds as unknown as Array<Record<string, unknown>>) ?? [], version: row.version,
  };
}

async function loadVisibleMembershipFor(actor: Actor, membershipId: string): Promise<Membership> {
  const membership = await loadMembership(membershipId);
  if (!membership) throw notFound("Membership");
  const contract = await loadContract(membership.contractId);
  if (!contract || !canSeeContractRecord(actor.identity, contract.contract)) throw notFound("Membership");
  return membership;
}
