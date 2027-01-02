import "server-only";
import type { CustomerLookupResult, MembershipView } from "@/data/contracts/membership-repository";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import type { Contract } from "@/modules/contracts/types";
import { appCodeProblem } from "@/modules/customer-portal/access";
import { approvedCollectionMilestone, isFullySettled } from "@/modules/finance/rules";
import { canSeeContractRecord } from "@/modules/identity/record-scope";
import { checkActivationEligibility } from "@/modules/membership/rules";
import type { CardClaimInput, CardServiceInput, Membership } from "@/modules/membership/types";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { withDeemedClaim, writeClaim } from "@/server/services/card-claim";
import type { CommissionEffects } from "@/server/services/commissions";
import { familyAppOn } from "@/server/auth/family-session";
import { familyAccessOf, loadFamilyAccess } from "@/server/services/family-access";
import { appAccessOf, canGiveAppCode, endPortalFields, loadAppAccess, removeFormerPhotos } from "@/server/services/portal-access";
import { endCardBookings } from "@/server/services/booking-write";
import { nextIssue } from "@/server/services/card-service";
import { ledgerOf, transferClosure, upgradeHoldFx } from "@/server/services/stay-ledger";
import { movementWith } from "@/server/services/vip-work/movement";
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
  const [memberships, customers, products, appAccess, familyAccess] = await Promise.all([loadMemberships(), loadCustomers(), loadProducts(), canGiveAppCode(actor) ? loadAppAccess() : null, canGiveAppCode(actor) && familyAppOn() ? loadFamilyAccess() : null]);
  const asOf = today();
  const views: MembershipView[] = [];
  for (const row of memberships) {
    const contract = await loadContract(row.contractId);
    if (!contract || !canSeeContractRecord(actor.identity, contract.contract)) continue;
    const membership = await withDeemedClaim(actor, row);
    const payments = membership.status === "pending" ? await loadPaymentsOfContract(membership.contractId, null) : [];
    // A reversal before activation reopens the balance: the purchase is back with Finance, so its record stays out of the list (doc 06 §4.1).
    if (membership.status === "pending" && !isFullySettled(contract.contract, payments)) continue;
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
      ...(familyAccess ? familyAccessOf(membership, contract.contract, customers.find((item) => item.id === membership.customerId)?.supplementaryHolder, familyAccess.get(membership.id)) : {}),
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
    if (membership.cardState?.stopped) continue;
    const claimed = await withDeemedClaim(actor, membership);
    const ledger = contract ? await ledgerOf(actor, claimed, contract.contract, asOf) : null;
    found.push({
      membershipId: membership.id,
      customerName: customer.displayName,
      customerNumber: customer.customerNumber ?? null,
      productCode: membership.productCode,
      vipNumber: membership.cardId,
      validUntil: claimed.cardClaimDate ? claimed.validityEndDate : null,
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
  // Validity starts when the card is claimed (doc 06, 2026-12-27); the years must exist before activation.
  if (!(contract as Contract & { validityYears?: number }).validityYears) throw conflict("terms_missing", "The contract's validity years are missing.");
  const history = historyEvent(membership, actor.userId, BUSINESS_AUDIT_ACTIONS.MEMBERSHIP_ACTIVATED);
  // Upgrade: the replaced card's unused points are held, not carried over (doc 09, 2026-12-27).
  const prior = contract.replacesContractId ? await loadContract(contract.replacesContractId) : null;
  const oldMembership = prior ? await loadMembershipForContract(contract.replacesContractId!) : null;
  const hold = prior && oldMembership ? await upgradeHoldFx(actor, oldMembership, prior.contract, activationDate, `Card level change to ${contract.vipNumber}`) : null;
  const definitions = ["$id: UUID!", "$d: Date!", "$settlement: Date!", "$card: String!", "$ra: String!", "$at: Date!", "$h: Any!", "$customer: UUID!"] as string[];
  const variables: Record<string, unknown> = { id, d: activationDate, settlement: settlement.countedDate ?? settlement.date, card: contract.vipNumber, ra: contract.raNumber ?? contract.vipNumber, at: activationDate, h: history, customer: contract.customerId };
  const fields = ['row: membership_updateMany(where: { id: { eq: $id }, status: { eq: "pending" }, cardId: { isNull: true } }, data: { status: "active", activationDate: $d, fullSettlementDate: $settlement, cardId: $card, raNumber: $ra, history: $h, restoredFromHoldOn: null })\ncustomer: customer_updateMany(where: { id: { eq: $customer } }, data: { status: "active_member", listRank: 0 })\nquery @redact { m: membership(id: $id) @check(expr: "response.row == 1", message: "NOT_PENDING") { id } }'];
  const audits: AuditSpec[] = [{ action: BUSINESS_AUDIT_ACTIONS.MEMBERSHIP_ACTIVATED, entityType: "membership", entityId: id, details: { module: "membership", previousValue: "pending", newValue: "active", relatedRecordIds: [contract.id] } }];
  if (hold && oldMembership) {
    definitions.push(...hold.definitions);
    Object.assign(variables, hold.variables);
    fields.push(...hold.fields);
    audits.push(...hold.audits);
    if (oldMembership.status !== "cancelled") {
      definitions.push("$priorMembership: UUID!", "$priorHistory: Any!");
      variables["priorMembership"] = oldMembership.id;
      variables["priorHistory"] = historyEvent(oldMembership, actor.userId, BUSINESS_AUDIT_ACTIONS.MEMBERSHIP_CANCELLED, `Replaced by ${contract.vipNumber}`);
      fields.push('prior: membership_updateMany(where: { id: { eq: $priorMembership }, status: { ne: "cancelled" } }, data: { status: "cancelled", history: $priorHistory, version_update: { inc: 1 } })');
      audits.push({ action: BUSINESS_AUDIT_ACTIONS.MEMBERSHIP_CANCELLED, entityType: "membership", entityId: oldMembership.id, details: { module: "membership", previousValue: oldMembership.status, newValue: "cancelled", reason: `Replaced by ${contract.vipNumber}`, relatedRecordIds: [contract.id] } });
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

/** Records the Card Claim Date (actual, or deemed at the first settlement anniversary); validity starts from it. */
export async function recordCardClaim(actor: Actor, id: string, input: CardClaimInput = {}): Promise<MembershipView> {
  requireOperation(actor, "membership.activate");
  requireModuleAction(actor, "membership", "edit");
  const membership = await loadMembership(id);
  if (!membership) throw notFound("Membership");
  await visibleContract(actor, membership.contractId);
  if (membership.cardClaimDate) return viewOf(membership, await customerName(membership.customerId));
  if (membership.status !== "active" || !membership.cardId || !membership.fullSettlementDate) throw conflict("not_active", "An active membership with a dated full settlement is required.");
  await writeClaim(actor, membership, input);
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
  if (input.kind === "replacement") throw conflict("use_card_report", "Report the lost or damaged card instead. A second person approves its replacement.");
  if (membership.cardState?.stopped) throw conflict("card_stopped", "This card is stopped. Approve or reject its replacement first.");
  {
    const next = (await loadCustomers()).find((item) => item.id === input.nextCustomerId);
    if (!next || next.id === previousCustomerId || !["approved", "active_member"].includes(next.status)) throw invalid("Choose a different approved customer as the new holder.");
    if (input.kind === "transfer" && !input.holderNotified) throw invalid("Notify the former holder about their future bookings before finalizing the transfer.");
    if (input.kind === "inheritance" && (!input.inheritanceReference.trim() || !input.acknowledgementReference.trim())) throw invalid("Record the inheritance documents and the signed successor acknowledgement.");
  }
  const cardServices = [...(membership.cardServices ?? []), { ...input, requestReference, approvalReference, previousCustomerId, date, actorId: actor.userId, entitlementVersion: contract.productConfigVersion ?? 0 }];
  const action = BUSINESS_AUDIT_ACTIONS.CARD_TRANSFERRED;
  const history = historyEvent(membership, actor.userId, action, approvalReference);
  // A transfer or inheritance closes unused released points as not transferred; later tranches continue (doc 09 §18).
  const nextCustomerId = input.nextCustomerId;
  // Bookings the former holder still has end with it, and their reserved points are lost (doc 10 section 12).
  const ledger = await ledgerOf(actor, membership, contract);
  const ended = await endCardBookings(membership, "transfer", actor);
  const closures = ledger ? transferClosure(ledger, membership, date, approvalReference, actor.userId, await movementWith(membership.id, ended.movements, date, ended.desk)) : [];
  const definitions = ["$id: UUID!", "$v: Int!", "$services: Any!", "$h: Any!", "$next: UUID!", "$transferDate: Date!", "$state: Any!", "$portalNow: Timestamp!"];
  const variables: Record<string, unknown> = { id, v: membership.version ?? 0, services: cardServices, h: history, next: nextCustomerId, transferDate: date, state: nextIssue(membership.cardState), portalNow: nowIso() };
  const fields = [versionedUpdate("membership", "row", "id", "v", "customerId: $next, cardServices: $services, history: $h, transferDate: $transferDate, cardState: $state"), endPortalFields(true)];
  const audits: AuditSpec[] = [{ action, entityType: "membership", entityId: id, details: { module: "membership", previousValue: previousCustomerId, newValue: nextCustomerId, reason: approvalReference, relatedRecordIds: [contract.id] } }];
  closures.forEach((entry, index) => {
    const alias = `tc${index}`;
    definitions.push(`$${alias}: StayPointsLedgerEntry_Data!`);
    variables[alias] = { membershipId: membership.id, tranche: entry.tranche, bucket: entry.bucket, type: "transfer", points: entry.points, date, reference: approvalReference, actorId: actor.userId };
    fields.push(`${alias}: stayPointsLedgerEntry_insert(data: $${alias})`);
    audits.push({ action: BUSINESS_AUDIT_ACTIONS.STAY_POINTS_TRANSFERRED, entityType: "membership", entityId: membership.id, details: { module: "stay-points", displayReference: membership.cardId, newValue: JSON.stringify({ tranche: entry.tranche, bucket: entry.bucket, points: entry.points }), reason: approvalReference } });
  });
  await transact(actor, {
    variableDefinitions: [...definitions, ...ended.draft.definitions].join(", "), fields: [...fields, ...ended.draft.fields].join("\n"),
    variables: { ...variables, ...ended.draft.variables }, audit: [...audits, ...ended.draft.audits],
  });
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
