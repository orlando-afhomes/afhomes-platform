import "server-only";
import type { VipCommissionCorrection } from "@/data/contracts/sale-repository";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { selfApprovalNote } from "@/modules/audit/self-approval";
import { commissionStageAmounts } from "@/modules/commissions/rules";
import { adjustedRate, frozenRate, resolveCommissionRate } from "@/modules/commissions/rate-schedule";
import type { FrozenCommissionRate } from "@/modules/commissions/types";
import { vipNumberIssueDate } from "@/modules/membership/rules";
import { firstOpenDate } from "@/modules/finance/month-close";
import { daysPastDue, isFullySettled } from "@/modules/finance/rules";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { canSeeContractRecord } from "@/modules/identity/record-scope";
import { evaluateSaleParties, salePartyBlockMessage } from "@/modules/sales/accreditation-standing";
import type { Sale } from "@/modules/sales/types";
import type { Actor } from "@/server/auth/actor";
import { loadScopeMembers, loadScopeMembersByIds, requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { dbRead, listAll } from "@/server/db";
import { centavosToInt64 } from "@/server/money";
import { loadCommissionRatePeriods, loadCommissionRateSettings, loadCommissionsOfSale, loadContract, loadCustomer, loadMemberDesignations, loadPaymentsOfContract, loadSale } from "@/server/repositories/records";
import { loadAccreditations } from "@/server/repositories/sales-network";
import { conflict, invalid, notFound, nowIso, today, transact, type AuditSpec } from "@/server/services/common";
import { applyCommissionTriggerFx, commissionEffects, loadSaleCommissionState } from "@/server/services/commissions";

// A status change only applies while the sale is still in the state it was read in. A concurrent second request then
// fails the row-count check and rolls back its reversal, audit events and commission effects (IR sale-status finding).
const SALE_GUARD = 'query @redact { s: sale(id: $id) @check(expr: "response.sale == 1", message: "STALE_SALE") { id } }';
const SALE_MARKERS = { STALE_SALE: conflict("sale_changed", "This sale changed while you were working. Reload and try again.") };

/** Administrator or Super Administrator approves a recorded sale; receipts can be verified only after this (doc 07, 13). */
export async function approveSale(actor: Actor, id: string): Promise<Sale> {
  requireOperation(actor, "contracts.approve");
  const sale = await loadSale(id);
  const contract = sale ? await loadContract(sale.contractId) : null;
  if (!sale || !contract || !canSeeContractRecord(actor.identity, contract.contract)) throw notFound("Sale");
  if (sale.status === "cancelled" || sale.status === "rejected") throw conflict("sale_closed", "This sale cannot be approved.");
  if (sale.approval) return sale;
  const partyIds = [sale.sellerMemberId, sale.referrerMemberId].filter((id): id is string => Boolean(id));
  const [parties, accreditations] = await Promise.all([loadScopeMembersByIds(partyIds), loadAccreditations()]);
  const { blocked } = evaluateSaleParties(
    [
      { role: "seller", memberId: sale.sellerMemberId, memberStatus: parties.find((member) => member.id === sale.sellerMemberId)?.status },
      { role: "referrer", memberId: sale.referrerMemberId, memberStatus: parties.find((member) => member.id === sale.referrerMemberId)?.status },
    ],
    accreditations,
    sale.recordedDate,
  );
  if (blocked.length > 0) throw conflict("party_ineligible", salePartyBlockMessage(blocked[0]));
  const selfNote = selfApprovalNote(contract.contract.preparedBy, actor.userId, "prepared this contract");
  try {
    await transact(actor, {
      variableDefinitions: "$id: UUID!, $by: UUID!, $at: Timestamp!",
      fields: `upd: sale_updateMany(where: { id: { eq: $id }, approvedAt: { isNull: true } }, data: { approvedById: $by, approvedAt: $at })
query @redact { sale(id: $id) @check(expr: "response.upd == 1", message: "ALREADY_APPROVED") { id } }`,
      variables: { id: sale.id, by: actor.userId, at: nowIso() },
      audit: [{
        action: BUSINESS_AUDIT_ACTIONS.SALE_APPROVED,
        entityType: "sale",
        entityId: sale.id,
        details: {
          module: "sales",
          newValue: "approved",
          relatedRecordIds: [sale.contractId],
          ...(selfNote ? { reason: selfNote } : {}),
        },
      }],
      markers: { ALREADY_APPROVED: conflict("sale_changed", "This sale was approved by someone else.") },
    });
  } catch (error) {
    // Two approvals at once: the second finds it already approved, which is the result it wanted.
    const latest = await loadSale(id);
    if (latest?.approval) return latest;
    throw error;
  }
  return (await loadSale(id))!;
}

type SaleDetails = Record<string, unknown>;

type SaleCommissionCorrection = Omit<VipCommissionCorrection, "referrerMemberId"> & { referrerMemberId?: string | null };

/**
 * Corrects the referrer or the frozen DSC/DRI rates of an active VIP sale (doc 08).
 * Rates can only be corrected once the sale carries frozen rates (F6); referrer-only
 * corrections work now. An omitted referrer keeps the current one.
 */
export async function correctSaleCommission(actor: Actor, id: string, input: SaleCommissionCorrection): Promise<Sale> {
  const canApprove = hasOperationPermission(actor.identity, "contracts.approve");
  requireOperation(actor, canApprove ? "contracts.approve" : "contracts.prepare");
  requireModuleAction(actor, "sales", "edit");
  const sale = await loadSale(id);
  const contract = sale ? await loadContract(sale.contractId) : null;
  if (!sale || !contract || !canSeeContractRecord(actor.identity, contract.contract)) throw notFound("Sale");
  if (sale.status !== "pending" && sale.status !== "confirmed") throw conflict("sale_closed", "Choose an active VIP sale.");
  const payments = await loadPaymentsOfContract(sale.contractId, sale.id);
  if (!canApprove && payments.some((payment) => payment.verifiedDate)) {
    throw conflict("approval_required", "Only an Administrator or Super Administrator can correct a sale after its first approved receipt.");
  }
  if (!canApprove && (input.dscRateBp !== undefined || input.driRateBp !== undefined)) throw conflict("approval_required", "Only an Administrator or Super Administrator can correct a frozen rate.");
  const reason = input.reason.trim();
  if (!reason) throw invalid("Enter the reason for the correction.", { reason: "Enter the reason for the correction." });
  const referrer = input.referrerMemberId === undefined ? sale.referrerMemberId : input.referrerMemberId;
  if (referrer && !(await loadScopeMembers()).some((member) => member.id === referrer)) throw invalid("Choose a valid referrer.");
  if (referrer && referrer === sale.sellerMemberId) {
    const customer = await loadCustomer(sale.customerId);
    if (!customer?.approvedAt || customer.referrerMemberId !== referrer || !customer.referralReference?.trim()) {
      throw conflict("referral_unverified", "The Administrator must verify a dated referral reference for the seller to earn both commissions.");
    }
  }
  // Doc 08 §9.3: the referrer and the frozen rates can never change once any commission on the sale was released.
  const commissions = await loadCommissionsOfSale(sale.id);
  if (commissions.some((item) => item.status !== "cancelled")) {
    throw conflict("commission_released", "A commission on this sale was already released, so its referrer and rates can no longer change.");
  }
  // shortcut: accreditation standing reminders are recorded alongside commission effects; standing is checked at customer approval.

  const previousRates = sale.commissionRates;
  let rates = previousRates;
  if (previousRates) {
    const closing = previousRates.find((rate) => rate.role === "DSC");
    if (!closing) throw conflict("rate_missing", "The frozen closing seller rate is missing.");
    const previousReferral = previousRates.find((rate) => rate.role === "DRI");
    let referral: FrozenCommissionRate | undefined;
    if (referrer) {
      if (previousReferral?.memberId === referrer) {
        referral = adjustedRate(previousReferral, input.driRateBp);
      } else if (input.driRateBp !== undefined) {
        referral = { memberId: referrer, role: "DRI", rateBp: input.driRateBp, source: "adjusted", issuedOn: closing.issuedOn };
      } else {
        // A changed referrer brings their own DRI rate for the number issuance date (doc 08 §9.3).
        const [designations, overrides, periods] = await Promise.all([
          loadMemberDesignations(), loadCommissionRateSettings(), loadCommissionRatePeriods(),
        ]);
        const designation = designations.get(referrer);
        if (!designation) throw conflict("rate_missing", "The referrer's position is missing. Record the position before correcting the referrer.");
        const overrideRateBp = overrides.find((item) => item.memberId === referrer && item.product === "VIP" && item.role === "DRI")?.rateBp ?? null;
        const issueDate = contract.contract.vipNumberIssuedDate ?? vipNumberIssueDate(contract.contract.vipNumber) ?? contract.contract.signedAgreementRecordedDate ?? sale.recordedDate;
        const resolved = resolveCommissionRate({ product: "VIP", designation, role: "DRI", issueDate, overrideRateBp, periods });
        if ("blocker" in resolved) throw conflict("rate_missing", resolved.blocker);
        referral = frozenRate(referrer, "DRI", issueDate, resolved);
      }
    }
    if (input.driRateBp !== undefined && !referral) throw conflict("referrer_required", "Choose a referrer before correcting a DRI rate.");
    rates = [adjustedRate(closing, input.dscRateBp), ...(referral ? [referral] : [])];
    for (const rate of rates) commissionStageAmounts(sale.valueCentavos, rate.rateBp, "VIP");
  } else if (input.dscRateBp !== undefined || input.driRateBp !== undefined) {
    throw conflict("rates_not_frozen", "The VIP Number must be issued before correcting a frozen rate.");
  }

  const detailRows = await dbRead<{ sale: { details: SaleDetails | null } | null }>(`query($id: UUID!) { sale(id: $id) { details } }`, { id });
  const details: SaleDetails = {
    ...(detailRows.sale?.details ?? {}),
    ...(rates ? { commissionRates: rates } : {}),
    ...(sale.team.length > 0 ? { team: sale.team } : {}),
    ...(sale.expiryReminders ? { expiryReminders: sale.expiryReminders } : {}),
  };
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $ref: UUID, $d: Any!",
    fields: "sale: sale_update(id: $id, data: { referrerMemberId: $ref, details: $d })",
    variables: { id: sale.id, ref: referrer ?? null, d: details },
    audit: [{
      action: BUSINESS_AUDIT_ACTIONS.VIP_SALE_COMMISSION_CORRECTED,
      entityType: "sale",
      entityId: sale.id,
      details: { module: "sales", previousValue: JSON.stringify({ referrer: sale.referrerMemberId, rates: previousRates ?? null }), newValue: JSON.stringify({ referrer: referrer ?? null, rates: rates ?? null }), reason, relatedRecordIds: [sale.contractId] },
    }],
  });
  return (await loadSale(sale.id))!;
}

/** Marks a sale on the 90-day no-payment list as Defaulted; a later verified receipt reinstates it (doc 07 section 12). */
export async function markSaleDefaulted(actor: Actor, id: string, reason: string): Promise<Sale> {
  requireOperation(actor, "contracts.approve");
  requireModuleAction(actor, "sales", "edit");
  const text = reason.trim();
  if (!text) throw invalid("Enter a reason for marking the sale as Stopped Paying.", { reason: "Enter a reason." });
  const sale = await loadSale(id);
  const contract = sale ? await loadContract(sale.contractId) : null;
  if (!sale || !contract || !canSeeContractRecord(actor.identity, contract.contract)) throw notFound("Sale");
  if (!sale.approval || (sale.status !== "pending" && sale.status !== "confirmed")) throw conflict("not_active", "Only an approval-active sale can be marked as Stopped Paying.");
  const payments = await loadPaymentsOfContract(sale.contractId, sale.id);
  // Doc 07 §12: the 90-day no-payment list counts from the last approved receipt, not its paid date.
  const lastApproval = payments.filter((payment) => payment.status === "verified" && payment.verifiedDate).map((payment) => payment.verifiedDate!).sort().at(-1);
  if (isFullySettled({ priceCentavos: sale.valueCentavos }, payments) || daysPastDue(lastApproval ?? sale.recordedDate, today()) < 90) {
    throw conflict("not_due", "The sale is not on the 90-day no-payment list.");
  }
  const closed = await listAll<{ month: string }>("closedMonths", "month");
  const date = firstOpenDate(closed, today());
  const previous = sale.status;
  const stored = await dbRead<{ sale: { details: Record<string, unknown> | null } | null }>(`query($id: UUID!) { sale(id: $id) { details } }`, { id });
  const details = { ...(stored.sale?.details ?? {}), ...(sale.team.length > 0 ? { team: sale.team } : {}), ...(sale.expiryReminders ? { expiryReminders: sale.expiryReminders } : {}), defaultedAt: today() };
  const fields = [
    `sale: sale_updateMany(where: { id: { eq: $id }, status: { eq: "${previous}" } }, data: { status: "defaulted", financialHold: true, details: $details })`,
    ...(previous === "confirmed" ? ["adjustment: saleAdjustment_insert(data: { saleId: $id, date: $date, amountCentavos: $amount, kind: \"reversal\", reason: $reason, actorId: $actor })"] : []),
  ].join("\n");
  const audit = [
    { action: BUSINESS_AUDIT_ACTIONS.SALE_DEFAULTED, entityType: "sale", entityId: sale.id, details: { module: "sales", previousValue: previous, newValue: "defaulted", reason: text } },
    ...(sale.financialHold ? [] : [{ action: BUSINESS_AUDIT_ACTIONS.FINANCIAL_HOLD_APPLIED, entityType: "sale", entityId: sale.id, details: { module: "finance", previousValue: "no_hold", newValue: "financial_hold", relatedRecordIds: [sale.contractId] } }]),
  ];
  // F6: Defaulted is a clawback trigger — unpaid commission is held and paid commission becomes owed (doc 08 §14.1).
  const commissionState = await loadSaleCommissionState(sale.id);
  const fx = commissionEffects();
  applyCommissionTriggerFx(fx, actor, commissionState, { saleId: sale.id, trigger: "default", date });
  await transact(actor, {
    variableDefinitions: [
      previous === "confirmed" ? "$id: UUID!, $details: Any!, $date: Date!, $amount: Int64!, $reason: String!, $actor: UUID!" : "$id: UUID!, $details: Any!",
      ...fx.definitions,
    ].filter(Boolean).join(", "),
    fields: [fields, ...fx.fields, SALE_GUARD].join("\n"),
    variables: {
      id: sale.id, details,
      ...(previous === "confirmed" ? { date, amount: centavosToInt64(-sale.valueCentavos), reason: text, actor: actor.userId } : {}),
      ...fx.variables,
    },
    audit: [...audit, ...fx.audits],
    markers: SALE_MARKERS,
  });
  return (await loadSale(sale.id))!;
}

/**
 * Director-style sale status change (Commission System User Manual, DirectorChangeSaleStatus; doc 08 §14.1):
 * a rescission or a downgrade removes the Closed Deal, holds unpaid commission and claws back paid commission.
 * The buyer's repurchase after a downgrade is a new sale that earns from zero (doc 08 §14.1).
 */
export async function changeSaleStatus(actor: Actor, id: string, input: { status: "rescinded" | "downgraded"; reason: string }): Promise<Sale> {
  requireOperation(actor, "contracts.approve");
  requireModuleAction(actor, "sales", "edit");
  const text = input.reason.trim();
  if (!text) throw invalid("Enter a reason for the status change.", { reason: "Enter a reason for the status change." });
  if (input.status !== "rescinded" && input.status !== "downgraded") throw invalid("Choose a valid sale status.");
  const sale = await loadSale(id);
  const contract = sale ? await loadContract(sale.contractId) : null;
  if (!sale || !contract || !canSeeContractRecord(actor.identity, contract.contract)) throw notFound("Sale");
  if (!sale.approval || (sale.status !== "pending" && sale.status !== "confirmed")) throw conflict("not_active", "Only an approval-active sale can change status.");
  // Clawback Addendum §2(d): contract rescission applies after ninety days from booking.
  if (input.status === "rescinded" && daysPastDue(sale.recordedDate, today()) < 90) {
    throw conflict("rescission_early", "A contract can only be rescinded ninety days after booking.");
  }
  const previous = sale.status;
  const closed = await listAll<{ month: string }>("closedMonths", "month");
  const date = firstOpenDate(closed, today());
  const stored = await dbRead<{ sale: { details: Record<string, unknown> | null } | null }>(`query($id: UUID!) { sale(id: $id) { details } }`, { id });
  const details = { ...(stored.sale?.details ?? {}), ...(sale.team.length > 0 ? { team: sale.team } : {}), ...(sale.expiryReminders ? { expiryReminders: sale.expiryReminders } : {}), statusReason: text, statusChangedAt: date };
  const commissionState = await loadSaleCommissionState(sale.id);
  const fx = commissionEffects();
  applyCommissionTriggerFx(fx, actor, commissionState, { saleId: sale.id, trigger: input.status === "rescinded" ? "rescission" : "downgrade", date });
  const fields = [
    `sale: sale_updateMany(where: { id: { eq: $id }, status: { eq: "${previous}" } }, data: { status: "${input.status}", details: $details })`,
    ...(previous === "confirmed" ? ["adjustment: saleAdjustment_insert(data: { saleId: $id, date: $date, amountCentavos: $amount, kind: \"reversal\", reason: $reason, actorId: $actor })"] : []),
    ...fx.fields,
    SALE_GUARD,
  ].join("\n");
  const audit: AuditSpec[] = [
    {
      action: input.status === "rescinded" ? BUSINESS_AUDIT_ACTIONS.SALE_RESCINDED : BUSINESS_AUDIT_ACTIONS.SALE_DOWNGRADED,
      entityType: "sale", entityId: sale.id,
      details: { module: "sales", previousValue: previous, newValue: input.status, reason: text, relatedRecordIds: [sale.contractId] },
    },
    ...fx.audits,
  ];
  await transact(actor, {
    variableDefinitions: [
      previous === "confirmed" ? "$id: UUID!, $details: Any!, $date: Date!, $amount: Int64!, $reason: String!, $actor: UUID!" : "$id: UUID!, $details: Any!",
      ...fx.definitions,
    ].filter(Boolean).join(", "),
    fields,
    variables: {
      id: sale.id, details,
      ...(previous === "confirmed" ? { date, amount: centavosToInt64(-sale.valueCentavos), reason: text, actor: actor.userId } : {}),
      ...fx.variables,
    },
    audit,
    markers: SALE_MARKERS,
  });
  return (await loadSale(sale.id))!;
}
