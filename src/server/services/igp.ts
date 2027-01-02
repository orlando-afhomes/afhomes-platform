import "server-only";
import type { CorrectIgpSale, IgpAction, IgpRegister, RecordIgpSale, ReissueIgpSale, SubmitIgpReceipt } from "@/data/contracts/igp-repository";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { getCurrentAccreditationRecord, getSellerStanding } from "@/modules/accreditation/eligibility";
import type { AccreditationRecord } from "@/modules/accreditation/types";
import type { GenealogyEntry } from "@/modules/contracts/types";
import { firstOpenDate } from "@/modules/finance/month-close";
import { PAYMENT_METHODS, type Payment } from "@/modules/finance/types";
import { totalVerifiedCentavos } from "@/modules/finance/rules";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { canSeeContractRecord } from "@/modules/identity/record-scope";
import type { OrgMember } from "@/modules/organization/types";
import { DEFAULT_IGP_GRANT_TIER_RULES, type IgpBuyerMembership, type IgpGrantTierRule, type IgpProject, type IgpReceipt, type IgpSale, type IgpScheme, type IgpUnit, type JadAccreditation } from "@/modules/igp/types";
import { formatIgpSeriesNumber, grantTierRulesProblem, IGP_SELF_REFERRAL_COPY, igpChecklist, igpCountedPayments, igpGrantTier, igpMilestones, igpPriceBand, igpReceiptPayment, igpChangedValue, igpSaleAdjustments, isIgpDefaultReviewDue, jadAccreditationOn, jadNumberProblem } from "@/modules/igp/rules";
import { commissionRateSummary, resolveCommissionRate, resolveIssuanceCommissionRates, frozenRate } from "@/modules/commissions/rate-schedule";
import type { CommissionStage, FrozenCommissionRate } from "@/modules/commissions/types";
import { igpCommissionCredit, igpReviewReason, igpStoppedReview } from "@/modules/igp/commissions";
import { addYearsToDate, manilaDateOf, parseManilaDateOnly } from "@/shared/lib/dates";
import { formatPeso } from "@/shared/lib/money";
import { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { loadScopeMembers, requireAnyModule, requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { dbRead, listAll, uniqueViolation } from "@/server/db";
import { centavosToInt64, int64ToCentavos } from "@/server/money";
import { loadCommissionRatePeriods, loadCommissionRateSettings, loadMemberDesignations } from "@/server/repositories/records";
import { conflict, invalid, newId, notFound, nowIso, today, transact, type AuditSpec } from "@/server/services/common";
import { cancelReplacedCommissionsFx, commissionEffects, type CommissionEffects } from "@/server/services/commissions";
import { IGP_COMMISSION_MARKERS, igpCommissionInfo, igpCommissionsOn, seesAllCommissions, igpTriggerFx, loadIgpCommissionRecord, releaseIgpCommissionsFx, resolveIssuedRates } from "@/server/services/igp-commissions";
import { nextFreeCashDocumentNo, paperNumberTaken } from "@/server/services/payments";
import { PAPER_CLAIM_DEFINITION, PAPER_CLAIM_FIELD, paperNumberClaim, paperNumberConflict, paperNumberSequenceConflict, type PaperNumberClaim } from "@/server/services/paper-numbers";
import { REFERRAL_CLAIM, referralConflict, settleReferralReference, type ReferralIssue } from "@/server/services/referral-numbers";

/**
 * Property sales (IGP; doc 14). F4 connects entry, approval, documents, cancellation,
 * reissue, correction, the JA&D register, the collection threshold and the history
 * import. Receipt decisions feed payroll and month close; receipts stay embedded on the sale.
 */

type Receipt = IgpReceipt;

type IgpSaleRecord = IgpSale & { receipts: Receipt[] };

type IgpRow = {
  id: string; priceCentavos: string; scheme: string; termMonths: number; clauses: string; date: string; seriesNumber: string; sequence: number;
  status: string; customer: { id: string; displayName: string } | null; project: { id: string } | null; unit: { id: string } | null;
  sellerMember: { id: string; displayName: string } | null; referrerMember: { id: string; displayName: string } | null;
  createdBy: { id: string } | null; approvedBy: { id: string } | null; details: Record<string, unknown> | null;
};
const IGP_SALE_FIELDS = "id priceCentavos scheme termMonths clauses date seriesNumber sequence status customer { id displayName } project { id } unit { id } sellerMember { id displayName } referrerMember { id displayName } createdBy { id } approvedBy { id } details";

type AccreditationRow = { id: string; member: { id: string } | null; number: string; approvedDate: string; validUntil: string; replaces: string | null };
type MembershipRow = { id: string; sale: { id: string } | null; seriesNumber: string; customer: { id: string } | null; tier: string | null; grantSignedDate: string; status: string; stayPoints: string };
type SettingsRow = { id: string; key: string; thresholdBp: number; grantTierRules: IgpGrantTierRule[] | null };

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const text = (value: string): string => value.trim();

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

function businessDate(value: string, label: string): string {
  if (value !== value.trim() || !DATE_ONLY.test(value) || !parseManilaDateOnly(value) || value > today()) throw invalid(`Enter a valid ${label} on or before today.`);
  return value;
}

function asPayments(sale: Pick<IgpSale, "id" | "customerId">, receipts: readonly Receipt[]): Payment[] {
  return receipts.map((receipt) => igpReceiptPayment(sale, receipt, receipt.countedDate ?? receipt.paidDate));
}

/** The `details` JSON exactly as read, so a receipt write commits only if no other write changed it meanwhile. */
const readDetails = new WeakMap<IgpSaleRecord, Record<string, unknown> | null>();

function expectedDetailsFilter(sale: IgpSaleRecord) {
  const details = readDetails.get(sale);
  if (details === undefined) throw new Error("IGP sale details were not loaded before the write.");
  return details === null
    ? { definition: "", filter: "{ isNull: true }", variables: {} }
    : { definition: "$expectedDetails: Any!", filter: "{ eq: $expectedDetails }", variables: { expectedDetails: details } };
}

function toIgpSale(row: IgpRow, computeRegisterMilestones = true): IgpSaleRecord {
  const details = (row.details ?? {}) as Record<string, unknown>;
  const sale: IgpSaleRecord = {
    ...(details as object),
    id: row.id, customerId: row.customer?.id ?? "", projectId: row.project?.id ?? "", unitId: row.unit?.id ?? "",
    buyerName: row.customer?.displayName ?? "",
    project: (details.project as string | undefined) ?? "", unit: (details.unit as string | undefined) ?? "",
    propertyOwner: (details.propertyOwner as string | undefined) ?? "", priceCentavos: int64ToCentavos(row.priceCentavos),
    scheme: row.scheme as IgpScheme, termMonths: row.termMonths, clauses: row.clauses as IgpSale["clauses"], date: row.date,
    sellerMemberId: row.sellerMember?.id ?? "", referrerMemberId: row.referrerMember?.id ?? null,
    referrerName: row.referrerMember?.displayName ?? null,
    seriesNumber: row.seriesNumber, sequence: row.sequence, status: row.status as IgpSale["status"],
    createdBy: row.createdBy?.id ?? "", approvedBy: row.approvedBy?.id ?? null,
    adjustments: (details.adjustments as IgpSale["adjustments"] | undefined) ?? [], thresholdBp: (details.thresholdBp as number | undefined) ?? 1_000,
    sellerJadNumber: (details.sellerJadNumber as string | undefined) ?? "", expiryReminders: (details.expiryReminders as IgpSale["expiryReminders"] | undefined) ?? [],
    genealogy: (details.genealogy as IgpSale["genealogy"] | undefined) ?? [], commissionRates: (details.commissionRates as IgpSale["commissionRates"] | undefined) ?? [],
    commissionReviewReason: (details.commissionReviewReason as string | null | undefined) ?? null, documents: (details.documents as IgpSale["documents"] | undefined) ?? [],
    grantTier: details.grantTier as IgpSale["grantTier"], replacesId: (details.replacesId as string | null | undefined) ?? null,
    replacedById: (details.replacedById as string | null | undefined) ?? null, refund: (details.refund as IgpSale["refund"] | undefined) ?? null,
    closedDealDate: null, stage1Date: null, fullPaymentDate: null,
    receipts: (details.receipts as Receipt[] | undefined) ?? [],
  } as unknown as IgpSaleRecord;
  readDetails.set(sale, structuredClone(row.details));
  readStatus.set(sale, sale.status);
  readPrice.set(sale, row.priceCentavos);
  if (computeRegisterMilestones && (sale.status === "approved" || sale.status === "defaulted")) {
    const milestones = igpMilestones(sale.priceCentavos, sale.thresholdBp, asPayments(sale, sale.receipts));
    sale.closedDealDate = milestones.closedDealDate; sale.stage1Date = milestones.stage1Date; sale.fullPaymentDate = milestones.fullPaymentDate;
  }
  return sale;
}

function canSeeSale(actor: Actor, sale: Pick<IgpSale, "sellerMemberId" | "referrerMemberId" | "genealogy">): boolean {
  const identity = actor.identity;
  if (identity.status !== "active") return false;
  if (hasOperationPermission(identity, "sales.viewAll")) return true;
  const own = identity.memberId !== null && (identity.memberId === sale.sellerMemberId || identity.memberId === sale.referrerMemberId);
  return (hasOperationPermission(identity, "sales.viewOwn") && own) ||
    (hasOperationPermission(identity, "sales.viewTeam") && (own || canSeeContractRecord(identity, { genealogy: sale.genealogy })));
}

/** The sales exactly as stored; the only ones a write may start from. */
async function readIgpSales(): Promise<IgpSaleRecord[]> {
  const rows = await listAll<IgpRow>("igpSales", IGP_SALE_FIELDS);
  return rows.map((row) => toIgpSale(row));
}

/** The sales with their dated sales value worked out from the receipts, for the register and the reports. Never saved back. */
export async function loadIgpSales(): Promise<IgpSaleRecord[]> {
  const sales = await readIgpSales();
  const endedDate = await endedDates(sales);
  return sales.map((sale) => ({ ...sale, adjustments: igpSaleAdjustments(sale, asPayments(sale, sale.receipts), endedDate(sale)) }));
}

/** The day each cancelled or Stopped Paying sale ended. Sales that ended before their value was saved take it from the history. */
async function endedDates(sales: readonly IgpSaleRecord[]): Promise<(sale: IgpSaleRecord) => string | null> {
  const events = sales.some((sale) => !sale.valueSettled && (sale.status === "defaulted" || (sale.status === "cancelled" && !sale.cancelledDate)))
    ? await listAll<{ entityId: string; action: string; occurredAt: string }>("auditEvents", "entityId action occurredAt", { where: `{ action: { in: ["${BUSINESS_AUDIT_ACTIONS.IGP_SALE_CANCELLED}", "${BUSINESS_AUDIT_ACTIONS.IGP_SALE_DEFAULTED}"] } }` }) : [];
  const ended = new Map(events.map((event) => [`${event.action} ${event.entityId}`, manilaDateOf(event.occurredAt)]));
  return (sale) => sale.status === "defaulted"
    ? ended.get(`${BUSINESS_AUDIT_ACTIONS.IGP_SALE_DEFAULTED} ${sale.id}`) ?? null
    : sale.cancelledDate ?? ended.get(`${BUSINESS_AUDIT_ACTIONS.IGP_SALE_CANCELLED} ${sale.id}`) ?? sale.refund?.date ?? null;
}

/** Keeps what the reports already show for a sale and returns how to date the next change of its value (doc 13 §4.5, §6). */
async function salesValueChange(actor: Actor, sale: IgpSaleRecord, reason: string) {
  const payments = asPayments(sale, sale.receipts);
  const reported = igpSaleAdjustments(sale, payments, (await endedDates([sale]))(sale));
  const date = firstOpenDate(await listAll<{ month: string }>("closedMonths", "month"), today());
  return () => igpChangedValue(reported, sale, payments, { id: newId(), date, reason, actorId: actor.userId });
}

/**
 * Internal payroll input. Only approved receipts count, at their stored counted date. A waiting or rejected receipt
 * does not count and does not block payroll; a sale is flagged only when an approved receipt has inconsistent data
 * (never posted using the receipt date as a fallback). Flagged sales are listed by Series Number, because the payroll issue shows it.
 */
export async function listIgpPayrollSources(): Promise<{ sales: IgpSale[]; payments: Payment[]; unverifiedSaleIds: string[] }> {
  const rows = await listAll<IgpRow>("igpSales", IGP_SALE_FIELDS);
  const payments: Payment[] = [];
  const unverifiedSaleIds: string[] = [];
  const sales = rows.map((row) => {
    const { receipts, ...sale } = toIgpSale(row, false);
    if (sale.status !== "approved" && sale.status !== "defaulted") return sale;
    const counted = igpCountedPayments(sale, receipts);
    if (!counted) {
      unverifiedSaleIds.push(sale.seriesNumber);
      return sale;
    }
    payments.push(...counted);
    return { ...sale, ...igpMilestones(sale.priceCentavos, sale.thresholdBp, counted) };
  });
  return { sales, payments, unverifiedSaleIds };
}



async function loadIgpSale(id: string): Promise<IgpSaleRecord | null> {
  const result = await dbRead<{ igpSale: IgpRow | null }>(`query($id: UUID!) { igpSale(id: $id) { ${IGP_SALE_FIELDS} } }`, { id });
  return result.igpSale ? toIgpSale(result.igpSale) : null;
}

async function loadAccreditations(): Promise<JadAccreditation[]> {
  const rows = await listAll<AccreditationRow>("igpAccreditations", "id member { id } number approvedDate validUntil replaces");
  return rows.map((row) => ({ memberId: row.member?.id ?? "", number: row.number, approvedDate: row.approvedDate, validUntil: row.validUntil, replaces: row.replaces }));
}

/** AFhomes seller accreditations, used only for the suspended/ended standing check (doc 14 §6.5). */
async function loadAfhomesAccreditations(): Promise<AccreditationRecord[]> {
  const rows = await listAll<{
    member: { id: string } | null; classification: string; adminStatus: string; effectiveDate: string | null;
    expiryDate: string | null; suspensionEffectiveDate: string | null; endDate: string | null; aaNumber: string | null;
  }>("accreditations", "member { id } classification adminStatus effectiveDate expiryDate suspensionEffectiveDate endDate aaNumber");
  return rows.map((row) => ({
    memberId: row.member?.id ?? "", classification: row.classification, adminStatus: row.adminStatus,
    effectiveDate: row.effectiveDate, expiryDate: row.expiryDate, suspensionEffectiveDate: row.suspensionEffectiveDate,
    endDate: row.endDate, aaNumber: row.aaNumber,
  }) as AccreditationRecord);
}

/** A suspended seller, or one who had left on the sale date, cannot be on a new or corrected IGP sale. */
function assertPartyStanding(member: OrgMember, date: string, label: string, records: readonly AccreditationRecord[]): void {
  const current = getCurrentAccreditationRecord(records.filter((record) => record.memberId === member.id));
  if (!current) {
    if (member.status !== "active") throw invalid(`${label} is unavailable.`);
    return;
  }
  const standing = getSellerStanding(current, date);
  if (standing.state === "blocked" && (standing.reason === "SUSPENDED" || standing.reason === "ENDED")) throw invalid(`${label} is suspended or had already left on the sale date.`);
  if (standing.state === "blocked" && standing.reason === "NOT_ACTIVE") throw invalid(`${label} is unavailable.`);
  if (member.status === "suspended" && !current.suspensionEffectiveDate) throw invalid(`${label} is unavailable.`);
}

async function loadMemberships(): Promise<IgpBuyerMembership[]> {
  const rows = await listAll<MembershipRow>("igpBuyerMemberships", "id sale { id } seriesNumber customer { id } tier grantSignedDate status stayPoints");
  return rows.map((row) => ({ id: row.id, saleId: row.sale?.id ?? "", seriesNumber: row.seriesNumber, customerId: row.customer?.id ?? "", tier: row.tier, grantSignedDate: row.grantSignedDate, status: "recorded", stayPoints: "none" }));
}

type IgpReservation = { number: string; sequence: number };

/** A number is never reused, not after cancellation and not across periods (doc 14 §5; OCT R38). */
async function loadIgpReservations(date: string): Promise<IgpReservation[]> {
  return listAll<IgpReservation>("issuedNumberReservations", "number sequence", {
    where: `{ numberType: { eq: "IGP" }, month: { eq: $month } }`,
    variableDefinitions: "$month: String!",
    variables: { month: date.slice(2, 4) + date.slice(5, 7) },
  });
}

function igpReservation(seriesNumber: string, date: string, sequence: number): Record<string, unknown> {
  return { numberType: "IGP", number: seriesNumber, month: date.slice(2, 4) + date.slice(5, 7), sequence };
}

/** The singleton settings row, read-only; writes create it when an action changes a setting. */
async function loadSettings(): Promise<{ thresholdBp: number; grantTierRules: IgpGrantTierRule[] }> {
  const result = await dbRead<{ igpSettingss: SettingsRow[] }>(`query { igpSettingss(where: { key: { eq: "igp" } }, limit: 1) { id key thresholdBp grantTierRules } }`);
  const row = result.igpSettingss[0];
  if (row) return { thresholdBp: row.thresholdBp, grantTierRules: row.grantTierRules ?? DEFAULT_IGP_GRANT_TIER_RULES.map((rule) => ({ ...rule })) };
  return { thresholdBp: 1_000, grantTierRules: DEFAULT_IGP_GRANT_TIER_RULES.map((rule) => ({ ...rule })) };
}

async function loadCatalog(): Promise<{ projects: IgpProject[]; units: IgpUnit[] }> {
  const projects = await listAll<{ id: string; name: string; location: string | null; status: string }>("igpProjects", "id name location status");
  const units = await listAll<{ id: string; project: { id: string } | null; unitOrLot: string; propertyOwner: string; status: string }>("igpUnits", "id project { id } unitOrLot propertyOwner status");
  return {
    projects: projects.map((row) => ({ id: row.id, name: row.name, location: row.location, status: row.status === "active" ? "active" : "inactive" })),
    units: units.map((row) => ({ id: row.id, projectId: row.project?.id ?? "", unitOrLot: row.unitOrLot, propertyOwner: row.propertyOwner, status: row.status === "active" ? "active" : "inactive" })),
  };
}

async function loadApprovedBuyers(): Promise<Array<{ value: string; label: string }>> {
  const rows = await listAll<{ id: string; displayName: string; status: string }>("customers", "id displayName status");
  return rows.filter((row) => row.status === "approved" || row.status === "active_member").map((row) => ({ value: row.id, label: row.displayName }));
}

async function loadSellerOptions(): Promise<IgpRegister["sellers"]> {
  const rows = await listAll<{ id: string; displayName: string; designation: string; branchId: string }>("members", "id displayName designation branchId");
  return rows.map((row) => ({ value: row.id, label: row.displayName, designation: row.designation as IgpRegister["sellers"][number]["designation"], branchId: row.branchId }));
}

export async function igpRegister(actor: Actor): Promise<IgpRegister> {
  if (hasOperationPermission(actor.identity, "finance.verify")) requireAnyModule(actor, ["sales", "finance"]);
  else requireModuleAction(actor, "sales", "view");
  const canEnter = hasOperationPermission(actor.identity, "igp.enter");
  const [sales, accreditations, memberships, settings] = await Promise.all([
    loadIgpSales(), loadAccreditations(), loadMemberships(), loadSettings(),
  ]);
  const visible = sales.filter((sale) => canSeeSale(actor, sale));
  const [buyers, sellers] = canEnter ? await Promise.all([loadApprovedBuyers(), loadSellerOptions()]) : [[], []];
  const commissionOf = await igpCommissionInfo(actor, visible);
  // The review text can name another person's amount, so a seller never receives it.
  const hidden = seesAllCommissions(actor) ? {} : { commissionReviewReason: null };
  return {
    sales: visible.reverse().map((sale) => {
      const payments = asPayments(sale, sale.receipts);
      const view = sale as IgpSaleRecord & { buyerName?: string; referrerName?: string | null };
      const commission = commissionOf(sale);
      return { ...sale, ...hidden, ...(commission ? { commission } : {}), receipts: sale.receipts, buyerName: view.buyerName ?? "", referrerName: view.referrerName ?? null, collectedCentavos: totalVerifiedCentavos(payments), defaultReviewDue: isIgpDefaultReviewDue(sale, payments, today()) } as IgpRegister["sales"][number];
    }),
    buyers,
    sellers,
    accreditations: canEnter ? accreditations : [],
    thresholdBp: canEnter ? settings.thresholdBp : 0,
    grantTierRules: canEnter ? settings.grantTierRules : [],
    buyerMemberships: memberships.filter((membership) => visible.some((sale) => sale.id === membership.saleId)),
  };
}

export async function listIgpCatalogFor(actor: Actor) {
  requireModuleAction(actor, "sales", "view");
  const manager = hasOperationPermission(actor.identity, "igp.manage");
  const canEnter = hasOperationPermission(actor.identity, "igp.enter");
  if (!manager && !canEnter) return { projects: [], units: [] };
  const { projects, units } = await loadCatalog();
  const sales = await loadIgpSales();
  const visibleProjects = projects.filter((project) => manager || project.status === "active");
  const ids = new Set(visibleProjects.map((project) => project.id));
  return {
    projects: visibleProjects.map((project) => ({
      ...project,
      inUse: sales.some((sale) => sale.projectId === project.id),
      unitCount: units.filter((unit) => unit.projectId === project.id).length,
    })),
    units: units.filter((unit) => ids.has(unit.projectId) && (manager || unit.status === "active")).map((unit) => ({ ...unit, inUse: sales.some((sale) => sale.unitId === unit.id) })),
  };
}

function requireManage(actor: Actor): void {
  requireOperation(actor, "igp.manage");
}

/** Only an Administrator may save a sale whose closing seller is also the referrer (doc 14 §6.7). */
function requireSelfReferral(actor: Actor): void {
  if (!hasOperationPermission(actor.identity, "igp.manage")) throw new ApiError(403, "forbidden", IGP_SELF_REFERRAL_COPY);
}

async function monthlySequence(date: string): Promise<number> {
  const month = date.slice(0, 7);
  const [sales, reserved] = await Promise.all([loadIgpSales(), loadIgpReservations(date)]);
  return Math.max(1, ...sales.filter((sale) => sale.date.startsWith(month)).map((sale) => sale.sequence + 1), ...reserved.map((row) => row.sequence + 1));
}

type PrepareInput = {
  customerId: string; projectId: string; unitId: string; priceCentavos: number; scheme: IgpScheme; termMonths: number;
  clauses: "S" | "N"; sellerMemberId: string; referrerMemberId: string | null;
  /** Kept from the replaced sale on reissue; a new sale gets its RF reference from `referralDate` in recordSale. */
  referralReference?: string;
  entry: "reservation" | "cts"; date: string;
};

async function prepareSale(actor: Actor, input: PrepareInput, replaced?: IgpSaleRecord): Promise<IgpSaleRecord> {
  const issueDate = businessDate(input.date, "issue date");
  const catalog = await loadCatalog();
  const project = catalog.projects.find((item) => item.id === input.projectId);
  if (!project || project.status !== "active") throw invalid("Choose an active project.");
  const unit = catalog.units.find((item) => item.id === input.unitId && item.projectId === input.projectId);
  if (!unit || unit.status !== "active") throw invalid("Choose an active unit or lot of this project.");
  const copy = replaced && replaced.projectId === input.projectId && replaced.unitId === input.unitId
    ? { project: replaced.project, unit: replaced.unit, propertyOwner: replaced.propertyOwner }
    : { project: project.name, unit: unit.unitOrLot, propertyOwner: unit.propertyOwner };
  igpPriceBand(input.priceCentavos);
  if (input.entry !== "reservation" && input.entry !== "cts") throw invalid("Choose the reason for issuing the Series Number.");
  if (input.entry === "cts" && input.scheme !== "T") throw invalid("The Contract to Sell entry applies to Terms sales.");
  if (input.scheme !== "C" && input.scheme !== "T") throw invalid("Choose Cash or Terms.");
  if (input.clauses !== "S" && input.clauses !== "N") throw invalid("Choose Standard or Non-Standard clauses.");
  if (!Number.isInteger(input.termMonths) || input.termMonths < 1 || input.termMonths > 36) throw invalid("Enter whole months from 1 to 36.", { termMonths: "Enter whole months from 1 to 36." });
  if (input.scheme === "C" && input.termMonths !== 1) throw invalid("Cash uses one month.", { termMonths: "Cash uses one month." });
  const sequence = await monthlySequence(issueDate);
  const seriesNumber = formatIgpSeriesNumber({ date: issueDate, sequence, priceCentavos: input.priceCentavos, scheme: input.scheme, termMonths: input.termMonths, clauses: input.clauses });
  if ((await readIgpSales()).some((sale) => sale.seriesNumber === seriesNumber) || (await loadIgpReservations(issueDate)).some((row) => row.number === seriesNumber)) {
    throw conflict("series_taken", "This Series Number was already used.");
  }
  const buyers = replaced ? null : await loadApprovedBuyers();
  if (!replaced && !buyers!.some((buyer) => buyer.value === input.customerId)) throw invalid("Choose an approved buyer.");
  const accreditations = await loadAccreditations();
  const scope = await loadScopeMembers();
  const standingRecords = await loadAfhomesAccreditations();
  const seller = scope.find((member) => member.id === input.sellerMemberId);
  if (!seller) throw invalid("Choose a valid closing seller.");
  assertPartyStanding(seller, issueDate, "Closing seller", standingRecords);
  const jad = jadAccreditationOn(accreditations, seller.id, issueDate);
  if (!jad) throw invalid("Closing seller needs a JA&D accreditation number effective on the sale date.");
  let referrer: OrgMember | undefined;
  let referrerJad: JadAccreditation | null = null;
  if (input.referrerMemberId) {
    referrer = scope.find((member) => member.id === input.referrerMemberId);
    if (!referrer) throw invalid("Choose a valid referrer.");
    assertPartyStanding(referrer, issueDate, "Referrer", standingRecords);
    referrerJad = jadAccreditationOn(accreditations, referrer.id, issueDate) ?? null;
    if (!referrerJad) throw invalid("Referrer needs a JA&D accreditation number effective on the sale date.");
  }
  if (input.referrerMemberId === input.sellerMemberId) {
    requireSelfReferral(actor);
    if (replaced && !text(input.referralReference ?? "")) throw invalid("Enter the verified referral reference for the closing seller.");
  }
  const [overrides, periods] = await Promise.all([loadCommissionRateSettings(), loadCommissionRatePeriods()]);
  const resolvedRates = resolveIssuanceCommissionRates({
    product: "IGP", issueDate,
    seller: { memberId: seller.id, designation: seller.designation },
    referrer: referrer ? { memberId: referrer.id, designation: referrer.designation } : null,
    overrides, periods,
  });
  if ("blocker" in resolvedRates) throw conflict("rate_missing", resolvedRates.blocker);
  const settings = await loadSettings();
  const id = newId();
  return {
    ...copy, id, customerId: input.customerId, projectId: input.projectId, unitId: input.unitId, priceCentavos: input.priceCentavos,
    scheme: input.scheme, termMonths: input.termMonths, clauses: input.clauses, sellerMemberId: seller.id,
    referrerMemberId: input.referrerMemberId, ...(replaced && input.referralReference?.trim() ? { referralReference: input.referralReference.trim() } : {}),
    entry: input.entry, date: issueDate, sequence, seriesNumber, status: "pending", createdBy: actor.userId, approvedBy: null,
    thresholdBp: settings.thresholdBp, adjustments: [], sellerJadNumber: jad.number,
    expiryReminders: [...(jad.validUntil < issueDate ? [{ party: "Closing seller" as const, validUntil: jad.validUntil }] : []), ...(referrerJad && referrerJad.validUntil < issueDate ? [{ party: "Referrer" as const, validUntil: referrerJad.validUntil }] : [])],
    genealogy: genealogyOf(scope, seller.id),
    commissionRates: resolvedRates.rates, commissionReviewReason: null, documents: igpChecklist(input.scheme, input.entry),
    replacesId: replaced?.id ?? null, replacedById: null, refund: null, closedDealDate: null, stage1Date: null, fullPaymentDate: null,
    receipts: [],
  } as IgpSaleRecord;
}

/** The insert payload; the domain fields beyond the columns travel in `details`. */
function saleData(sale: IgpSaleRecord): Record<string, unknown> {
  const { id, customerId, projectId, unitId, priceCentavos, scheme, termMonths, clauses, date, sellerMemberId, referrerMemberId, seriesNumber, sequence, status, createdBy, approvedBy, receipts, ...details } = sale;
  void approvedBy;
  return { id, customerId, projectId: projectId || null, unitId: unitId || null, priceCentavos: centavosToInt64(priceCentavos), scheme, termMonths, clauses, date, sellerMemberId, referrerMemberId: referrerMemberId || null, seriesNumber, sequence, status, createdById: createdBy, details: { ...details, receipts } };
}

async function insertSale(actor: Actor, sale: IgpSaleRecord, audits: AuditSpec[], claim: PaperNumberClaim | null, referral: ReferralIssue | null = null): Promise<void> {
  await transact(actor, {
    variableDefinitions: `$d: IgpSale_Data!, $reservation: IssuedNumberReservation_Data!${claim ? `, ${PAPER_CLAIM_DEFINITION}` : ""}${referral ? `, ${REFERRAL_CLAIM.definitions}` : ""}`,
    fields: `sale: igpSale_insert(data: $d)\nreservation: issuedNumberReservation_insert(data: $reservation)${claim ? `\n${PAPER_CLAIM_FIELD}` : ""}${referral ? `\n${REFERRAL_CLAIM.fields}` : ""}`,
    variables: { d: saleData(sale), reservation: igpReservation(sale.seriesNumber, sale.date, sale.sequence), ...(claim ? { claim: claim.data } : {}), ...(referral ? { referral: referral.claim } : {}) },
    audit: audits,
  });
}

async function saveDetails(actor: Actor, sale: IgpSaleRecord, status: string, audits: AuditSpec[], extra?: { definitions: string; fields: string; variables: Record<string, unknown> }, fx: CommissionEffects = commissionEffects()): Promise<void> {
  // Write every column as well as the details: a correction changes `priceCentavos` and
  // `referrerMemberId`, and the reader prefers the columns over `details`.
  const expected = readStatus.get(sale);
  if (!expected) throw new Error("An IGP sale must be read through findSale before it is saved.");
  const details = expectedDetailsFilter(sale);
  const { id: _id, ...columns } = saleData(sale);
  void _id;
  await transact(actor, {
    variableDefinitions: ["$id: UUID!", "$expected: String!", "$expectedPrice: Int64!", details.definition, "$data: IgpSale_Data!", extra?.definitions, ...fx.definitions].filter(Boolean).join(", "),
    fields: `sale: igpSale_updateMany(where: { id: { eq: $id }, status: { eq: $expected }, priceCentavos: { eq: $expectedPrice }, details: ${details.filter} }, data: $data)\n${extra?.fields ?? ""}\n${fx.fields.join("\n")}\n${igpGuard("$id", "sale")}`,
    variables: { id: sale.id, expected, expectedPrice: readPrice.get(sale), ...details.variables, data: { ...columns, status }, ...extra?.variables, ...fx.variables },
    markers: { ...IGP_COMMISSION_MARKERS, ...IGP_MARKERS },
    audit: [...audits, ...fx.audits],
  });
}

const auditOf = (sale: IgpSaleRecord, action: string, details: Record<string, unknown> = {}) => ({
  action, entityType: "sale", entityId: sale.id, details: { module: "sales", displayReference: sale.seriesNumber, ...details },
});

function saleDetails(sale: IgpSaleRecord): Record<string, unknown> {
  const { id: _id, customerId: _c, projectId: _p, unitId: _u, seriesNumber: _s, sequence: _q, status: _st, createdAt: _cr, ...rest } = sale as IgpSaleRecord & { createdAt?: unknown };
  void _id; void _c; void _p; void _u; void _s; void _q; void _st; void _cr;
  return rest as unknown as Record<string, unknown>;
}

// IGP writes apply only while the sale still has the status it was read with. A second simultaneous request then fails
// the row-count check and rolls back its status change, details and audit events (IR igp-writes finding).
// A receipt write also compares the whole stored `details` JSON, so two receipt actions on the same sale can never
// overwrite each other even though the sale keeps its status.
const readStatus = new WeakMap<IgpSaleRecord, string>();
// The price is its own column, so a price correction saved at the same moment would not show in `details`.
const readPrice = new WeakMap<IgpSaleRecord, unknown>();
const igpGuard = (idVariable: string, alias: string) => `query @redact { s: igpSale(id: ${idVariable}) @check(expr: "response.${alias} == 1", message: "STALE_IGP_SALE") { id } }`;
const IGP_MARKERS = { STALE_IGP_SALE: conflict("igp_sale_changed", "This property sale changed while you were working. Reload and try again.") };

/** A receipt write commits only if the sale's stored details are still exactly what was read. */
async function saveReceipts(actor: Actor, sale: IgpSaleRecord, audits: AuditSpec[], options: { countedMonth?: string; claim?: PaperNumberClaim; fx?: CommissionEffects } = {}): Promise<void> {
  const { countedMonth, claim, fx = commissionEffects() } = options;
  const expected = readStatus.get(sale);
  const expectedDetails = expectedDetailsFilter(sale);
  if (!expected) throw new Error("IGP sale status was not loaded before the write.");
  const { id: _id, ...data } = saleData(sale);
  void _id;
  // The counted month's lock row is changed first, so an approval and a month close commit one after the other.
  await transact(actor, {
    variableDefinitions: ["$id: UUID!", "$expected: String!", "$expectedPrice: Int64!", "$data: IgpSale_Data!", expectedDetails.definition, countedMonth ? "$countedMonth: String!" : "", claim ? PAPER_CLAIM_DEFINITION : "", ...fx.definitions].filter(Boolean).join(", "),
    fields: [
      countedMonth ? "monthLock: monthLock_upsert(data: { month: $countedMonth })" : "",
      countedMonth ? 'monthBump: monthLock_updateMany(where: { month: { eq: $countedMonth }, closedAt: { isNull: true } }, data: { version_update: { inc: 1 } })' : "",
      `sale: igpSale_updateMany(where: { id: { eq: $id }, status: { eq: $expected }, priceCentavos: { eq: $expectedPrice }, details: ${expectedDetails.filter} }, data: $data)`,
      claim ? PAPER_CLAIM_FIELD : "",
      ...fx.fields,
      `query @redact {
        ${countedMonth ? 'm: monthLock(key: { month: $countedMonth }) @check(expr: "response.monthBump == 1", message: "MONTH_CLOSED") { month }' : ""}
        s: igpSale(id: $id) @check(expr: "response.sale == 1", message: "STALE_IGP_SALE") { id }
      }`,
    ].filter(Boolean).join("\n"),
    variables: { id: sale.id, expected, expectedPrice: readPrice.get(sale), data, ...expectedDetails.variables, ...(countedMonth ? { countedMonth } : {}), ...(claim ? { claim: claim.data } : {}), ...fx.variables },
    markers: { ...IGP_COMMISSION_MARKERS, ...IGP_MARKERS, MONTH_CLOSED: conflict("retry", "The month closed while this receipt was being approved.") },
    audit: [...audits, ...fx.audits],
  });
}

function findSale(actor: Actor, sales: IgpSaleRecord[], id: string): IgpSaleRecord {
  const sale = sales.find((item) => item.id === id);
  if (!sale || !canSeeSale(actor, sale)) throw notFound("Property sale (IGP)");
  readStatus.set(sale, sale.status);
  return sale;
}

const receiptAudit = (action: string, receiptId: string, saleId: string, details: Record<string, unknown>) => ({
  action, entityType: "igp-receipt", entityId: receiptId, details: { module: "finance", relatedRecordIds: [saleId], ...details },
});

function receiptFor(actor: Actor, input: RecordIgpSale, documentNo: string | null): Receipt {
  const submittedAt = nowIso();
  return {
    id: newId(), purpose: input.entry === "reservation" ? "reservation" : "down_payment", amountCentavos: input.payment.amountCentavos,
    method: input.payment.method, paidDate: input.payment.paidDate, referenceNo: null, documentNo,
    status: "submitted", submittedBy: actor.userId, submittedAt, verifiedBy: null, verifiedAt: null, verifiedDate: null, decisionReason: null,
    history: [{ at: submittedAt, actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.PAYMENT_SUBMITTED, note: null }],
  };
}

/** A Clerk enters a later IGP receipt (down payment, installment or full payment). Doc 14 §7, doc 07 §9.2. */
async function submitReceipt(actor: Actor, sale: IgpSaleRecord, input: SubmitIgpReceipt): Promise<IgpSale | null> {
  requireOperation(actor, "payments.submit");
  if (!["down_payment", "installment", "full"].includes(input.purpose)) throw invalid("Select a valid payment purpose.", { purpose: "Select a valid payment purpose." });
  if (!(PAYMENT_METHODS as readonly string[]).includes(input.method)) throw invalid("Select a valid payment method.", { method: "Select a valid payment method." });
  if (!Number.isSafeInteger(input.amountCentavos) || input.amountCentavos <= 0) throw invalid("Enter an amount greater than zero.", { amountCentavos: "Enter an amount greater than zero." });
  const paidDate = businessDate(input.paidDate, "receipt date");
  if (totalVerifiedCentavos(asPayments(sale, sale.receipts)) + input.amountCentavos > sale.priceCentavos) {
    throw conflict("exceeds_balance", "This amount exceeds the outstanding balance of the property sale (IGP).");
  }
  const typed = input.documentNo?.trim() || null;
  if (typed && (await paperNumberTaken(typed))) throw conflict("duplicate_number", "This OR or reference number is already used by another payment. A duplicate is not accepted.");
  const existing = sale.receipts;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const documentNo = typed ?? (input.method === "Cash" ? await nextFreeCashDocumentNo(paidDate, input.purpose) : null);
    if (!documentNo) throw invalid("Enter the OR or bank reference number.", { documentNo: "Enter the OR or bank reference number." });
    const submittedAt = nowIso();
    const receipt: Receipt = {
      id: newId(), purpose: input.purpose, amountCentavos: input.amountCentavos, method: input.method as Payment["method"], paidDate,
      referenceNo: null, documentNo, status: "submitted", submittedBy: actor.userId, submittedAt,
      verifiedBy: null, verifiedAt: null, verifiedDate: null, countedDate: null, decisionReason: null, adjustments: [],
      history: [{ at: submittedAt, actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.PAYMENT_SUBMITTED, note: null }],
    };
    // Each attempt starts from the receipts as read, so a retried claim never leaves a ghost receipt behind.
    sale.receipts = [...existing, receipt];
    try {
      // The claim commits with the receipt, so a VIP payment can never take the same OR or bank reference number.
      await saveReceipts(actor, sale, [receiptAudit(BUSINESS_AUDIT_ACTIONS.PAYMENT_SUBMITTED, receipt.id, sale.id, { newValue: "submitted", displayReference: documentNo })], { claim: paperNumberClaim(documentNo, paidDate, attempt) });
      return loadIgpSale(sale.id);
    } catch (error) {
      if (paperNumberConflict(error) && typed) throw conflict("duplicate_number", "This OR or reference number is already used by another payment. A duplicate is not accepted.");
      if (paperNumberConflict(error) || paperNumberSequenceConflict(error)) continue;
      throw error;
    }
  }
  throw conflict("number_busy", "Could not assign a receipt number. Try again.");
}

const BOTH_STAGES: readonly CommissionStage[] = ["stage1", "full"];

/** Puts today's Closed Deal, 40% and full-payment dates on the sale and returns the stages that were not reached before. */
function updateStages(sale: IgpSaleRecord): CommissionStage[] {
  const before = { stage1: sale.stage1Date, full: sale.fullPaymentDate };
  Object.assign(sale, igpMilestones(sale.priceCentavos, sale.thresholdBp, asPayments(sale, sale.receipts)));
  return BOTH_STAGES.filter((stage) => !before[stage] && (stage === "stage1" ? sale.stage1Date : sale.fullPaymentDate));
}

/**
 * The commission of a sale whose approved collections or price just changed (doc 14 §8). Only a stage reached by this change is
 * created; an older one may have been paid outside the system and is left for Create Commissions. A commission that cannot be
 * created sets the review reason and never stops the change itself.
 */
async function releaseReachedStages(actor: Actor, sale: IgpSaleRecord, stages: readonly CommissionStage[], options: { floor?: string; lockedMonth?: string } = {}): Promise<CommissionEffects> {
  const fx = commissionEffects();
  if (!igpCommissionsOn()) return fx;
  if (sale.status === "approved") sale.commissionReviewReason = releaseIgpCommissionsFx(fx, actor, await loadIgpCommissionRecord(sale), sale, { stages, ...options });
  else if (sale.status === "defaulted" && stages.length) sale.commissionReviewReason = igpReviewReason([sale.commissionReviewReason, igpStoppedReview(stages.at(-1)!)]);
  return fx;
}

/** Finance approves a receipt. The counted date is the first open month, and the month lock serializes with month close. */
async function verifyReceipt(actor: Actor, initial: IgpSaleRecord, receiptId: string): Promise<IgpSale | null> {
  requireOperation(actor, "finance.verify");
  let current = initial;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const sale = current;
    const receipt = sale.receipts.find((item) => item.id === receiptId);
    if (!receipt) throw notFound("Receipt");
    if (receipt.status !== "submitted") throw conflict("not_verifiable", "Only a submitted receipt can be approved.");
    if (sale.status !== "approved" && sale.status !== "defaulted") throw conflict("sale_not_approved", "The property sale (IGP) must be approved before its receipts can be approved.");
    if (receipt.documentNo && (await paperNumberTaken(receipt.documentNo, { igpReceiptId: receipt.id }))) {
      throw conflict("duplicate_number", "This receipt or reference number is already used by another payment. A duplicate is never approved.");
    }
    const others = sale.receipts.filter((item) => item.id !== receipt.id && item.status === "verified");
    if (totalVerifiedCentavos(asPayments(sale, others)) + receipt.amountCentavos > sale.priceCentavos) {
      throw conflict("exceeds_price", "Approving this receipt would exceed the property price.");
    }
    const closed = await listAll<{ month: string }>("closedMonths", "month");
    const verifiedAt = nowIso();
    const verifiedDate = today();
    const countedDate = firstOpenDate(closed, receipt.paidDate);
    // Finance, the Administrator or the Super Administrator may approve a receipt they entered; the history flags it (doc 07 §5).
    const submittedBy = receipt.submittedBy ?? receipt.history.find(({ event }) => event === BUSINESS_AUDIT_ACTIONS.PAYMENT_SUBMITTED)?.actorId;
    const selfNote = submittedBy === actor.userId ? "Self-approved: the approver also submitted this receipt." : null;
    const verified: Receipt = {
      ...receipt, status: "verified", verifiedBy: actor.userId, verifiedAt, verifiedDate, countedDate, decisionReason: null,
      history: [...receipt.history, { at: verifiedAt, actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.PAYMENT_VERIFIED, note: selfNote }],
    };
    sale.receipts = sale.receipts.map((item) => item.id === receipt.id ? verified : item);
    const countedMonth = countedDate.slice(0, 7);
    const reached = updateStages(sale);
    const fx = sale.stage1Date ? await releaseReachedStages(actor, sale, reached, { lockedMonth: countedMonth }) : undefined;
    try {
      await saveReceipts(actor, sale, [receiptAudit(BUSINESS_AUDIT_ACTIONS.PAYMENT_VERIFIED, receipt.id, sale.id, {
        previousValue: receipt.status, newValue: String(receipt.amountCentavos), ...(selfNote ? { reason: selfNote } : {}),
      })], { countedMonth, fx });
      return loadIgpSale(sale.id);
    } catch (error) {
      if (error instanceof Error && "code" in error && (error as { code: string }).code === "retry" && attempt < 2) {
        const reloaded = await loadIgpSale(sale.id);
        if (!reloaded || !canSeeSale(actor, reloaded)) throw notFound("Property sale (IGP)");
        current = reloaded;
        continue;
      }
      throw error;
    }
  }
  throw conflict("busy", "Receipts are being approved at the same time. Try again in a moment.");
}

/** Rejection is a dated decision in history; the receipt is never deleted (doc 07 §14). */
async function rejectReceipt(actor: Actor, sale: IgpSaleRecord, receiptId: string, reason: string): Promise<IgpSale | null> {
  requireOperation(actor, "finance.verify");
  const decision = text(reason);
  if (!decision) throw invalid("A reason is required.", { reason: "A reason is required." });
  const receipt = sale.receipts.find((item) => item.id === receiptId);
  if (!receipt) throw notFound("Receipt");
  if (receipt.status !== "submitted") throw conflict("not_decidable", "Only a submitted receipt can be rejected.");
  const at = nowIso();
  sale.receipts = sale.receipts.map((item) => item.id === receipt.id ? {
    ...item, status: "rejected", decisionReason: decision,
    history: [...item.history, { at, actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.PAYMENT_REJECTED, note: decision }],
  } : item);
  await saveReceipts(actor, sale, [receiptAudit(BUSINESS_AUDIT_ACTIONS.PAYMENT_REJECTED, receipt.id, sale.id, {
    previousValue: receipt.status, newValue: "rejected", reason: decision,
  })]);
  return loadIgpSale(sale.id);
}

async function recordSale(actor: Actor, input: RecordIgpSale): Promise<IgpSaleRecord> {
  requireOperation(actor, "igp.enter");
  requireOperation(actor, "payments.submit");
  businessDate(input.payment.paidDate, "receipt date");
  if (!Number.isSafeInteger(input.payment.amountCentavos) || input.payment.amountCentavos <= 0 || input.payment.amountCentavos > input.priceCentavos) {
    throw invalid("Enter a receipt amount greater than zero and no more than the property price.");
  }
  if (input.entry === "reservation" && input.payment.paidDate !== input.date) throw invalid("Use the reservation receipt date as the issue date.");
  if (input.entry === "cts" && input.payment.paidDate > input.date) throw invalid("The down payment must be recorded on or before the Contract to Sell date.");
  if (input.payment.documentNo?.trim() && (await paperNumberTaken(input.payment.documentNo))) throw conflict("duplicate_number", "This OR or reference number is already used by another payment. A duplicate is not accepted.");
  // The unique Series Number index is the final guard; a simultaneous entry retries with the next monthly sequence.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const sale = await prepareSale(actor, input);
    const same = Boolean(input.referrerMemberId) && input.referrerMemberId === input.sellerMemberId;
    const { reference, issue } = await settleReferralReference({ same, date: input.referralDate, field: "referralDate" });
    if (reference) sale.referralReference = reference;
    const documentNo = input.payment.documentNo?.trim() || (input.payment.method === "Cash" ? await nextFreeCashDocumentNo(input.payment.paidDate, input.entry === "reservation" ? "reservation" : "down_payment") : null);
    if (!documentNo) throw invalid("Enter the OR or bank reference number.");
    const receipt = receiptFor(actor, input, documentNo);
    sale.receipts = [receipt];
    try {
      await insertSale(actor, sale, [
        auditOf(sale, BUSINESS_AUDIT_ACTIONS.IGP_SERIES_ISSUED, {
          newValue: `${sale.seriesNumber} (rates: ${commissionRateSummary(sale.commissionRates)})`, relatedRecordIds: [receipt.id],
          ratesFrozen: sale.commissionRates, ...(issue ? { reason: `referral:${issue.number}` } : {}),
        }),
        { action: BUSINESS_AUDIT_ACTIONS.PAYMENT_SUBMITTED, entityType: "igp-receipt", entityId: receipt.id, details: { module: "finance", newValue: "submitted", relatedRecordIds: [sale.id] } },
      ], paperNumberClaim(documentNo, input.payment.paidDate, attempt), issue);
      return sale;
    } catch (error) {
      if (issue && referralConflict(error)) continue;
      const index = uniqueViolation(error);
      // A number already held by a VIP payment or another receipt is a duplicate, never a retry.
      if (paperNumberConflict(error)) {
        if (input.payment.documentNo?.trim()) throw conflict("duplicate_number", "This OR or reference number is already used by another payment. A duplicate is not accepted.");
        continue;
      }
      if (paperNumberSequenceConflict(error)) continue;
      // A simultaneous entry can take either the sale's seriesNumber row or its reservation row.
      if (index && /number|sequence/i.test(index)) continue;
      throw error;
    }
  }
  throw conflict("series_busy", "Could not assign the Series Number. Try again.");
}

async function reissueSale(actor: Actor, sale: IgpSaleRecord, input: ReissueIgpSale): Promise<IgpSaleRecord> {
  requireManage(actor);
  const reason = text(input.reason);
  if (!reason) throw invalid("Enter the reissue reason.");
  if (input.date < sale.date) throw invalid("The new issue date cannot be before the old issue date.");
  if (input.unitId === sale.unitId && input.projectId === sale.projectId && igpPriceBand(input.priceCentavos) === igpPriceBand(sale.priceCentavos) && input.scheme === sale.scheme && input.termMonths === sale.termMonths && input.clauses === sale.clauses) {
    throw invalid("Use a correction for a price change within the same band.");
  }
  const entry = sale.entry === "cts" && input.scheme === "C" ? "reservation" : sale.entry;
  const next = await prepareSale(actor, { ...sale, ...input, entry }, sale);
  next.receipts = sale.receipts.map((receipt) => ({ ...receipt, history: [...receipt.history, { at: nowIso(), actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.IGP_PAYMENT_MOVED, note: `${sale.seriesNumber} → ${next.seriesNumber}` }] }));
  const { state } = await loadIgpCommissionRecord(sale);
  if (state.commissions.some((item) => item.payout && !item.payout.confirmedAt && item.status !== "cancelled")) {
    throw conflict("payout_unresolved", "A commission payout of this sale was recorded but not confirmed. Finance must settle that payout before the number is reissued.");
  }
  // What was already paid stays; the new number takes it out of its own commission when it is approved.
  const fx = commissionEffects();
  cancelReplacedCommissionsFx(fx, actor, state, next.seriesNumber);
  const changedValue = await salesValueChange(actor, sale, reason);
  sale.status = "replaced";
  sale.replacedById = next.id;
  sale.adjustments = changedValue();
  sale.receipts = [];
  // The replacement, the old number's closing and both audit entries commit together.
  const details = expectedDetailsFilter(sale);
  await transact(actor, {
    variableDefinitions: ["$new: IgpSale_Data!, $reservation: IssuedNumberReservation_Data!, $oldId: UUID!, $oldExpected: String!, $oldStatus: String!, $oldDetails: Any!, $oldPrice: Int64!", details.definition, ...fx.definitions].filter(Boolean).join(", "),
    fields: `created: igpSale_insert(data: $new)\nreservation: issuedNumberReservation_insert(data: $reservation)\nreplaced: igpSale_updateMany(where: { id: { eq: $oldId }, status: { eq: $oldExpected }, priceCentavos: { eq: $oldPrice }, details: ${details.filter} }, data: { status: $oldStatus, details: $oldDetails })\n${fx.fields.join("\n")}\n${igpGuard("$oldId", "replaced")}`,
    variables: { new: saleData(next), reservation: igpReservation(next.seriesNumber, next.date, next.sequence), oldId: sale.id, oldExpected: readStatus.get(sale)!, ...details.variables, oldStatus: sale.status, oldDetails: saleDetails(sale), oldPrice: readPrice.get(sale), ...fx.variables },
    markers: { ...IGP_COMMISSION_MARKERS, ...IGP_MARKERS },
    audit: [
      auditOf(next, BUSINESS_AUDIT_ACTIONS.IGP_SERIES_ISSUED, {
        previousValue: sale.seriesNumber, newValue: `${next.seriesNumber} (rates: ${commissionRateSummary(next.commissionRates)})`,
        reason, relatedRecordIds: [sale.id], ratesFrozen: next.commissionRates,
      }),
      auditOf(sale, BUSINESS_AUDIT_ACTIONS.IGP_SERIES_REPLACED, { previousValue: sale.seriesNumber, newValue: next.seriesNumber, reason, relatedRecordIds: [next.id] }),
      ...fx.audits,
    ],
  });
  return next;
}

async function correctSale(actor: Actor, sale: IgpSaleRecord, input: CorrectIgpSale): Promise<IgpSaleRecord> {
  const reason = text(input.reason);
  if (!reason) throw invalid("Enter the correction reason.");
  const payments = asPayments(sale, sale.receipts);
  if (payments.some((item) => item.status === "verified")) requireManage(actor);
  const { state } = await loadIgpCommissionRecord(sale);
  if (sale.stage1Date || state.commissions.some((item) => item.saleId === sale.id)) throw invalid("A sale cannot be corrected after its commission is ready to pay.");
  if (igpPriceBand(input.priceCentavos) !== igpPriceBand(sale.priceCentavos)) throw invalid("A different price band requires reissue.");
  if (input.priceCentavos < totalVerifiedCentavos(payments)) throw invalid("The corrected price is below approved collections.");
  const nextReferrerId = input.referrerMemberId;
  if (nextReferrerId !== sale.referrerMemberId && [...igpCommissionCredit(state.commissions, state.clawbacks).keys()].some((party) => party.startsWith("DRI:"))) {
    throw conflict("referrer_paid", "The earlier referrer was already paid on the old number, so the referrer cannot change here.");
  }
  if (nextReferrerId === sale.sellerMemberId) requireSelfReferral(actor);
  let nextReferrer: OrgMember | null = null;
  if (nextReferrerId) {
    nextReferrer = (await loadScopeMembers()).find((member) => member.id === nextReferrerId) ?? null;
    if (!nextReferrer) throw invalid("Choose a valid referrer.");
    assertPartyStanding(nextReferrer, sale.date, "Referrer", await loadAfhomesAccreditations());
    const jad = jadAccreditationOn(await loadAccreditations(), nextReferrer.id, sale.date);
    if (!jad) throw invalid("Referrer needs a JA&D accreditation number effective on the sale date.");
    if (nextReferrer.id !== sale.referrerMemberId) {
      sale.expiryReminders = sale.expiryReminders.filter(({ party }) => party !== "Referrer");
      if (jad.validUntil < sale.date) sale.expiryReminders.push({ party: "Referrer", validUntil: jad.validUntil });
    }
  }
  const same = Boolean(nextReferrerId) && nextReferrerId === sale.sellerMemberId;
  // A referrer change away from the seller drops the old reference; a typed legacy one is never carried to a new person.
  const current = nextReferrerId === sale.referrerMemberId ? sale.referralReference : null;
  const { reference, issue } = await settleReferralReference({ same, current, date: input.referralDate, field: "referralDate" });
  if (same && !reference) throw invalid("Enter the date on the referral form.", { referralDate: "Enter the date on the referral form." });
  // A changed referrer brings their own DRI rate, resolved for the original issuance date (doc 08 §9.3).
  const previousRates = sale.commissionRates;
  const previous = `${sale.priceCentavos} / ${sale.referrerMemberId ?? "None"} / ${sale.referralReference ?? "no referral"} / rates: ${commissionRateSummary(previousRates)}`;
  // A changed referrer brings their own DRI rate, resolved for the original issuance date (doc 08 §9.3).
  // Legacy sales with no frozen rates resolve both roles on their first correction.
  if (nextReferrerId !== sale.referrerMemberId || previousRates.length === 0) {
    const [designations, overrides, periods] = await Promise.all([loadMemberDesignations(), loadCommissionRateSettings(), loadCommissionRatePeriods()]);
    const existingDsc = previousRates.find((rate) => rate.role === "DSC");
    let dsc: FrozenCommissionRate;
    if (existingDsc) {
      dsc = { ...existingDsc };
    } else {
      const sellerDesignation = designations.get(sale.sellerMemberId);
      if (!sellerDesignation) throw conflict("rate_missing", "The closing seller's position is missing. Record the position before correcting the sale.");
      const overrideRateBp = overrides.find((item) => item.memberId === sale.sellerMemberId && item.product === "IGP" && item.role === "DSC")?.rateBp ?? null;
      const resolved = resolveCommissionRate({
        product: "IGP", designation: sellerDesignation, role: "DSC", issueDate: sale.date, overrideRateBp, periods,
      });
      if ("blocker" in resolved) throw conflict("rate_missing", resolved.blocker);
      dsc = frozenRate(sale.sellerMemberId, "DSC", sale.date, resolved);
    }
    let dri: FrozenCommissionRate | undefined;
    if (nextReferrer) {
      const existingDri = previousRates.find((rate) => rate.role === "DRI" && rate.memberId === nextReferrer!.id);
      if (nextReferrerId === sale.referrerMemberId && existingDri) {
        dri = { ...existingDri };
      } else {
        const overrideRateBp = overrides.find((item) => item.memberId === nextReferrer!.id && item.product === "IGP" && item.role === "DRI")?.rateBp ?? null;
        const resolved = resolveCommissionRate({
          product: "IGP", designation: nextReferrer.designation, role: "DRI", issueDate: sale.date, overrideRateBp, periods,
        });
        if ("blocker" in resolved) throw conflict("rate_missing", resolved.blocker);
        dri = frozenRate(nextReferrer.id, "DRI", sale.date, resolved);
      }
    }
    sale.commissionRates = dri ? [dsc, dri] : [dsc];
  }
  const changedValue = await salesValueChange(actor, sale, reason);
  sale.priceCentavos = input.priceCentavos;
  sale.adjustments = changedValue();
  sale.referrerMemberId = nextReferrerId;
  if (reference) sale.referralReference = reference;
  else delete sale.referralReference;
  if (!nextReferrerId) sale.expiryReminders = sale.expiryReminders.filter(({ party }) => party !== "Referrer");
  // A lower price can make the approved receipts reach 40% or 100%. A sale still waiting for approval is worked out when it is approved.
  const fx = sale.status === "pending" ? undefined : await releaseReachedStages(actor, sale, updateStages(sale), { floor: today() });
  await saveDetails(actor, sale, sale.status, [auditOf(sale, BUSINESS_AUDIT_ACTIONS.IGP_SALE_CORRECTED, {
    previousValue: previous,
    newValue: `${sale.priceCentavos} / ${sale.referrerMemberId ?? "None"} / ${sale.referralReference ?? "no referral"} / rates: ${commissionRateSummary(sale.commissionRates)}`,
    reason, ratesFrozen: sale.commissionRates,
  })],
    issue ? { definitions: REFERRAL_CLAIM.definitions, fields: REFERRAL_CLAIM.fields, variables: { referral: issue.claim } } : undefined, fx);
  return sale;
}

export async function actIgp(actor: Actor, action: IgpAction): Promise<IgpSale | null> {
  const sale = await runIgpAction(actor, action);
  return sale && !seesAllCommissions(actor) ? { ...sale, commissionReviewReason: null } : sale;
}

async function runIgpAction(actor: Actor, action: IgpAction): Promise<IgpSale | null> {
  // Receipt operations follow the same permission gates as VIP receipts.
  if (action.type === "verifyReceipt" || action.type === "rejectReceipt") {
    requireOperation(actor, "finance.verify");
  } else if (action.type === "submitReceipt") {
    requireOperation(actor, "payments.submit");
  } else {
    requireOperation(actor, "igp.enter");
    // Recording a sale is Create; corrections and status/service changes are Edit.
    requireModuleAction(actor, "sales", action.type === "record" ? "create" : "edit");
  }
  if (action.type === "threshold") {
    requireManage(actor);
    const reason = text(action.reason);
    if (!reason) throw invalid("Enter the reason.");
    if (!Number.isInteger(action.basisPoints) || action.basisPoints <= 0 || action.basisPoints > 10_000) throw invalid("Enter a percentage greater than zero and at most 100.");
    const settings = await loadSettings();
    const row = await dbRead<{ igpSettingss: Array<{ id: string }> }>(`query { igpSettingss(where: { key: { eq: "igp" } }, limit: 1) { id } }`);
    const id = row.igpSettingss[0]?.id;
    if (!id) {
      await transact(actor, {
        variableDefinitions: "$d: IgpSettings_Data!",
        fields: "settings: igpSettings_insert(data: $d)",
        variables: { d: { id: newId(), key: "igp", thresholdBp: action.basisPoints, grantTierRules: settings.grantTierRules } },
        audit: [{ action: BUSINESS_AUDIT_ACTIONS.IGP_THRESHOLD_CHANGED, entityType: "igp-settings", entityId: "igp-threshold", details: { module: "sales", previousValue: String(settings.thresholdBp), newValue: String(action.basisPoints), reason } }],
      });
      return null;
    }
    await transact(actor, {
      variableDefinitions: "$id: UUID!, $d: IgpSettings_Data!",
      fields: "settings: igpSettings_update(id: $id, data: $d)",
      variables: { id, d: { thresholdBp: action.basisPoints } },
      audit: [{ action: BUSINESS_AUDIT_ACTIONS.IGP_THRESHOLD_CHANGED, entityType: "igp-settings", entityId: "igp-threshold", details: { module: "sales", previousValue: String(settings.thresholdBp), newValue: String(action.basisPoints), reason } }],
    });
    return null;
  }
  if (action.type === "grantTierRules") {
    requireManage(actor);
    const reason = text(action.reason);
    if (!reason) throw invalid("Enter the reason.");
    const problem = grantTierRulesProblem(action.rules);
    if (problem) throw invalid(problem);
    const settings = await loadSettings();
    const row = await dbRead<{ igpSettingss: Array<{ id: string }> }>(`query { igpSettingss(where: { key: { eq: "igp" } }, limit: 1) { id } }`);
    const id = row.igpSettingss[0]?.id;
    const describe = (rules: readonly IgpGrantTierRule[]) => rules.map(({ tier, minPriceCentavos }) => `${tier}:${minPriceCentavos}`).join(", ");
    const nextRules = action.rules.map(({ tier, minPriceCentavos }) => ({ tier, minPriceCentavos }));
    if (!id) {
      await transact(actor, {
        variableDefinitions: "$d: IgpSettings_Data!",
        fields: "settings: igpSettings_insert(data: $d)",
        variables: { d: { id: newId(), key: "igp", thresholdBp: settings.thresholdBp, grantTierRules: nextRules } },
        audit: [{ action: BUSINESS_AUDIT_ACTIONS.IGP_GRANT_TIER_RULES_CHANGED, entityType: "igp-settings", entityId: "igp-grant-tier-rules", details: { module: "sales", previousValue: describe(settings.grantTierRules), newValue: describe(action.rules), reason } }],
      });
      return null;
    }
    await transact(actor, {
      variableDefinitions: "$id: UUID!, $d: IgpSettings_Data!",
      fields: "settings: igpSettings_update(id: $id, data: $d)",
      variables: { id, d: { grantTierRules: nextRules } },
      audit: [{ action: BUSINESS_AUDIT_ACTIONS.IGP_GRANT_TIER_RULES_CHANGED, entityType: "igp-settings", entityId: "igp-grant-tier-rules", details: { module: "sales", previousValue: describe(settings.grantTierRules), newValue: describe(action.rules), reason } }],
    });
    return null;
  }
  if (action.type === "accredit") {
    requireManage(actor);
    const members = await loadSellerOptions();
    if (!members.some((member) => member.value === action.memberId)) throw invalid("Choose a seller.");
    const approvedDate = businessDate(action.approvedDate, "JA&D approval date");
    const number = text(action.number).toUpperCase();
    const problem = jadNumberProblem(number, approvedDate);
    if (problem) throw invalid(problem);
    const records = await loadAccreditations();
    if (records.some((record) => record.number === number)) throw conflict("jad_number_used", "This JA&D number is already on another accreditation. Check the number on the JA&D paper.");
    const previous = jadAccreditationOn(records, action.memberId, today());
    if (previous && previous.approvedDate >= approvedDate) throw invalid("The renewal date must be after the previous approval date.");
    await transact(actor, {
      variableDefinitions: "$d: IgpAccreditation_Data!",
      fields: "record: igpAccreditation_insert(data: $d)",
      variables: { d: { id: newId(), memberId: action.memberId, number, approvedDate, validUntil: addYearsToDate(approvedDate, 1), replaces: previous?.number ?? undefined } },
      audit: [{ action: BUSINESS_AUDIT_ACTIONS.JAD_ACCREDITATION_RECORDED, entityType: "member", entityId: action.memberId, details: { module: "accreditation", previousValue: previous?.number ?? null, newValue: number, displayReference: number } }],
    });
    return null;
  }
  if (action.type === "record") return recordSale(actor, action.input);

  const sales = await readIgpSales();
  const sale = findSale(actor, sales, "saleId" in action ? action.saleId : action.id);
  // A receipt still waiting when the sale was cancelled can be rejected, so every receipt gets its decision (doc 14 §7.1).
  const rejectable = sale.status === "cancelled" && action.type === "rejectReceipt";
  if (!rejectable && (sale.status === "cancelled" || sale.status === "replaced" || sale.status === "pending_review")) throw conflict("sale_closed", "This Series Number is closed.");

  if (action.type === "reissue") return reissueSale(actor, sale, action.input);
  if (action.type === "correct") return correctSale(actor, sale, action.input);

  // IGP receipts (doc 14 §7): a Clerk submits, Finance approves or rejects; nothing activates automatically.
  if (action.type === "submitReceipt") return submitReceipt(actor, sale, action);
  if (action.type === "verifyReceipt") return verifyReceipt(actor, sale, action.receiptId);
  if (action.type === "rejectReceipt") return rejectReceipt(actor, sale, action.receiptId, action.reason);

  if (action.type === "approve") {
    requireManage(actor);
    if (sale.status !== "pending") throw conflict("not_pending", "Only a pending property sale (IGP) can be approved.");
    // Payments moved from a replaced number may already make this a Closed Deal; that value counts from the approval, never in a past month.
    const changedValue = sale.replacesId ? await salesValueChange(actor, sale, "Approved as the replacement of an earlier number") : null;
    sale.status = "approved";
    if (changedValue) sale.adjustments = changedValue();
    // Payments moved from the old number can already reach 40% or 100% here; a new sale has no approved receipt yet.
    const fx = sale.replacesId ? await releaseReachedStages(actor, sale, updateStages(sale), { floor: today() }) : commissionEffects();
    const note = sale.createdBy === actor.userId ? "Self-approved." : null;
    const details = expectedDetailsFilter(sale);
    await transact(actor, {
      variableDefinitions: ["$id: UUID!, $by: UUID!, $status: String!, $d: Any!, $expectedPrice: Int64!", details.definition, ...fx.definitions].filter(Boolean).join(", "),
      fields: `sale: igpSale_updateMany(where: { id: { eq: $id }, status: { eq: "pending" }, priceCentavos: { eq: $expectedPrice }, details: ${details.filter} }, data: { status: $status, approvedById: $by, details: $d })\n${fx.fields.join("\n")}\n${igpGuard("$id", "sale")}`,
      variables: { id: sale.id, by: actor.userId, status: sale.status, d: saleDetails(sale), expectedPrice: readPrice.get(sale), ...details.variables, ...fx.variables },
      markers: { ...IGP_COMMISSION_MARKERS, ...IGP_MARKERS },
      audit: [auditOf(sale, BUSINESS_AUDIT_ACTIONS.IGP_SALE_APPROVED, { previousValue: "pending", newValue: "approved", ...(note ? { reason: note } : {}) }), ...fx.audits],
    });
    return (await loadIgpSale(sale.id))!;
  }
  if (action.type === "default") {
    requireManage(actor);
    const reason = text(action.reason);
    if (!reason) throw invalid("Enter the reason.");
    if (!isIgpDefaultReviewDue(sale, asPayments(sale, sale.receipts), today())) throw invalid("This sale is not due for a stopped-paying review.");
    const changedValue = await salesValueChange(actor, sale, reason);
    sale.status = "defaulted";
    sale.adjustments = changedValue();
    sale.valueSettled = true;
    const fx = commissionEffects();
    igpTriggerFx(fx, actor, await loadIgpCommissionRecord(sale), sale, "default");
    await saveDetails(actor, sale, sale.status, [auditOf(sale, BUSINESS_AUDIT_ACTIONS.IGP_SALE_DEFAULTED, { previousValue: "approved", newValue: "defaulted", reason })], undefined, fx);
    return (await loadIgpSale(sale.id))!;
  }
  if (action.type === "cancel") {
    requireManage(actor);
    const reason = text(action.reason);
    if (!reason) throw invalid("Enter the reason.");
    if (!Number.isSafeInteger(action.refundCentavos) || action.refundCentavos < 0) throw invalid("Enter a valid refund amount.");
    const refundDate = action.refundDate ? businessDate(action.refundDate, "refund date") : null;
    if (action.refundCentavos > 0 && !refundDate) throw invalid("Enter the refund date.");
    const collected = totalVerifiedCentavos(asPayments(sale, sale.receipts));
    if (action.refundCentavos > collected) {
      throw invalid(collected > 0
        ? `The refund cannot be more than the ${formatPeso(collected)} approved on this sale. Check the amount and enter it again.`
        : "No payment is approved on this sale yet, so no refund can be recorded. Enter 0, or have the sale and its receipt approved first.");
    }
    const closed = refundDate ? await listAll<{ month: string }>("closedMonths", "month") : [];
    const previous = sale.status;
    const changedValue = await salesValueChange(actor, sale, reason);
    sale.status = "cancelled";
    sale.adjustments = changedValue();
    sale.valueSettled = true;
    sale.cancelledDate = today();
    sale.refund = { amountCentavos: action.refundCentavos, date: refundDate, reason, countedDate: refundDate ? firstOpenDate(closed, refundDate) : null };
    const fx = commissionEffects();
    igpTriggerFx(fx, actor, await loadIgpCommissionRecord(sale), sale, "cancellation");
    await saveDetails(actor, sale, sale.status, [auditOf(sale, BUSINESS_AUDIT_ACTIONS.IGP_SALE_CANCELLED, { previousValue: previous, newValue: "cancelled", reason })], undefined, fx);
    return (await loadIgpSale(sale.id))!;
  }

  if (action.type === "createCommissions") {
    requireManage(actor);
    requireOperation(actor, "commission.approve");
    const reason = text(action.reason);
    if (!reason) throw invalid("Enter the reason.");
    if (!igpCommissionsOn()) throw conflict("igp_commission_off", "Property seller commissions are not switched on yet.");
    if (sale.status !== "approved") throw conflict("sale_not_approved", "Commissions can be created only for an approved property sale (IGP).");
    const addRates = !sale.commissionRates.length;
    if (addRates) sale.commissionRates = await resolveIssuedRates(sale);
    const fx = commissionEffects();
    sale.commissionReviewReason = releaseIgpCommissionsFx(fx, actor, await loadIgpCommissionRecord(sale), sale, { stages: BOTH_STAGES, floor: today(), checked: true });
    const created = fx.audits.length;
    if (!created) throw conflict("nothing_due", sale.commissionReviewReason ?? "There is no commission to create for this sale.");
    // Saved each time, so a second click that started from the same sale is refused.
    sale.commissionsCreatedAt = nowIso();
    await saveDetails(actor, sale, sale.status, [auditOf(sale, BUSINESS_AUDIT_ACTIONS.IGP_COMMISSIONS_CREATED, { newValue: String(created), reason, ...(addRates ? { ratesFrozen: sale.commissionRates } : {}) })], undefined, fx);
    return (await loadIgpSale(sale.id))!;
  }

  // The remaining action is a document signing.
  const document = sale.documents.find((item) => item.key === action.key);
  if (!document) throw invalid("This document does not apply to the sale.");
  const signedDate = businessDate(action.signedDate, "signature date");
  const signers = text(action.signers);
  if (!signers) throw invalid("Enter the signers.");
  const payments = asPayments(sale, sale.receipts);
  if (document.key === "deed" || document.key === "formal_grant" || document.key === "lease" || document.key === "spa") {
    if (!sale.fullPaymentDate) throw invalid("Record full approved payment before completing this document.");
  }
  if (document.key === "cts" || document.key === "goodwill_grant") {
    if (sale.entry !== "cts" && !payments.some((payment) => payment.status === "verified" && payment.purpose !== "reservation")) throw invalid("Record an approved installment before completing this document.");
  }
  const previous = document.signedDate;
  Object.assign(document, { status: "signed", signedDate, signers });
  let membershipExtra: { definitions: string; fields: string; variables: Record<string, unknown> } | undefined;
  const audits = [auditOf(sale, BUSINESS_AUDIT_ACTIONS.IGP_DOCUMENT_RECORDED, { previousValue: previous, newValue: signedDate, reason: action.key })];
  if (document.key === "formal_grant" && sale.grantTier === undefined) {
    const settings = await loadSettings();
    sale.grantTier = igpGrantTier(sale.priceCentavos, settings.grantTierRules);
    const membershipId = newId();
    membershipExtra = {
      definitions: "$m: IgpBuyerMembership_Data!",
      fields: "membership: igpBuyerMembership_insert(data: $m)",
      variables: { m: { id: membershipId, saleId: sale.id, seriesNumber: sale.seriesNumber, customerId: sale.customerId, tier: sale.grantTier ?? undefined, grantSignedDate: signedDate, status: "recorded", stayPoints: "none" } },
    };
    audits.push(auditOf(sale, BUSINESS_AUDIT_ACTIONS.IGP_GRANT_TIER_FROZEN, { newValue: sale.grantTier ?? "none", relatedRecordIds: [membershipId] }));
  }
  await saveDetails(actor, sale, sale.status, audits, membershipExtra);
  return (await loadIgpSale(sale.id))!;
}


