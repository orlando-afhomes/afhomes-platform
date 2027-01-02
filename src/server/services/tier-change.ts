import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { ApiError } from "@/server/api/errors";
import { buildNonStandardSchedule, buildSchedule, creditTransferSplit, isPendingChange, nonStandardPaymentCode, nonStandardTermErrors, nonStandardTierDirection, paymentCodeOf, snapshotBenefits, tierChangeDirection } from "@/modules/contracts/rules";
import type { Contract, GenealogyEntry, TierChangeRequest } from "@/modules/contracts/types";
import { collectionState } from "@/modules/finance/application/collection-state";
import { firstOpenDate } from "@/modules/finance/month-close";
import { isFullySettled, netVerifiedCentavos, totalVerifiedCentavos } from "@/modules/finance/rules";
import { CREDIT_TRANSFER_METHOD, type Payment } from "@/modules/finance/types";
import { activeRoles } from "@/modules/identity/active-roles";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { canConfirmNonStandardLevelChange, canRequestNonStandardLevelChange, canSeeContractRecord } from "@/modules/identity/record-scope";
import type { OrgMember } from "@/modules/organization/types";
import { evaluateSaleParties, salePartyBlockMessage } from "@/modules/sales/accreditation-standing";
import type { Sale } from "@/modules/sales/types";
import { isSellableProduct } from "@/modules/vip/tier-options";
import type { Actor } from "@/server/auth/actor";
import { loadScopeMembers, requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { listAll } from "@/server/db";
import { centavosToInt64 } from "@/server/money";
import { contractColumns, loadContract, loadCustomer, loadMembersFull, loadMembershipForContract, loadPaymentsOfContract, loadSaleForContract } from "@/server/repositories/records";
import { loadPaymentSchemes, loadProducts } from "@/server/repositories/catalog";
import { loadAccreditations } from "@/server/repositories/sales-network";
import { conflict, invalid, newId, notFound, nowIso, today, transact, type AuditSpec } from "@/server/services/common";
import { applyCommissionTriggerFx, commissionEffects, isVipNumberTaken, issueVipNumberFx, loadMonthVipNumbers, loadSaleCommissionState, loadVipIssuanceRateContext, releaseCommissionsFx, vipIssuance, vipReferralVerified } from "@/server/services/commissions";
import { ensureMembershipFx } from "@/server/services/membership";
import { endCardBookings } from "@/server/services/booking-write";
import { ledgerOf, upgradeHoldFx } from "@/server/services/stay-ledger";
import { SIGNED_REFERENCE_CLAIM, issueSignedReference, signedReferenceConflict } from "@/server/services/signed-references";

const isBroad = (actor: Actor) => hasOperationPermission(actor.identity, "sales.viewAll");

export type TierChangeInput = {
  productCode: string;
  schemeId: string;
  /** Optional: the system issues AM-YYYY-NNNN when it is left out (owner decision, 2026-12-14). */
  signedReference?: string;
  reason: string;
  priceCentavos?: number;
  months?: number;
  sellerMemberId?: string;
  referrerMemberId?: string | null;
};

async function visibleContract(actor: Actor, id: string): Promise<{ contract: Contract; version: number }> {
  const found = await loadContract(id);
  if (!found || !canSeeContractRecord(actor.identity, found.contract)) throw notFound("Contract");
  return found;
}

function isPreparer(actor: Actor, contract: Contract): boolean {
  return isBroad(actor) || contract.sellerMemberId === actor.identity.memberId;
}

/** The seller and their upline at recording time (doc 02, 13 section 4.3); later transfers never change it. */
function genealogyOf(members: OrgMember[], memberId: string | null): GenealogyEntry[] {
  const chain: GenealogyEntry[] = [];
  const seen = new Set<string>();
  let current = memberId ? members.find((member) => member.id === memberId) : undefined;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.push({ memberId: current.id, displayName: current.displayName, designation: current.designation });
    current = current.parentId ? members.find((member) => member.id === current!.parentId) : undefined;
  }
  return chain;
}

/** Doc 03 §9: an inactive, suspended or ended seller/referrer cannot be named on a new VIP sale. */
function assertSalePartiesEligible(
  members: readonly OrgMember[],
  accreditations: Awaited<ReturnType<typeof loadAccreditations>>,
  sellerMemberId: string | null,
  referrerMemberId: string | null,
  onDate: string,
): void {
  const parties = [
    { role: "seller" as const, memberId: sellerMemberId, memberStatus: members.find((member) => member.id === sellerMemberId)?.status },
    { role: "referrer" as const, memberId: referrerMemberId, memberStatus: members.find((member) => member.id === referrerMemberId)?.status },
  ];
  const { blocked } = evaluateSaleParties(parties, accreditations, onDate);
  if (blocked.length > 0) throw invalid(salePartyBlockMessage(blocked[0]));
}

async function saveTierChangeContract(actor: Actor, contract: Contract, version: number, audits: AuditSpec[], extra?: { definitions: string; fields: string; variables: Record<string, unknown> }): Promise<void> {
  const { columns, details } = contractColumns(contract);
  await transact(actor, {
    variableDefinitions: ["$id: UUID!", "$version: Int!", "$data: Contract_Data!", extra?.definitions].filter(Boolean).join(", "),
    fields: `upd: contract_updateMany(where: { id: { eq: $id }, collectionVersion: { eq: $version } }, data: $data)
${extra?.fields ?? ""}
query @redact { c: contract(id: $id) @check(expr: "response.upd == 1", message: "STALE_CONTRACT") { id } }`,
    variables: { id: contract.id, version, data: { ...columns, details, collectionVersion: version + 1 }, ...extra?.variables },
    audit: audits,
    markers: { STALE_CONTRACT: conflict("contract_changed", "This contract changed while you were working. Reload and try again.") },
  });
}

/**
 * Requests a card level change after a VIP Number exists (doc 06 §9.3). The request records the
 * replacement terms but changes nothing until the Administrator approves and Finance confirms.
 */
export async function requestTierChange(actor: Actor, id: string, input: TierChangeInput): Promise<Contract> {
  const { contract, version } = await visibleContract(actor, id);
  const special = contract.classification === "N";
  if (special) {
    if (!canRequestNonStandardLevelChange(actor.identity, contract)) throw new ApiError(403, "forbidden", "Only a Seller or Clerk with record access can request this change.");
    if (input.sellerMemberId !== undefined || input.referrerMemberId !== undefined) throw invalid("A Non-Standard level change keeps the recorded seller and referrer.");
    if (contract.cancellation?.status === "requested") throw conflict("cancellation_pending", "Resolve the pending cancellation before changing the card level.");
  } else {
    requireOperation(actor, "contracts.prepare");
    requireModuleAction(actor, "sales", "edit");
    if (!isPreparer(actor, contract)) throw invalid("Requesting a card level change is not allowed for this identity.");
  }
  if (!contract.vipNumber) throw conflict("vip_number_missing", "No VIP Number is issued yet. Change the level through Change Terms instead.");
  if (contract.oldRecord) throw conflict("old_record", "This is an old record. A card level change would make new commission. Ask the company how to handle it first.");
  if (contract.status === "cancelled") throw conflict("contract_closed", "A cancelled contract cannot change its card level.");
  if (contract.replacedByContractId) throw conflict("already_replaced", "This contract was already replaced by a card level change.");
  if (isPendingChange(contract.tierChange)) throw conflict("tier_change_pending", "Resolve the current card level change before requesting another.");
  if (isPendingChange(contract.termsAmendment)) throw conflict("amendment_pending", "Resolve the current terms change before changing the card level.");
  if (!special && (input.priceCentavos !== undefined || input.months !== undefined)) throw invalid("Custom terms require a Non-Standard contract.");
  const saleBox = await loadSaleForContract(contract.id);
  const sale = saleBox?.sale;
  if (!sale || !sale.approval || (sale.status !== "pending" && sale.status !== "confirmed")) {
    throw conflict("sale_not_active", "Only an approved, active sale can change its card level.");
  }
  // The system issues the signed reference (owner decision, 2026-12-14); a returned request keeps its number.
  const signedReference = input.signedReference?.trim() || contract.tierChange?.signedReference?.trim() || "";
  let issue = signedReference ? null : await issueSignedReference(today().slice(0, 4));
  const reason = input.reason.trim();
  if (!reason) throw invalid("Enter the reason for the card level change.", { reason: "Enter the reason." });

  const [products, schemes, members, accreditations] = await Promise.all([loadProducts(), loadPaymentSchemes(), loadScopeMembers(), loadAccreditations()]);
  const previousProduct = products.find((item) => item.code === contract.productCode);
  const product = products.find((item) => item.code === input.productCode.trim() && isSellableProduct(item));
  if (!previousProduct) throw conflict("product_missing", "The current card level is no longer in the catalog.");
  if (!product) throw invalid("Choose an approved, active card level.");
  const direction = special ? nonStandardTierDirection(previousProduct.code, product.code) : tierChangeDirection(previousProduct, product);
  if (!direction) throw invalid(special ? "Choose a different active Bronze, Silver or Gold card level." : "Choose a higher or lower card level with a different price.");
  const scheme = schemes.find((item) => item.id === input.schemeId);
  if (!scheme || scheme.availability !== "available") throw invalid("Choose an available payment plan.");
  const sellerMemberId = input.sellerMemberId ?? sale.sellerMemberId;
  const referrerMemberId = input.referrerMemberId === undefined ? sale.referrerMemberId : input.referrerMemberId;
  if (!sellerMemberId || !members.some((member) => member.id === sellerMemberId)) throw invalid("Choose a valid closing seller.");
  if (referrerMemberId && !members.some((member) => member.id === referrerMemberId)) throw invalid("Choose a valid referrer.");
  assertSalePartiesEligible(members, accreditations, sellerMemberId, referrerMemberId, today());
  const built = buildSchedule(product, scheme, today());
  if (built.errors.length > 0) throw invalid(built.errors[0]);

  const custom = { priceCentavos: input.priceCentavos ?? 0, months: input.months ?? 0, justification: reason };
  const reservation = scheme.reservationCentavos ?? 0;
  if (special) {
    const errors = nonStandardTermErrors(custom, reservation);
    if (Object.keys(errors).length) throw invalid("Check the Non-Standard terms.", errors);
  }
  const terms = special ? buildNonStandardSchedule(custom.priceCentavos, reservation, custom.months, today()) : built;
  const request: TierChangeRequest = {
    status: "pending_admin",
    previousProductCode: contract.productCode,
    productCode: product.code,
    productConfigVersion: product.configVersion,
    priceCentavos: special ? custom.priceCentavos : built.priceCentavos,
    ...(special ? { standardPriceCentavos: built.priceCentavos, standardInstallments: built.schedule.filter((line) => line.purpose === "installment").length } : {}),
    schemeId: scheme.id,
    schemeLabel: scheme.label,
    paymentCode: special ? nonStandardPaymentCode(custom.months) : paymentCodeOf(scheme, product.code),
    schedule: terms.schedule,
    requiredInitialCentavos: terms.requiredInitialCentavos,
    benefits: snapshotBenefits(product),
    validityYears: product.validityYears,
    signedReference: signedReference || issue!.reference,
    reason,
    sellerMemberId,
    referrerMemberId,
    proposedBy: actor.userId,
    proposedAt: nowIso(),
    approvedBy: null,
    approvedAt: null,
    confirmedBy: null,
    confirmedAt: null,
  };
  contract.tierChange = request;
  contract.history.push({ at: nowIso(), actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.SALE_TIER_CHANGE_REQUESTED, note: `${contract.productCode} → ${product.code}: ${reason}` });
  const audits: AuditSpec[] = [{
    action: BUSINESS_AUDIT_ACTIONS.SALE_TIER_CHANGE_REQUESTED,
    entityType: "contract",
    entityId: contract.id,
    details: { module: "contracts", previousValue: contract.productCode, newValue: product.code, reason, relatedRecordIds: [sale.id], displayReference: contract.vipNumber },
  }];
  for (let attempt = 0; ; attempt += 1) {
    try {
      await saveTierChangeContract(actor, contract, version, audits, issue ? { definitions: SIGNED_REFERENCE_CLAIM.definitions, fields: SIGNED_REFERENCE_CLAIM.fields, variables: { signedRef: issue.claim } } : undefined);
      return contract;
    } catch (error) {
      if (!issue || !signedReferenceConflict(error) || attempt >= 2) throw error;
      issue = await issueSignedReference(today().slice(0, 4));
      request.signedReference = issue.reference;
      contract.tierChange = request;
    }
  }
}

/** Administrator or Super Administrator approves a requested change; Finance confirms it separately. */
export async function approveTierChange(actor: Actor, id: string, approvalReference?: string): Promise<Contract> {
  requireOperation(actor, "contracts.approve");
  const { contract, version } = await visibleContract(actor, id);
  const request = contract.tierChange;
  if (!request || request.status !== "pending_admin") throw conflict("tier_change_not_pending", "This card level change is not waiting for Administrator approval.");
  const special = contract.classification === "N";
  const reference = approvalReference?.trim();
  if (special && !activeRoles(actor.identity).includes("super_admin")) throw new ApiError(403, "forbidden", "Only a Super Administrator can approve this Non-Standard level change.");
  if (special && (!reference || reference === request.signedReference)) throw invalid("Enter a separate signed approval reference.");
  if (special && reference) request.approvalReference = reference;
  const selfNote = request.proposedBy === actor.userId ? "Self-approved: the approver also requested this card level change." : null;
  contract.tierChange = { ...request, status: "pending_finance", approvedBy: actor.userId, approvedAt: nowIso() };
  contract.history.push({ at: nowIso(), actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.SALE_TIER_CHANGE_APPROVED, note: selfNote });
  await saveTierChangeContract(actor, contract, version, [{
    action: BUSINESS_AUDIT_ACTIONS.SALE_TIER_CHANGE_APPROVED,
    entityType: "contract",
    entityId: contract.id,
    details: { module: "contracts", previousValue: "pending_admin", newValue: "pending_finance", relatedRecordIds: [contract.id], ...(selfNote ? { reason: selfNote } : {}), ...(special ? { approvalReference: reference } : {}) },
  }]);
  return contract;
}

export async function returnNonStandardLevelChange(actor: Actor, id: string, reason: string): Promise<Contract> {
  const { contract, version } = await visibleContract(actor, id);
  const change = isPendingChange(contract.tierChange) ? contract.tierChange : contract.termsAmendment;
  if (contract.classification !== "N" || !change?.productCode || !isPendingChange(change)) throw conflict("level_change_not_pending", "No Non-Standard level change is waiting for review.");
  if (change.status === "pending_admin") {
    requireOperation(actor, "contracts.approve");
    if (!activeRoles(actor.identity).includes("super_admin")) throw new ApiError(403, "forbidden", "Only a Super Administrator can return this request at approval.");
  } else {
    requireOperation(actor, "finance.verify");
    if (!canConfirmNonStandardLevelChange(actor.identity, change.approvedBy) && !activeRoles(actor.identity).includes("super_admin")) throw new ApiError(403, "forbidden", "Only Finance or a Super Administrator can return this request after approval.");
  }
  const text = reason.trim();
  if (!text) throw invalid("Enter a reason for returning this request.");
  change.status = "returned";
  change.returnReason = text;
  const action = BUSINESS_AUDIT_ACTIONS.NON_STANDARD_LEVEL_CHANGE_RETURNED;
  contract.history.push({ at: nowIso(), actorId: actor.userId, event: action, note: text });
  await saveTierChangeContract(actor, contract, version, [{ action, entityType: "contract", entityId: id, details: { module: "contracts", reason: text } }]);
  return contract;
}

type CloseSalePart = { definitions: string[]; fields: string[]; variables: Record<string, unknown>; audits: AuditSpec[] };

/** Closes the old sale as Upgraded or Downgraded and applies the OCT R32 commission effects (doc 08 §14.1). */
async function closeOldSale(actor: Actor, contract: Contract, sale: Sale, direction: "upgrade" | "downgrade", date: string, replacementLabel: string): Promise<CloseSalePart> {
  const definitions: string[] = ["$oldSaleId: UUID!", "$oldSaleStatus: String!", "$newSaleStatus: String!"];
  const fields: string[] = ["oldSale: sale_updateMany(where: { id: { eq: $oldSaleId }, status: { eq: $oldSaleStatus } }, data: { status: $newSaleStatus })"];
  const variables: Record<string, unknown> = { oldSaleId: sale.id, oldSaleStatus: sale.status, newSaleStatus: direction === "upgrade" ? "upgraded" : "downgraded" };
  const audits: AuditSpec[] = [{
    action: direction === "upgrade" ? BUSINESS_AUDIT_ACTIONS.SALE_UPGRADED : BUSINESS_AUDIT_ACTIONS.SALE_DOWNGRADED,
    entityType: "sale",
    entityId: sale.id,
    details: { module: "sales", previousValue: sale.status, newValue: direction === "upgrade" ? "upgraded" : "downgraded", reason: replacementLabel, relatedRecordIds: [contract.id] },
  }];
  if (sale.status === "confirmed") {
    definitions.push("$oldAdjDate: Date!", "$oldAdjAmount: Int64!", "$oldAdjReason: String!", "$actor: UUID!");
    fields.push("oldAdjustment: saleAdjustment_insert(data: { saleId: $oldSaleId, date: $oldAdjDate, amountCentavos: $oldAdjAmount, kind: \"reversal\", reason: $oldAdjReason, actorId: $actor })");
    Object.assign(variables, { oldAdjDate: date, oldAdjAmount: centavosToInt64(-sale.valueCentavos), oldAdjReason: replacementLabel, actor: actor.userId });
  }
  const state = await loadSaleCommissionState(sale.id);
  const fx = commissionEffects();
  applyCommissionTriggerFx(fx, actor, state, { saleId: sale.id, trigger: direction, date });
  return { definitions: [...definitions, ...fx.definitions], fields: [...fields, ...fx.fields], variables: { ...variables, ...fx.variables }, audits: [...audits, ...fx.audits] };
}

/**
 * Finance confirms a card level change. Everything is one transaction: the replacement
 * contract and sale, the credit transfer, the old sale's close and R32 commission effects,
 * VIP Number issuance and the replacement membership (doc 06 §9.3, doc 07 §14, doc 08 §14.1).
 */
export async function confirmTierChange(actor: Actor, id: string): Promise<Contract> {
  requireOperation(actor, "finance.verify");
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { contract, version } = await visibleContract(actor, id);
    const request = contract.tierChange;
    if (!request) throw conflict("no_tier_change", "This contract has no card level change request.");
    if (request.status === "confirmed" || contract.replacedByContractId) throw conflict("tier_change_confirmed", "This card level change was already confirmed.");
    if (request.status !== "pending_finance") throw conflict("tier_change_not_pending", "The Administrator must approve this card level change before Finance confirms it.");
    const special = contract.classification === "N";
    if (special && !canConfirmNonStandardLevelChange(actor.identity, request.approvedBy)) throw new ApiError(403, "forbidden", "Finance or the approving Super Administrator must confirm this change.");
    if (special && contract.cancellation?.status === "requested") throw conflict("cancellation_pending", "Resolve the pending cancellation before changing the card level.");
    const sameApprover = request.approvedBy === actor.userId;
    if (sameApprover && !activeRoles(actor.identity).includes("super_admin")) {
      throw conflict("second_approver_required", "A different Finance user must confirm this card level change. Only the Super Administrator may do both steps.");
    }
    if (contract.status === "cancelled") throw conflict("contract_closed", "A cancelled contract cannot change its card level.");
    const saleBox = await loadSaleForContract(contract.id);
    const oldSale = saleBox?.sale;
    if (!oldSale || !oldSale.approval || (oldSale.status !== "pending" && oldSale.status !== "confirmed")) {
      throw conflict("sale_not_active", "Only an approved, active sale can change its card level.");
    }
    const customer = await loadCustomer(contract.customerId);
    if (!customer) throw notFound("Customer");

    const payments = await loadPaymentsOfContract(contract.id, oldSale.id);
    const paidCentavos = totalVerifiedCentavos(payments);
    const { creditCentavos, excessCentavos } = creditTransferSplit(paidCentavos, request.priceCentavos);
    const closed = await listAll<{ month: string }>("closedMonths", "month");
    const date = firstOpenDate(closed, today());
    if (special && !request.approvalReference) throw conflict("approval_missing", "Signed approval is required before confirmation.");
    const direction = special ? nonStandardTierDirection(request.previousProductCode, request.productCode) : tierChangeDirection(
      { code: request.previousProductCode, priceCentavos: contract.priceCentavos },
      { code: request.productCode, priceCentavos: request.priceCentavos },
    );
    if (!direction) throw conflict("tier_change_invalid", "The recorded card levels have the same price, so this change has no direction.");
    const members = await loadMembersFull();
    const oldNumber = contract.vipNumber ?? "the old number";
    const replacementLabel = `${direction === "upgrade" ? "Upgrade" : "Downgrade"} to ${request.productCode}${excessCentavos > 0 ? "; excess for Finance refund review" : ""}`;
    const newContractId = newId();
    const newSaleId = newId();

    const newContract: Contract = {
      id: newContractId,
      customerId: contract.customerId,
      productCode: request.productCode,
      productConfigVersion: request.productConfigVersion,
      priceCentavos: request.priceCentavos,
      priceStatus: "contract_stated",
      schemeId: request.schemeId,
      schemeLabel: request.schemeLabel,
      schemeStatus: "configured",
      paymentCode: request.paymentCode,
      classification: contract.classification,
      ...(special ? { nonStandard: {
        justification: request.reason,
        standardPriceCentavos: request.standardPriceCentavos ?? request.priceCentavos,
        standardInstallments: request.standardInstallments ?? 0,
        approvedBy: request.approvedBy, approvedAt: request.approvedAt,
        approvalReference: request.approvalReference!, selfApproved: request.proposedBy === request.approvedBy,
        confirmedBy: actor.userId, confirmedAt: nowIso(),
      } } : {}),
      validityYears: request.validityYears,
      benefits: request.benefits,
      schedule: request.schedule,
      requiredInitialCentavos: request.requiredInitialCentavos,
      raNumber: request.signedReference,
      signedAgreementRecordedDate: today(),
      sellerMemberId: request.sellerMemberId,
      referrerMemberId: request.referrerMemberId,
      genealogy: genealogyOf(members, request.sellerMemberId),
      status: "finalized",
      customerAccepted: true,
      preparedBy: request.proposedBy,
      createdAt: today(),
      submittedAt: today(),
      reviewedBy: request.approvedBy,
      finalizedAt: today(),
      returnReason: null,
      cancelReason: null,
      replacesContractId: contract.id,
      history: [
        { at: nowIso(), actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.CONTRACT_PREPARED, note: `Replaces ${oldNumber}` },
        { at: nowIso(), actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.CONTRACT_FINALIZED, note: replacementLabel },
      ],
    };
    const newSale: Sale = {
      id: newSaleId,
      contractId: newContractId,
      customerId: contract.customerId,
      productCode: request.productCode,
      branchId: oldSale.branchId || members.find((member) => member.id === request.sellerMemberId)?.branchId || customer.branchId || "branch-a",
      valueCentavos: request.priceCentavos,
      recordedDate: today(),
      approval: { approvedAt: request.approvedAt ?? nowIso(), approvedBy: request.approvedBy ?? actor.userId },
      sellerMemberId: request.sellerMemberId,
      referrerMemberId: request.referrerMemberId,
      team: newContract.genealogy,
      status: "pending",
      confirmedDate: null,
      financialHold: false,
      adjustments: [],
    } as Sale & { details?: Record<string, unknown> };
    (newSale as Sale & { details?: Record<string, unknown> }).details = { team: newContract.genealogy, tierChangeFromContractId: contract.id };

    const confirmation = creditCentavos > 0
      ? collectionState(newContract, [{ id: "credit", contractId: newContractId, status: "verified", amountCentavos: creditCentavos, adjustments: [], paidDate: date, countedDate: date, verifiedDate: date } as unknown as Payment], newSale).confirmation
      : null;
    if (confirmation) {
      newSale.status = "confirmed";
      newSale.confirmedDate = date;
      newSale.adjustments = [{ id: newId(), date, amountCentavos: request.priceCentavos, kind: "confirmation", reason: "Approved collection reached 25%", actorId: actor.userId }];
    }

    const fx = commissionEffects();
    // The replacement number is issued when the customer already has an approved sale, a signed reference, approved rates and credited money.
    const [rateContext, issued] = await Promise.all([loadVipIssuanceRateContext(), loadMonthVipNumbers()]);
    const issuerContract = { ...newContract, requiredInitialCentavos: creditCentavos > 0 ? Math.min(newContract.requiredInitialCentavos ?? creditCentavos, creditCentavos) : newContract.requiredInitialCentavos };
    const creditPaymentId = newId();
    const creditPayment = creditCentavos > 0
      ? ({
        id: creditPaymentId, contractId: newContractId, customerId: contract.customerId, saleId: newSaleId, purpose: "credit_transfer",
        amountCentavos: creditCentavos, method: CREDIT_TRANSFER_METHOD, paidDate: date, countedDate: date, referenceNo: null,
        documentNo: null, evidenceFileName: null, submittedBy: actor.userId, submittedAt: nowIso(), status: "verified",
        verifiedBy: actor.userId, verifiedAt: nowIso(), verifiedDate: date, decisionReason: null, adjustments: [], history: [],
      } as unknown as Payment)
      : null;
    const issuance = creditPayment
      ? vipIssuance(issuerContract, newSale, [creditPayment], rateContext, issued, vipReferralVerified(newSale, customer))
      : null;
    let frozenRates = newSale.commissionRates ?? null;
    let issuedVipNumber: string | null = null;
    if (issuance && "vipNumber" in issuance && creditPayment) {
      issueVipNumberFx(fx, actor, newContract, newSale, issuance);
      frozenRates = issuance.rates;
      issuedVipNumber = issuance.vipNumber;
      newSale.commissionRates = issuance.rates;
      newSale.closedDealThresholdBp = 2_500;
    } else if (issuance && "blocker" in issuance) {
      newContract.vipNumberIssueBlocker = issuance.blocker;
    }

    // The new sale earns at its own level from zero; the credited money can confirm it and release its commissions.
    if (creditPayment && newSale.status === "confirmed" && frozenRates) {
      const newState = await loadSaleCommissionState(newSaleId);
      const collection = collectionState(newContract, [creditPayment], newSale);
      releaseCommissionsFx(fx, actor, newState, {
        saleId: newSaleId, contractId: newContractId, product: "VIP", valueCentavos: request.priceCentavos, rates: frozenRates,
        stage1Date: collection.release?.countedDate ?? null, fullPaymentDate: collection.fullPayment?.countedDate ?? null,
      });
    }
    // The replacement membership is created at full settlement; its Welcome Gift follows the new contract's benefits.
    if (creditPayment && isFullySettled(newContract, [creditPayment])) ensureMembershipFx(fx, actor, newContract);

    const oldMembership = await loadMembershipForContract(contract.id);
    // Record a gift that is already due while the old card is still active: a cancelled card can no longer release it, and the new card would miss those points (doc 09 §18).
    if (oldMembership?.status === "active") await ledgerOf(actor, oldMembership, contract);
    const part = await closeOldSale(actor, contract, oldSale, direction, date, replacementLabel);
    // The old card stops here, so its unused points are held before anything can expire them (doc 09, 2026-12-27).
    // Its open bookings end first, so the points they kept are held too.
    const ended = oldMembership && oldMembership.status !== "cancelled" ? await endCardBookings(oldMembership, "level_change", actor) : null;
    const hold = oldMembership ? await upgradeHoldFx(actor, oldMembership, contract, date, `Card level change to ${request.productCode}`, ended?.movements, ended?.desk) : null;

    // Move the credited money out of the old receipts, oldest money first, leaving any excess for Finance refund review.
    const definitions: string[] = ["$oldContractId: UUID!", "$oldVersion: Int!", "$oldData: Contract_Data!", "$newContract: Contract_Data!", "$newSale: Sale_Data!", "$newSaleId: UUID!", "$countedMonth: String!"];
    const variables: Record<string, unknown> = { oldContractId: contract.id, oldVersion: version, countedMonth: date.slice(0, 7), newSaleId };
    const fields: string[] = [
      "monthLock: monthLock_upsert(data: { month: $countedMonth })",
      "monthBump: monthLock_updateMany(where: { month: { eq: $countedMonth }, closedAt: { isNull: true } }, data: { version_update: { inc: 1 } })",
      "newContractRow: contract_insert(data: $newContract)",
      "newSaleRow: sale_insert(data: $newSale)",
    ];
    const audits: AuditSpec[] = [...part.audits, ...(hold?.audits ?? [])];
    if (hold) {
      definitions.push(...hold.definitions);
      Object.assign(variables, hold.variables);
      fields.push(...hold.fields);
    }

    if (creditPayment) {
      definitions.push("$credit: Payment_Data!");
      variables["credit"] = {
        id: creditPayment.id, contractId: newContractId, customerId: contract.customerId, purpose: "credit_transfer",
        amountCentavos: centavosToInt64(creditCentavos), method: CREDIT_TRANSFER_METHOD, paidDate: date, countedDate: date,
        referenceNo: `CT-${date.replaceAll("-", "")}-${newId().slice(0, 8).toUpperCase()}`,
        status: "verified", submittedById: actor.userId, submittedAt: nowIso(), verifiedById: actor.userId, verifiedAt: nowIso(),
        verifiedDate: date, details: { history: [{ at: nowIso(), actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.PAYMENT_CREDIT_TRANSFERRED, note: `From ${oldNumber}` }] },
      };
      fields.push("creditPayment: payment_insert(data: $credit)");
      audits.push({ action: BUSINESS_AUDIT_ACTIONS.PAYMENT_CREDIT_TRANSFERRED, entityType: "payment", entityId: creditPaymentId, details: { module: "finance", newValue: String(creditCentavos), reason: `From ${oldNumber}`, relatedRecordIds: [contract.id, newContractId] } });

      let remaining = creditCentavos;
      let index = 0;
      for (const payment of payments.filter((item) => item.status === "verified").sort((a, b) => (a.verifiedDate ?? a.paidDate).localeCompare(b.verifiedDate ?? b.paidDate) || a.id.localeCompare(b.id))) {
        if (remaining <= 0) break;
        const available = netVerifiedCentavos(payment);
        const amount = Math.min(available, remaining);
        if (amount <= 0) continue;
        const alias = `to${index}`;
        definitions.push(`$${alias}: PaymentAdjustment_Data!`);
        variables[alias] = { id: newId(), paymentId: payment.id, kind: "transfer_out", amountCentavos: centavosToInt64(amount), date, reason: `Credit transferred to ${request.productCode} replacement ${newContractId}`, actorId: actor.userId };
        fields.push(`${alias}i: paymentAdjustment_insert(data: $${alias})`);
        audits.push({ action: BUSINESS_AUDIT_ACTIONS.PAYMENT_CREDIT_TRANSFERRED, entityType: "payment", entityId: payment.id, details: { module: "finance", newValue: String(amount), reason: `To ${request.productCode} replacement`, relatedRecordIds: [contract.id, newContractId] } });
        remaining -= amount;
        index += 1;
      }
    }

    if (oldMembership && ended) {
      const history = [...(oldMembership.history ?? []), { at: nowIso(), actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.MEMBERSHIP_CANCELLED, note: `Replaced by ${request.productCode} contract ${newContractId}` }];
      const { draft } = ended;
      definitions.push("$oldMembershipId: UUID!", "$oldMembershipVersion: Int!", "$oldMembershipHistory: Any!", ...draft.definitions);
      Object.assign(variables, draft.variables, { oldMembershipVersion: oldMembership.version ?? 0 });
      audits.push(...draft.audits);
      variables["oldMembershipId"] = oldMembership.id;
      variables["oldMembershipHistory"] = history;
      fields.push('oldMembership: membership_updateMany(where: { id: { eq: $oldMembershipId }, version: { eq: $oldMembershipVersion }, status: { ne: "cancelled" } }, data: { status: "cancelled", history: $oldMembershipHistory, version_update: { inc: 1 } }) @check(expr: "this == 1", message: "STALE_ROW")', ...draft.fields);
      audits.push({ action: BUSINESS_AUDIT_ACTIONS.MEMBERSHIP_CANCELLED, entityType: "membership", entityId: oldMembership.id, details: { module: "membership", previousValue: oldMembership.status, newValue: "cancelled", reason: "Replaced by a card level change", relatedRecordIds: [contract.id, newContractId] } });
      audits.push({ action: BUSINESS_AUDIT_ACTIONS.CARD_VOIDED, entityType: "membership", entityId: oldMembership.id, details: { module: "membership", displayReference: oldMembership.cardId, previousValue: oldMembership.cardId, newValue: "void", reason: "Replaced by a card level change", relatedRecordIds: [contract.id, newContractId] } });
    }

    // The old contract keeps its history and points to its replacement; the old number is never reused.
    contract.replacedByContractId = newContractId;
    contract.tierChange = {
      ...request, status: "confirmed", confirmedBy: actor.userId, confirmedAt: nowIso(), replacementContractId: newContractId,
      financeReviewRequired: excessCentavos > 0,
      financeReviewNote: excessCentavos > 0 ? `${excessCentavos} centavos above the ${request.productCode} price is on the old contract for Finance refund review.` : null,
    };
    const confirmationNote = special && sameApprover ? `${replacementLabel}. Same Super Administrator approved and confirmed.` : replacementLabel;
    contract.history.push({ at: nowIso(), actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.SALE_TIER_CHANGE_CONFIRMED, note: confirmationNote });
    const oldColumns = contractColumns(contract);
    variables["oldData"] = { ...oldColumns.columns, details: oldColumns.details, collectionVersion: version + 1 };
    fields.push("oldContract: contract_updateMany(where: { id: { eq: $oldContractId }, collectionVersion: { eq: $oldVersion } }, data: $oldData)");

    const newColumns = contractColumns(newContract);
    variables["newContract"] = { id: newContractId, ...newColumns.columns, createdAt: nowIso(), details: newColumns.details };
    const newSaleDetails = (newSale as Sale & { details?: Record<string, unknown> }).details ?? {};
    variables["newSale"] = {
      id: newSaleId, contractId: newContractId, customerId: contract.customerId, productCode: request.productCode, branchId: newSale.branchId,
      valueCentavos: centavosToInt64(request.priceCentavos), recordedDate: newSale.recordedDate,
      sellerMemberId: request.sellerMemberId ?? undefined, referrerMemberId: request.referrerMemberId ?? undefined,
      status: newSale.status, approvedById: request.approvedBy ?? undefined, approvedAt: request.approvedAt ?? undefined,
      confirmedDate: newSale.confirmedDate ?? undefined, financialHold: false, details: newSaleDetails,
    };
    if (newSale.status === "confirmed") {
      definitions.push("$newAdjDate: Date!", "$newAdjAmount: Int64!", "$newAdjReason: String!", "$newAdjActor: UUID!");
      fields.push("newAdjustment: saleAdjustment_insert(data: { saleId: $newSaleId, date: $newAdjDate, amountCentavos: $newAdjAmount, kind: \"confirmation\", reason: $newAdjReason, actorId: $newAdjActor })");
      Object.assign(variables, { newAdjDate: date, newAdjAmount: centavosToInt64(request.priceCentavos), newAdjReason: "Approved collection reached 25%", newAdjActor: actor.userId });
    }

    audits.push({ action: BUSINESS_AUDIT_ACTIONS.SALE_TIER_CHANGE_CONFIRMED, entityType: "contract", entityId: contract.id, details: { module: "contracts", previousValue: request.previousProductCode, newValue: request.productCode, reason: special && sameApprover ? `${request.reason} Same Super Administrator approved and confirmed.` : request.reason, relatedRecordIds: [newContractId, oldSale.id, newSaleId], displayReference: oldNumber } });
    audits.push({ action: BUSINESS_AUDIT_ACTIONS.VIP_NUMBER_REPLACED, entityType: "contract", entityId: contract.id, details: { module: "contracts", previousValue: oldNumber, newValue: issuedVipNumber ?? "pending issuance", reason: replacementLabel, relatedRecordIds: [newContractId] } });

    const guards = [
      "query @redact {",
      "  m: monthLock(key: { month: $countedMonth }) @check(expr: \"response.monthBump == 1\", message: \"MONTH_CLOSED\") { month }",
      "  c: contract(id: $oldContractId) @check(expr: \"response.oldContract == 1\", message: \"STALE_CONTRACT\") { id }",
      "  s: sale(id: $oldSaleId) @check(expr: \"response.oldSale == 1\", message: \"STALE_SALE\") { id }",
      "}",
    ].join("\n");

    try {
      await transact(actor, {
        variableDefinitions: [...definitions, ...part.definitions, ...fx.definitions].join(", "),
        fields: [...fields, ...part.fields, ...fx.fields, guards].join("\n"),
        variables: { ...variables, ...part.variables, ...fx.variables },
        audit: [...audits, ...fx.audits],
        markers: {
          MONTH_CLOSED: conflict("month_closed", "The posting month closed while this change was being confirmed."),
          STALE_CONTRACT: conflict("contract_changed", "This contract changed while you were working. Reload and try again."),
          STALE_SALE: conflict("sale_changed", "The old sale changed while you were working. Reload and try again."),
        },
      });
      return (await loadContract(id))!.contract;
    } catch (error) {
      if (isVipNumberTaken(error) && attempt < 2) continue;
      if (error instanceof Error && "code" in error && ((error as { code: string }).code === "month_closed" || (error as { code: string }).code === "contract_changed") && attempt < 2) {
        const latest = await loadContract(id);
        if (latest?.contract.tierChange?.status === "confirmed") throw conflict("tier_change_confirmed", "This card level change was already confirmed.");
        continue;
      }
      throw error;
    }
  }
  throw conflict("busy", "This card level change could not be confirmed. Try again.");
}
