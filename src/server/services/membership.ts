import "server-only";
import type { CustomerLookupResult, MembershipView } from "@/data/contracts/membership-repository";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import type { Contract } from "@/modules/contracts/types";
import { appCodeProblem } from "@/modules/customer-portal/access";
import { approvedCollectionMilestone } from "@/modules/finance/rules";
import { canSeeContractRecord } from "@/modules/identity/record-scope";
import { checkActivationEligibility, computeValidityEnd } from "@/modules/membership/rules";
import type { CardServiceInput, Membership } from "@/modules/membership/types";
import { addYearsToDate } from "@/shared/lib/dates";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import type { CommissionEffects } from "@/server/services/commissions";
import { appAccessOf, canGiveAppCode, endPortalFields, loadAppAccess, removeFormerPhotos } from "@/server/services/portal-access";
import { ledgerOf, transferClosure } from "@/server/services/stay-ledger";
import { loadContract, loadCustomers, loadMembership, loadMembershipForContract, loadMemberships, loadPaymentsOfContract } from "@/server/repositories/records";
import { loadProducts } from "@/server/repositories/catalog";
import { conflict, invalid, newId, notFound, nowIso, today, transact, versionedUpdate, type AuditSpec } from "@/server/services/common";

const historyEvent = (membership: Membership, actorId: string, event: string, note: string | null = null) => [
  ...(membership.history ?? []),
  { at: nowIso(), actorId, event, note },
];

const visibleContract = async (actor: Actor, contractId: string): Promise<Contract> => {
  const found = await loadContract(contractId);
  if (!found || !canSeeContractRecord(actor.identity, found.contract)) throw notFound("Membership");
  return found.contract;
};

/** Membership rows the person may see, with the activation readiness the screens show (doc 09 §5.1). */
export async function list(actor: Actor): Promise<MembershipView[]> {
  requireModuleAction(actor, "membership", "view");
  // The app access of every card is one extra read, and only for people who may give codes.
  const [memberships, customers, products, appAccess] = await Promise.all([loadMemberships(), loadCustomers(), loadProducts(), canGiveAppCode(actor) ? loadAppAccess() : null]);
  const asOf = today();
  const views: MembershipView[] = [];
  for (const membership of memberships) {
    const contract = await loadContract(membership.contractId);
    if (!contract || !canSeeContractRecord(actor.identity, contract.contract)) continue;
    const payments = membership.status === "pending" ? await loadPaymentsOfContract(membership.contractId, null) : [];
    const check = membership.status === "pending" ? checkActivationEligibility(contract.contract, payments) : { eligible: false, reasons: [] as string[] };
    const replacementCode = contract.contract.replacedByContractId ? contract.contract.tierChange?.productCode : undefined;
    views.push({
      ...membership,
      // A historical hold flag does not apply to a cancelled membership.
      financialHold: membership.status !== "cancelled" && !contract.contract.replacedByContractId && membership.financialHold,
      replacementPlanName: replacementCode ? products.find((item) => item.code === replacementCode)?.name ?? replacementCode : undefined,
      customerName: customers.find((item) => item.id === membership.customerId)?.displayName ?? "Unknown customer",
      productName: products.find((item) => item.code === membership.productCode)?.name ?? membership.productCode,
      schemeLabel: (contract.contract.schemeLabel as string | undefined) ?? "",
      eligible: check.eligible,
      blockers: check.reasons,
      appAccess: appAccess ? appAccessOf(membership, appAccess.get(membership.id)) : null,
      appCodeProblem: appAccess ? appCodeProblem({ ...membership, replaced: Boolean(contract.contract.replacedByContractId) }, asOf) : null,
    });
  }
  return views;
}

/** Staff Customer Search over active, unexpired memberships (doc 11; never public). */
export async function lookupActiveVip(actor: Actor, term: string): Promise<CustomerLookupResult[]> {
  requireOperation(actor, "customers.lookup");
  const needle = term.trim().toLowerCase();
  if (needle.length < 2) return [];
  const [memberships, customers] = await Promise.all([loadMemberships(), loadCustomers()]);
  const asOf = today();
  const found: CustomerLookupResult[] = [];
  for (const membership of memberships) {
    if (membership.status !== "active") continue;
    if (membership.validityEndDate && membership.validityEndDate < asOf) continue;
    const customer = customers.find((item) => item.id === membership.customerId);
    if (!customer || customer.status === "inactive" || customer.status === "rejected") continue;
    const haystack = [customer.displayName, customer.customerNumber, membership.cardId, membership.raNumber, customer.email];
    if (!haystack.some((value) => value?.toLowerCase().includes(needle))) continue;
    const contract = await loadContract(membership.contractId);
    const ledger = contract ? await ledgerOf(actor, membership, contract.contract, asOf) : null;
    found.push({
      membershipId: membership.id,
      customerName: customer.displayName,
      customerNumber: customer.customerNumber ?? null,
      productCode: membership.productCode,
      vipNumber: membership.cardId,
      validUntil: membership.validityEndDate,
      weekdayPoints: ledger?.balances.spendableWeekday ?? 0,
      weekendPoints: ledger?.balances.spendableWeekend ?? 0,
      totalPoints: (ledger?.balances.spendableWeekday ?? 0) + (ledger?.balances.spendableWeekend ?? 0),
    });
  }
  const startsWith = (item: CustomerLookupResult) => (item.customerName.toLowerCase().startsWith(needle) ? 0 : 1);
  return found.sort((a, b) => startsWith(a) - startsWith(b) || a.customerName.localeCompare(b.customerName)).slice(0, 50);
}

/** Official activation: finalized contract, verified full settlement and a valid RA; the Card ID is never regenerated. */
export async function activate(actor: Actor, id: string): Promise<MembershipView> {
  requireOperation(actor, "membership.activate");
  requireModuleAction(actor, "membership", "edit");
  const membership = await loadMembership(id);
  if (!membership) throw notFound("Membership");
  const contract = await visibleContract(actor, membership.contractId);
  if (membership.cardId || membership.status === "active") throw conflict("already_active", "This membership was already activated. A Card ID is never regenerated.");
  if (membership.status !== "pending") throw conflict("not_pending", "Only a pending membership can be activated.");
  const payments = await loadPaymentsOfContract(contract.id, null);
  const check = checkActivationEligibility(contract, payments);
  if (!check.eligible) throw conflict("not_eligible", check.reasons[0]);
  const settlement = approvedCollectionMilestone(contract.priceCentavos, payments, 10_000);
  if (!contract.vipNumber || !settlement) throw conflict("settlement_missing", "A VIP Number and dated full settlement are required.");
  const activationDate = today();
  // Validity starts on the activation date (owner decision, 2026-12-13; doc 06 §4.3), so Valid Until exists from activation.
  const validityYears = (contract as Contract & { validityYears?: number }).validityYears;
  const validityEndDate = validityYears ? computeValidityEnd(activationDate, validityYears) : null;
  if (!validityEndDate) throw conflict("terms_missing", "The contract's validity years are missing.");
  const history = historyEvent(membership, actor.userId, BUSINESS_AUDIT_ACTIONS.MEMBERSHIP_ACTIVATED);
  // A replacement card inherits the unused points of the card it replaces (doc 09 §18); the new Welcome Gift still starts fresh.
  const carryIn = await carryInPoints(actor, contract, activationDate);
  const definitions = ["$id: UUID!", "$d: Date!", "$settlement: Date!", "$card: String!", "$ra: String!", "$at: Date!", "$h: Any!", "$customer: UUID!", "$end: Date!"] as string[];
  const variables: Record<string, unknown> = { id, end: validityEndDate, d: activationDate, settlement: settlement.countedDate ?? settlement.date, card: contract.vipNumber, ra: contract.raNumber ?? contract.vipNumber, at: activationDate, h: history, customer: contract.customerId };
  const fields = ['row: membership_updateMany(where: { id: { eq: $id }, status: { eq: "pending" }, cardId: { isNull: true } }, data: { status: "active", activationDate: $d, validityEndDate: $end, fullSettlementDate: $settlement, cardId: $card, raNumber: $ra, history: $h, restoredFromHoldOn: null })\ncustomer: customer_updateMany(where: { id: { eq: $customer } }, data: { status: "active_member", listRank: 0 })\nquery @redact { m: membership(id: $id) @check(expr: "response.row == 1", message: "NOT_PENDING") { id } }'];
  const audits: AuditSpec[] = [{ action: BUSINESS_AUDIT_ACTIONS.MEMBERSHIP_ACTIVATED, entityType: "membership", entityId: id, details: { module: "membership", previousValue: "pending", newValue: "active", relatedRecordIds: [contract.id] } }];
  if (carryIn) {
    carryIn.closures.forEach((entry, index) => {
      const alias = `pct${index}`;
      definitions.push(`$${alias}: StayPointsLedgerEntry_Data!`);
      variables[alias] = { membershipId: carryIn.oldMembership.id, tranche: entry.tranche, bucket: entry.bucket, type: "transfer", points: entry.points, date: activationDate, reference: `Card level change to ${contract.vipNumber}`, actorId: actor.userId };
      fields.push(`${alias}i: stayPointsLedgerEntry_insert(data: $${alias})`);
      audits.push({ action: BUSINESS_AUDIT_ACTIONS.STAY_POINTS_TRANSFERRED, entityType: "membership", entityId: carryIn.oldMembership.id, details: { module: "stay-points", displayReference: carryIn.oldMembership.cardId, newValue: JSON.stringify({ tranche: entry.tranche, bucket: entry.bucket, points: entry.points }), reason: `Card level change to ${contract.vipNumber}` } });
    });
    carryIn.carryEntries.forEach((entry, index) => {
      const alias = `nct${index}`;
      definitions.push(`$${alias}: StayPointsLedgerEntry_Data!`);
      variables[alias] = { membershipId: id, tranche: entry.tranche, bucket: entry.bucket, type: "carry_in", points: entry.points, date: activationDate, reference: `Carried from ${carryIn.oldMembership.cardId}`, actorId: actor.userId };
      fields.push(`${alias}i: stayPointsLedgerEntry_insert(data: $${alias})`);
      audits.push({ action: BUSINESS_AUDIT_ACTIONS.STAY_POINTS_CARRIED_OVER, entityType: "membership", entityId: id, details: { module: "stay-points", displayReference: contract.vipNumber, newValue: JSON.stringify({ tranche: entry.tranche, bucket: entry.bucket, points: entry.points }), reason: `Carried from ${carryIn.oldMembership.cardId}` } });
    });
    if (carryIn.oldMembership.status !== "cancelled") {
      definitions.push("$priorMembership: UUID!", "$priorHistory: Any!");
      variables["priorMembership"] = carryIn.oldMembership.id;
      variables["priorHistory"] = historyEvent(carryIn.oldMembership, actor.userId, BUSINESS_AUDIT_ACTIONS.MEMBERSHIP_CANCELLED, `Replaced by ${contract.vipNumber}`);
      fields.push('prior: membership_updateMany(where: { id: { eq: $priorMembership }, status: { ne: "cancelled" } }, data: { status: "cancelled", history: $priorHistory, version_update: { inc: 1 } })');
      audits.push({ action: BUSINESS_AUDIT_ACTIONS.MEMBERSHIP_CANCELLED, entityType: "membership", entityId: carryIn.oldMembership.id, details: { module: "membership", previousValue: carryIn.oldMembership.status, newValue: "cancelled", reason: `Replaced by ${contract.vipNumber}`, relatedRecordIds: [contract.id] } });
    }
  }
  await transact(actor, {
    variableDefinitions: definitions.join(", "),
    fields: fields.join("\n"),
    variables,
    audit: audits,
    markers: { NOT_PENDING: conflict("not_pending", "This membership was activated by someone else.") },
  });
  return viewOf((await loadMembership(id))!, await customerName(membership.customerId));
}

type CarryIn = { oldMembership: Membership; closures: ReturnType<typeof transferClosure>; carryEntries: Array<{ tranche: number; bucket: "weekday" | "weekend"; points: number }> };

/**
 * The unused released points of the membership being replaced, grouped by tranche and bucket.
 * The old card's points are closed as a transfer and the same points become a carry-in on the
 * new card. A card transfer to another person is different: those points are forfeited (doc 09 §18).
 */
async function carryInPoints(actor: Actor, contract: Contract, date: string): Promise<CarryIn | null> {
  if (!contract.replacesContractId) return null;
  const prior = await loadContract(contract.replacesContractId);
  const oldMembership = await loadMembershipForContract(contract.replacesContractId);
  if (!prior?.contract || !oldMembership?.cardId) return null;
  const ledger = await ledgerOf(actor, oldMembership, prior.contract, date);
  if (!ledger) return null;
  const closures = transferClosure(ledger, oldMembership, date, `Card level change to ${contract.vipNumber ?? "the replacement card"}`, actor.userId);
  const grouped = new Map<string, CarryIn["carryEntries"][number]>();
  for (const entry of closures) {
    const key = `${entry.tranche}:${entry.bucket}`;
    const current = grouped.get(key);
    grouped.set(key, { tranche: entry.tranche, bucket: entry.bucket, points: (current?.points ?? 0) + entry.points });
  }
  return { oldMembership, closures, carryEntries: [...grouped.values()] };
}

async function customerName(customerId: string): Promise<string> {
  return (await loadCustomers()).find((item) => item.id === customerId)?.displayName ?? "Unknown customer";
}

async function viewOf(membership: Membership, name: string): Promise<MembershipView> {
  const products = await loadProducts();
  return {
    ...membership, customerName: name,
    productName: products.find((item) => item.code === membership.productCode)?.name ?? membership.productCode,
    schemeLabel: "", eligible: false, blockers: [],
  };
}

/** Records the Card Claim Date (actual, or deemed at the first settlement anniversary). Validity already started at activation; the claim date anchors the Stay Points schedule (doc 06 §4.3). */
export async function recordCardClaim(actor: Actor, id: string): Promise<MembershipView> {
  requireOperation(actor, "membership.activate");
  requireModuleAction(actor, "membership", "edit");
  const membership = await loadMembership(id);
  if (!membership) throw notFound("Membership");
  const contract = await visibleContract(actor, membership.contractId);
  if (membership.cardClaimDate) return viewOf(membership, await customerName(membership.customerId));
  if (membership.status !== "active" || !membership.cardId || !membership.fullSettlementDate) throw conflict("not_active", "An active membership with a dated full settlement is required.");
  const deadline = addYearsToDate(membership.fullSettlementDate, 1);
  if (!deadline) throw conflict("invalid_dates", "The full settlement date is invalid.");
  const current = today();
  const deemed = current >= deadline;
  const claimDate = deemed ? deadline : current;
  const action = deemed ? BUSINESS_AUDIT_ACTIONS.CARD_CLAIM_DEEMED : BUSINESS_AUDIT_ACTIONS.CARD_CLAIM_RECORDED;
  const history = historyEvent(membership, actor.userId, action, claimDate);
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $claim: Date!, $kind: String!, $h: Any!",
    fields: 'row: membership_updateMany(where: { id: { eq: $id }, cardClaimDate: { isNull: true } }, data: { cardClaimDate: $claim, cardClaimKind: $kind, history: $h })\nquery @redact { m: membership(id: $id) @check(expr: "response.row == 1", message: "ALREADY_CLAIMED") { id } }',
    variables: { id, claim: claimDate, kind: deemed ? "deemed" : "actual", h: history },
    audit: [{ action, entityType: "membership", entityId: id, details: { module: "membership", newValue: claimDate, relatedRecordIds: [contract.id] } }],
    markers: { ALREADY_CLAIMED: conflict("already_claimed", "The card claim was recorded by someone else.") },
  });
  return viewOf((await loadMembership(id))!, await customerName(membership.customerId));
}

/** Card replacement, transfer or inheritance with written request and management approval (doc 09 §18). */
export async function serviceCard(actor: Actor, id: string, input: CardServiceInput): Promise<MembershipView> {
  requireOperation(actor, "contracts.approve");
  requireModuleAction(actor, "membership", "edit");
  const membership = await loadMembership(id);
  if (!membership) throw notFound("Membership");
  const contract = await visibleContract(actor, membership.contractId);
  if (membership.status !== "active" || !membership.cardId) throw conflict("not_active", "An active VIP card is required.");
  const requestReference = input.requestReference.trim();
  const approvalReference = input.approvalReference.trim();
  if (!requestReference || !approvalReference) throw invalid("Record the written request and management approval references.");
  if (membership.cardServices?.some((item) => item.approvalReference === approvalReference)) throw conflict("duplicate_approval", "This approval has already been recorded.");
  const previousCustomerId = membership.customerId;
  const date = today();
  if (input.kind !== "replacement") {
    const next = (await loadCustomers()).find((item) => item.id === input.nextCustomerId);
    if (!next || next.id === previousCustomerId || !["approved", "active_member"].includes(next.status)) throw invalid("Choose a different approved customer as the new holder.");
    if (input.kind === "transfer" && !input.holderNotified) throw invalid("Notify the former holder about their future bookings before finalizing the transfer.");
    if (input.kind === "inheritance" && (!input.inheritanceReference.trim() || !input.acknowledgementReference.trim())) throw invalid("Record the inheritance documents and the signed successor acknowledgement.");
  } else if (!["voided", "recalled"].includes(input.custody)) {
    throw invalid("Record whether the former card was voided or recalled.");
  }
  const cardServices = [...(membership.cardServices ?? []), { ...input, requestReference, approvalReference, previousCustomerId, date, actorId: actor.userId, entitlementVersion: contract.productConfigVersion ?? 0 }];
  const action = input.kind === "replacement" ? BUSINESS_AUDIT_ACTIONS.CARD_REPLACED : BUSINESS_AUDIT_ACTIONS.CARD_TRANSFERRED;
  const history = historyEvent(membership, actor.userId, action, approvalReference);
  if (input.kind === "replacement") {
    // The former card may be in someone else's hands, so its sessions, code and PIN end with it.
    await transact(actor, {
      variableDefinitions: "$id: UUID!, $v: Int!, $services: Any!, $h: Any!, $portalNow: Timestamp!",
      fields: `${versionedUpdate("membership", "row", "id", "v", "cardServices: $services, history: $h")}\n${endPortalFields(false)}`,
      variables: { id, v: membership.version ?? 0, services: cardServices, h: history, portalNow: nowIso() },
      audit: [{ action, entityType: "membership", entityId: id, details: { module: "membership", previousValue: previousCustomerId, newValue: previousCustomerId, reason: approvalReference, relatedRecordIds: [contract.id] } }],
    });
    return viewOf((await loadMembership(id))!, await customerName(previousCustomerId));
  }
  // A transfer or inheritance closes unused released points as not transferred; later tranches continue (doc 09 §18).
  const nextCustomerId = input.nextCustomerId;
  const ledger = await ledgerOf(actor, membership, contract);
  const closures = ledger ? transferClosure(ledger, membership, date, approvalReference, actor.userId) : [];
  const definitions = ["$id: UUID!", "$v: Int!", "$services: Any!", "$h: Any!", "$next: UUID!", "$transferDate: Date!", "$portalNow: Timestamp!"];
  const variables: Record<string, unknown> = { id, v: membership.version ?? 0, services: cardServices, h: history, next: nextCustomerId, transferDate: date, portalNow: nowIso() };
  const fields = [versionedUpdate("membership", "row", "id", "v", "customerId: $next, cardServices: $services, history: $h, transferDate: $transferDate"), endPortalFields(true)];
  const audits: AuditSpec[] = [{ action, entityType: "membership", entityId: id, details: { module: "membership", previousValue: previousCustomerId, newValue: nextCustomerId, reason: approvalReference, relatedRecordIds: [contract.id] } }];
  closures.forEach((entry, index) => {
    const alias = `tc${index}`;
    definitions.push(`$${alias}: StayPointsLedgerEntry_Data!`);
    variables[alias] = { membershipId: membership.id, tranche: entry.tranche, bucket: entry.bucket, type: "transfer", points: entry.points, date, reference: approvalReference, actorId: actor.userId };
    fields.push(`${alias}: stayPointsLedgerEntry_insert(data: $${alias})`);
    audits.push({ action: BUSINESS_AUDIT_ACTIONS.STAY_POINTS_TRANSFERRED, entityType: "membership", entityId: membership.id, details: { module: "stay-points", displayReference: membership.cardId, newValue: JSON.stringify({ tranche: entry.tranche, bucket: entry.bucket, points: entry.points }), reason: approvalReference } });
  });
  await transact(actor, { variableDefinitions: definitions.join(", "), fields: fields.join("\n"), variables, audit: audits });
  await removeFormerPhotos(id);
  return viewOf((await loadMembership(id))!, await customerName(nextCustomerId));
}

/** Insert the pending membership once a finalized contract is fully settled; joins the caller's receipt transaction. */
export function ensureMembershipFx(effects: CommissionEffects, actor: Actor, contract: Contract & { customerId: string }): void {
  const id = newId();
  effects.definitions.push("$mem: Membership_Data!");
  effects.variables["mem"] = {
    id, customerId: contract.customerId, contractId: contract.id, productCode: contract.productCode,
    status: "pending", raNumber: contract.raNumber ?? null, financialHold: false,
    history: [{ at: nowIso(), actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.MEMBERSHIP_CREATED, note: null }],
  };
  effects.fields.push("membership: membership_insert(data: $mem)");
  effects.audits.push({ action: BUSINESS_AUDIT_ACTIONS.MEMBERSHIP_CREATED, entityType: "membership", entityId: id, details: { module: "membership", newValue: "pending", relatedRecordIds: [contract.id] } });
}
