import "server-only";
import type { ContractView } from "@/data/contracts/contract-repository";
import type { PaymentView } from "@/data/contracts/payment-repository";
import type { SaleView } from "@/data/contracts/sale-repository";
import { grantCitizenship } from "@/modules/contracts/print-data";
import { agreementWaitingSince, changeWaitsForApproval, finalizationHolds, termsWaitForFinance } from "@/modules/contracts/rules";
import { daysPastDue, findSuggestedMatch, isFullySettled, paymentCountedDate, totalVerifiedCentavos } from "@/modules/finance/rules";
import { mySales, referredSales, teamSales } from "@/modules/sales/rules";
import type { Payment, PaymentAdjustment } from "@/modules/finance/types";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { ApiError } from "@/server/api/errors";
import { canSeeContractRecord, getCustomerScopeOwners, getVisibleCustomerIds, getVisibleMemberIds } from "@/modules/identity/record-scope";
import type { Customer } from "@/modules/customers/types";
import { restrictCustomer } from "@/modules/customers/rules";
import type { OrgMember } from "@/modules/organization/types";
import { tierDisplayName } from "@/modules/vip/tier-options";
import type { Actor } from "@/server/auth/actor";
import { loadScopeMembers, requireAnyModule, requireModuleAction } from "@/server/auth/authorize";
import { isSuperAdmin } from "@/server/auth/guards";
import { listAll, dbRead } from "@/server/db";
import { CONTRACT_FIELDS, PAYMENT_FIELDS, SALE_FIELDS, loadCommissionRatePeriods, loadCommissionRateSettings, loadCustomer, loadMemberDesignations, loadMembersFull, loadMembershipForContract, loadPaymentAdjustments, loadPaymentsOfContract, paymentEvidenceOf, signedAgreementFilesOf, toContract, toPayment, toSale, type ContractRow, type PaymentRow, type SaleRow } from "@/server/repositories/records";
import type { CommissionRatePeriod, CommissionRateSetting } from "@/modules/commissions/types";
import type { Designation } from "@/modules/organization/types";
import { loadPaymentSchemes, loadProducts, loadTierLevels } from "@/server/repositories/catalog";
import type { VipProduct } from "@/modules/vip/types";
import { notFound } from "@/server/services/common";
import { listPage, type ListConfig, type ListQuery } from "@/server/services/list-page";
import { clientCustomer } from "@/server/services/customers";
import { missingCommissionRatesFor } from "@/modules/commissions/readiness";
import { manilaToday } from "@/shared/lib/dates";
import { int64ToCentavos } from "@/server/money";

// ---------------------------------------------------------------- contracts
/** SQL Connect cannot select a field twice, so a view widens the sub-selection the base fields already have. */
const widen = (fields: string, wider: Record<string, string>) => Object.entries(wider).reduce((text, [name, inner]) => { if (!text.includes(`${name} { id }`)) throw new Error(`Missing ${name} in the field list.`); return text.replace(`${name} { id }`, `${name} { ${inner} }`); }, fields);

const CONTRACT_VIEW_FIELDS = widen(CONTRACT_FIELDS, { customer: "id displayName", sellerMember: "id displayName" });
type ContractViewJoin = ContractRow & { customer: { id: string; displayName: string } | null; sellerMember: { id: string; displayName: string } | null };

async function salesByContract(): Promise<Map<string, { id: string; status: string; recordedDate: string; valueCentavos: number; confirmedDate: string | null; approved: boolean; sellerMemberId: string | null; referrerMemberId: string | null }>> {
  const rows = await listAll<{ id: string; status: string; recordedDate: string; valueCentavos: string; confirmedDate: string | null; approvedAt: string | null; contract: { id: string } | null; sellerMember: { id: string } | null; referrerMember: { id: string } | null }>("sales", "id status recordedDate valueCentavos confirmedDate approvedAt contract { id } sellerMember { id } referrerMember { id }");
  return new Map(rows.filter((row) => row.contract).map((row) => [row.contract!.id, { id: row.id, status: row.status, recordedDate: row.recordedDate, valueCentavos: int64ToCentavos(row.valueCentavos), confirmedDate: row.confirmedDate, approved: Boolean(row.approvedAt), sellerMemberId: row.sellerMember?.id ?? null, referrerMemberId: row.referrerMember?.id ?? null }]));
}

type ContractRateContext = {
  overrides: readonly CommissionRateSetting[];
  periods: readonly CommissionRatePeriod[];
  designations: ReadonlyMap<string, Designation>;
  memberNames: Map<string, string>;
};

/** The VIP rates still missing before the contract's number can be issued (doc 08 §9; F6). */
const missingRatesOf = (
  contract: { vipNumber?: string | null; status: string },
  sale: { sellerMemberId: string | null; referrerMemberId: string | null } | undefined,
  sellerId: string | null,
  rateContext: ContractRateContext,
  asOfDate: string,
): ContractView["missingCommissionRates"] =>
  missingCommissionRatesFor({
    contract, sale, sellerId, overrides: rateContext.overrides, periods: rateContext.periods,
    designations: rateContext.designations, asOfDate, memberNames: rateContext.memberNames,
  }).map((item) => ({ role: item.role, memberName: item.memberName }));

const signedAgreementUrl = (contractId: string, fileId: string) => `/api/v1/contracts/${contractId}/signed-agreement/${fileId}`;

function contractViewOf(row: ContractViewJoin, sales: Awaited<ReturnType<typeof salesByContract>>, rateContext: ContractRateContext, asOfDate: string): ContractView {
  const stored = toContract(row);
  const contract = { ...stored, schedule: stored.schedule ?? [] };
  const sale = sales.get(row.id);
  return {
    ...contract,
    agreementWaitingSince: agreementWaitingSince(contract, sale?.status),
    customerName: row.customer?.displayName ?? "Unknown customer",
    sellerName: row.sellerMember?.displayName ?? null,
    sale: sale ? { id: sale.id, status: sale.status as never, confirmedDate: sale.confirmedDate } : null,
    holds: finalizationHolds(contract),
    missingCommissionRates: missingRatesOf(contract, sale, row.sellerMember?.id ?? null, rateContext, asOfDate),
    signedAgreementFiles: signedAgreementFilesOf(row.details).map((file) => ({
      fileId: file.fileId,
      fileName: file.fileName,
      size: file.size,
      contentType: file.contentType,
      uploadedAt: file.uploadedAt,
      uploadedByName: file.uploadedByName,
      version: file.version,
      reason: file.reason,
      url: signedAgreementUrl(row.id, file.fileId),
    })),
  } as ContractView;
}

const inReview = (view: ContractView) => view.status === "submitted" || view.status === "under_review";
const CONTRACT_LIST: ListConfig<ContractView> = {
  id: (view) => view.id,
  text: (view) => [view.customerName],
  filter: (view, query) =>
    (!query.customerId || view.customerId === query.customerId) && (query.seller !== "me" || (query.memberId != null && view.sellerMemberId === query.memberId)),
  status: (view, status) =>
    view.status === status ||
    (status === "open" && (view.status === "draft" || view.status === "returned")) ||
    (status === "needs-review" && inReview(view)) ||
    (status === "waiting-finance" && termsWaitForFinance(view)) ||
    (status === "awaiting-agreement" && view.agreementWaitingSince != null) ||
    (status === "cancellation-requested" && view.cancellation?.status === "requested"),
  sorts: { recent: (view) => Date.parse(view.createdAt) || 0, customer: (view) => view.customerName.toLowerCase(), status: (view) => view.status, agreement: (view) => view.agreementWaitingSince ?? "9999-12-31" },
  defaultSort: { key: "recent", dir: "desc" },
};

export type ContractRowFlags = NonNullable<ContractView["actionFlags"]>;

/** Sale facts the menu needs, so a row and its detail page gate "Approve Deal" and "Stopped Paying" the same way. */
export function saleActionFacts(sale: { status: string; approved: boolean; confirmedDate: string | null; recordedDate: string; valueCentavos: number; id: string } | null, payments: readonly Payment[], today = manilaToday()) {
  const lastVerified = payments.filter((payment) => payment.status === "verified" && payment.verifiedDate).map((payment) => payment.verifiedDate!).sort().at(-1);
  return {
    saleUnapproved: sale?.status === "pending" && !sale?.approved,
    saleDefaultEligible: Boolean(sale?.approved) && (sale?.status === "pending" || sale?.status === "confirmed") && !isFullySettled({ priceCentavos: sale!.valueCentavos }, payments) && daysPastDue(lastVerified ?? sale!.recordedDate, today) >= 90,
    hasVerifiedMoney: totalVerifiedCentavos(payments) > 0 || sale?.status === "confirmed",
  };
}

/** Visible contract views with the sale facts their menus need, read once. */
async function contractViewsAndSales(actor: Actor) {
  const [rows, sales, overrides, periods, designations, members] = await Promise.all([
    listAll<ContractViewJoin>("contracts", CONTRACT_VIEW_FIELDS), salesByContract(), loadCommissionRateSettings(),
    loadCommissionRatePeriods(), loadMemberDesignations(), loadMembersFull(),
  ]);
  const memberNames = new Map(members.map((member) => [member.id, member.displayName]));
  const rateContext = { overrides, periods, designations, memberNames };
  const asOfDate = manilaToday();
  return { views: rows.map((row) => contractViewOf(row, sales, rateContext, asOfDate)).filter((view) => canSeeContractRecord(actor.identity, view)), sales };
}

/** Every contract the person may see (server side only: the lists, summaries and collections all start here). */
export async function visibleContractViews(actor: Actor): Promise<ContractView[]> {
  return (await contractViewsAndSales(actor)).views;
}

/** To-do filters that depend on who asks, counted the same way as the dashboard does; null for every other status filter. */
async function ownWorklist(actor: Actor, views: readonly ContractView[], status: string | undefined): Promise<ContractView[] | null> {
  if (status === "changes-to-approve") return views.filter((view) => changeWaitsForApproval(view, isSuperAdmin(actor)));
  if (status !== "returned-receipts") return null;
  const rows = await listAll<{ contract: { id: string } | null }>("payments", "contract { id }", {
    where: '{ status: { eq: "returned" }, submittedBy: { id: { eq: $me } } }', variableDefinitions: "$me: UUID!", variables: { me: actor.userId },
  });
  const ids = new Set(rows.map((row) => row.contract?.id));
  return views.filter((view) => ids.has(view.id));
}

export async function listContractViews(actor: Actor, query: ListQuery) {
  requireAnyModule(actor, ["sales", "vip-products", "finance"]);
  const { views, sales } = await contractViewsAndSales(actor);
  const worklist = await ownWorklist(actor, views, query.status);
  const result = listPage(worklist ?? views, { ...query, ...(worklist ? { status: undefined } : {}), memberId: actor.identity.memberId, userId: actor.userId }, CONTRACT_LIST);
  if (query.page === undefined) return result;
  // The row menu needs verified money and the membership state of this page's contracts only.
  const flags = await Promise.all(result.items.map(async (view): Promise<[string, ContractRowFlags]> => {
    const [payments, membership] = await Promise.all([loadPaymentsOfContract(view.id, view.sale?.id ?? null), loadMembershipForContract(view.id)]);
    return [view.id, { ...saleActionFacts(sales.get(view.id) ?? null, payments), membershipActive: membership?.status === "active", hasCard: membership?.cardId != null }];
  }));
  return { ...result, rowFlags: Object.fromEntries(flags) as Record<string, ContractRowFlags> };
}

export async function getContractView(actor: Actor, id: string): Promise<ContractView> {
  requireAnyModule(actor, ["sales", "vip-products", "finance"]);
  const [result, sales, overrides, periods, designations, members] = await Promise.all([
    dbRead<{ contract: ContractViewJoin | null }>(`query($id: UUID!) { contract(id: $id) { ${CONTRACT_VIEW_FIELDS} } }`, { id }),
    salesByContract(),
    loadCommissionRateSettings(),
    loadCommissionRatePeriods(),
    loadMemberDesignations(),
    loadMembersFull(),
  ]);
  const memberNames = new Map(members.map((member) => [member.id, member.displayName]));
  const view = result.contract ? contractViewOf(result.contract, sales, { overrides, periods, designations, memberNames }, manilaToday()) : null;
  if (!view || !canSeeContractRecord(actor.identity, view)) throw notFound("Contract");
  // The detail header uses the same facts as its list row, so both show one action set.
  const [payments, membership] = await Promise.all([loadPaymentsOfContract(view.id, view.sale?.id ?? null), loadMembershipForContract(view.id)]);
  const requester = [view.cancellation?.requestedBy].find((by) => by && /^[0-9a-f-]{32,36}$/i.test(by));
  return {
    ...view,
    ...(view.cancellation ? { cancellationRequesterName: !requester ? null : (await dbRead<{ userAccounts: Array<{ displayName: string }> }>("query($ids: [UUID!]!) { userAccounts(where: { id: { in: $ids } }) { displayName } }", { ids: [requester] })).userAccounts[0]?.displayName ?? null } : {}),
    ...(await grantNote(actor, view.customerId)),
    actionFlags: { ...saleActionFacts(sales.get(view.id) ?? null, payments), membershipActive: membership?.status === "active", hasCard: membership?.cardId != null },
  };
}

// ---------------------------------------------------------------- payments
const PAYMENT_VIEW_FIELDS = widen(PAYMENT_FIELDS, { customer: "id displayName", submittedBy: "id displayName", verifiedBy: "id displayName", contract: "id productCode status details sellerMember { id }" });
type PaymentViewJoin = PaymentRow & { customer: { id: string; displayName: string } | null; submittedBy: { id: string; displayName: string } | null; verifiedBy: { id: string; displayName: string } | null; contract: { id: string; productCode: string; status: string; details: Record<string, unknown> | null; sellerMember: { id: string } | null } | null };

/** Where a receipt's evidence is served. The file stays private: this address answers only to a signed-in person who may see the receipt. */
export const evidenceUrl = (paymentId: string, fileId: string) => `/api/v1/payments/${paymentId}/evidence/${fileId}`;

function paymentViewOf(row: PaymentViewJoin, sales: Awaited<ReturnType<typeof salesByContract>>, products: readonly VipProduct[], adjustments: Map<string, PaymentAdjustment[]>): PaymentView & { sellerMemberId: string | null; genealogy: ReadonlyArray<{ memberId: string }> } {
  const sale = row.contract ? sales.get(row.contract.id) : undefined;
  const payment = toPayment(row, sale?.id ?? null, adjustments.get(row.id) ?? []);
  const evidence = paymentEvidenceOf(row.details);
  const details = row.contract?.details ?? {};
  const label = `${tierDisplayName(row.contract?.productCode as never, products) ?? "VIP"} · ${(details.schemeLabel as string | undefined) ?? ""}`;
  return {
    ...payment,
    customerName: row.customer?.displayName ?? "Unknown customer",
    contractLabel: row.contract ? label : "Unknown contract",
    submitterName: row.submittedBy?.displayName ?? payment.submittedBy,
    // The Finance user who verified the receipt, by name; printed on the Reservation Agreement.
    verifierName: row.verifiedBy?.displayName ?? null,
    approvalBlocked: !row.contract || row.contract.status === "cancelled" || !sale?.approved,
    referenceConflict: false, // the database refuses a duplicate reference, so one can never exist here
    // The uploaded file's own name is the display name when the receipt did not capture one at entry.
    ...(evidence ? { evidenceFileDataUrl: evidenceUrl(row.id, evidence.fileId), evidenceContentType: evidence.contentType, evidenceFileName: payment.evidenceFileName ?? evidence.fileName, evidenceUploadedAt: evidence.uploadedAt } : {}),
    sellerMemberId: row.contract?.sellerMember?.id ?? null,
    genealogy: ((details.genealogy as Array<{ memberId: string }> | undefined) ?? []),
  };
}

const withoutScope = ({ genealogy, sellerMemberId, ...view }: ReturnType<typeof paymentViewOf>): PaymentView => {
  void genealogy;
  void sellerMemberId;
  return view;
};

type PaymentRowView = ReturnType<typeof paymentViewOf>;

/** Collections report rows: received (by counted date) in the period, or undone or refunded in it. */
function paymentInPeriod(view: Pick<PaymentRowView, "status" | "countedDate" | "paidDate" | "adjustments">, from: string, to: string): boolean {
  const counted = paymentCountedDate(view);
  return (counted !== null && counted >= from && counted <= to) || view.adjustments.some((item) => item.date >= from && item.date <= to);
}
/** The matched receipt's reference (empty text when it has none), or null when nothing matches, so "a match exists" survives a missing reference. */
const matchReferenceOf = (match: { referenceNo?: string | null } | undefined): string | null => (match ? match.referenceNo ?? "" : null);
const isWaiting = (view: Pick<PaymentRowView, "status">) => view.status === "submitted" || view.status === "under_review";

/** `waiting` is the Finance queue; `exceptions` are the queued receipts that are blocked, in conflict or look like a duplicate of another queued one. */
function paymentList(visible: PaymentRowView[]): ListConfig<PaymentRowView> {
  const queue = visible.filter(isWaiting);
  const exceptionIds = new Set(queue.filter((item) => item.approvalBlocked || item.referenceConflict || findSuggestedMatch(queue, item)).map((item) => item.id));
  return {
    id: (view) => view.id,
    text: (view) => [view.customerName, view.referenceNo, view.contractLabel],
    filter: (view, query) =>
      (!query.contractId || view.contractId === query.contractId) && (!query.customerId || view.customerId === query.customerId) &&
      (query.submittedBy !== "me" || (query.userId != null && view.submittedBy === query.userId)) &&
      (!query.from || !query.to || paymentInPeriod(view, query.from, query.to)),
    status: (view, status) => (status === "waiting" ? isWaiting(view) : status === "exceptions" ? exceptionIds.has(view.id) : view.status === status),
    // Newest entry first, by the time it was submitted (owner instruction, 2026-12-29).
    sorts: {
      recent: (view) => Date.parse(view.submittedAt) || 0,
      submitted: (view) => Date.parse(view.submittedAt) || 0,
      customer: (view) => view.customerName.toLowerCase(),
      status: (view) => view.status,
    },
    defaultSort: { key: "recent", dir: "desc" },
  };
}

/** Every payment the person may see, with the possible-match reference on the waiting ones (server side only). */
export async function visiblePaymentViews(actor: Actor): Promise<PaymentRowView[]> {
  const [rows, sales, products, adjustments] = await Promise.all([listAll<PaymentViewJoin>("payments", PAYMENT_VIEW_FIELDS), salesByContract(), loadProducts(), loadPaymentAdjustments()]);
  const seen = rows.map((row) => paymentViewOf(row, sales, products, adjustments)).filter((view) => canSeeContractRecord(actor.identity, view));
  const queue = seen.filter(isWaiting);
  return seen.map((view) => (isWaiting(view) ? { ...view, suggestedMatchReference: matchReferenceOf(findSuggestedMatch(queue, view)) } : view));
}

export { withoutScope as paymentWithoutScope };

export async function listPaymentViews(actor: Actor, query: ListQuery) {
  requireAnyModule(actor, ["finance", "sales"]);
  const visible = await visiblePaymentViews(actor);
  const page = listPage(visible, { ...query, memberId: actor.identity.memberId, userId: actor.userId }, paymentList(visible));
  return { ...page, items: page.items.map(withoutScope) };
}

export async function getPaymentView(actor: Actor, id: string): Promise<PaymentView> {
  requireAnyModule(actor, ["finance", "sales"]);
  const result = await dbRead<{ payment: PaymentViewJoin | null }>(`query($id: UUID!) { payment(id: $id) { ${PAYMENT_VIEW_FIELDS} } }`, { id });
  const [sales, products, adjustments] = await Promise.all([salesByContract(), loadProducts(), loadPaymentAdjustments([id])]);
  const view = result.payment ? paymentViewOf(result.payment, sales, products, adjustments) : null;
  if (!view || !canSeeContractRecord(actor.identity, view)) throw notFound("Payment");
  if (!isWaiting(view)) return withoutScope(view);
  // A waiting receipt also says which other waiting receipt on its contract it may duplicate.
  const siblings = await loadPaymentsOfContract(view.contractId, null);
  return withoutScope({ ...view, suggestedMatchReference: matchReferenceOf(findSuggestedMatch(siblings, view)) });
}

// ---------------------------------------------------------------- sales
const SALE_VIEW_FIELDS = widen(SALE_FIELDS, { customer: "id displayName", sellerMember: "id displayName", contract: "id createdAt details" });
type SaleViewJoin = SaleRow & { customer: { id: string; displayName: string } | null; sellerMember: { id: string; displayName: string } | null; contract: { id: string; createdAt?: string; details: Record<string, unknown> | null } | null };

type AdjustmentRow = { id: string; date: string; amountCentavos: string; kind: string; reason: string; actor: { id: string } | null; sale: { id: string } | null };
const ADJUSTMENT_FIELDS = "id date amountCentavos kind reason actor { id } sale { id }";

/** All adjustments in one query, grouped by sale, so a list of sales does not query once per sale. */
async function adjustmentsBySale(saleId?: string): Promise<Map<string, AdjustmentRow[]>> {
  const rows = saleId
    ? await listAll<AdjustmentRow>("saleAdjustments", ADJUSTMENT_FIELDS, { where: "{ sale: { id: { eq: $s } } }", orderBy: "[{ createdAt: ASC }, { id: ASC }]", variableDefinitions: "$s: UUID!", variables: { s: saleId } })
    : await listAll<AdjustmentRow>("saleAdjustments", ADJUSTMENT_FIELDS, { orderBy: "[{ createdAt: ASC }, { id: ASC }]" });
  const grouped = new Map<string, AdjustmentRow[]>();
  for (const row of rows) if (row.sale) grouped.set(row.sale.id, [...(grouped.get(row.sale.id) ?? []), row]);
  return grouped;
}

function saleViewOf(row: SaleViewJoin, adjustments: Map<string, AdjustmentRow[]>): SaleView {
  return {
    ...toSale(row, adjustments.get(row.id) ?? []),
    customerName: row.customer?.displayName ?? "Unknown customer",
    sellerName: row.sellerMember?.displayName ?? null,
    schemeLabel: ((row.contract?.details?.schemeLabel as string | undefined) ?? ""),
    // One sale per contract, so the contract's creation time orders the sales list.
    createdAt: row.contract?.createdAt,
  } as SaleView;
}

/** Sales follow the team recorded at the time of sale (doc 13 section 4.3); a referrer also sees the sale. Office roles see every sale of a contract they may see. */
function canSeeSale(actor: Actor, sale: SaleView): boolean {
  return canSeeContractRecord(actor.identity, { sellerMemberId: sale.sellerMemberId, genealogy: sale.team }) ||
    (actor.identity.memberId != null && sale.referrerMemberId === actor.identity.memberId &&
      (hasOperationPermission(actor.identity, "sales.viewOwn") || hasOperationPermission(actor.identity, "sales.viewTeam")));
}

/** The sales page scopes: mine, referred by me, my team (recording-time team), or all the person may see. */
export function salesInScope<T extends SaleView>(sales: readonly T[], scope: "all" | "mine" | "referred" | "team" | undefined, memberId: string | null | undefined): T[] {
  if (!scope || scope === "all") return [...sales];
  if (!memberId) return [];
  return scope === "mine" ? mySales(sales, memberId) : scope === "referred" ? referredSales(sales, memberId) : teamSales(sales, memberId);
}

const SALE_LIST: ListConfig<SaleView> = {
  id: (view) => view.id,
  text: (view) => [view.customerName],
  filter: (view, query) => {
    if (query.contractId && view.contractId !== query.contractId) return false;
    // Sales report rows: recorded in the period, or with money confirmed or reversed in it.
    if (query.from && query.to) {
      const net = view.adjustments.filter((item) => item.date >= query.from! && item.date <= query.to!).reduce((sum, item) => sum + item.amountCentavos, 0);
      if (net === 0 && !(view.recordedDate >= query.from && view.recordedDate <= query.to)) return false;
    }
    return salesInScope([view], query.scope, query.memberId).length > 0;
  },
  status: (view, status) => (status === "no-payment" ? Boolean(view.defaultEligible) : view.status === status),
  sorts: {
    recent: (view) => Date.parse((view as { createdAt?: string }).createdAt ?? view.recordedDate) || 0,
    customer: (view) => view.customerName.toLowerCase(),
    status: (view) => view.status,
  },
  defaultSort: { key: "recent", dir: "desc" },
};

/** Every sale the person may see (server side only). */
export async function visibleSaleViews(actor: Actor): Promise<SaleView[]> {
  const [rows, adjustments] = await Promise.all([listAll<SaleViewJoin>("sales", SALE_VIEW_FIELDS), adjustmentsBySale()]);
  const views: SaleView[] = [];
  for (const row of rows) {
    const view = saleViewOf(row, adjustments);
    if (canSeeSale(actor, view)) views.push(view);
  }
  return views;
}

export async function listSaleViews(actor: Actor, query: ListQuery) {
  requireAnyModule(actor, ["sales", "reports"]);
  const views = await visibleSaleViews(actor);
  return listPage(views, { ...query, memberId: actor.identity.memberId, userId: actor.userId }, SALE_LIST);
}

export async function getSaleView(actor: Actor, id: string): Promise<SaleView> {
  requireAnyModule(actor, ["sales", "reports"]);
  const result = await dbRead<{ sale: SaleViewJoin | null }>(`query($id: UUID!) { sale(id: $id) { ${SALE_VIEW_FIELDS} } }`, { id });
  if (!result.sale) throw notFound("Sale");
  const view = saleViewOf(result.sale, await adjustmentsBySale(result.sale.id));
  if (!canSeeSale(actor, view)) throw notFound("Sale");
  return view;
}

/** For the person who prints the Grant and may open this customer: only the sentence, never the citizenship itself. */
async function grantNote(actor: Actor, customerId: string): Promise<Pick<ContractView, "grantCitizenship">> {
  if (!hasOperationPermission(actor.identity, "vip-documents.print")) return {};
  const customer = await getCustomerView(actor, customerId).catch((error: unknown) => {
    if (error instanceof ApiError && (error.status === 403 || error.status === 404)) return null;
    throw error;
  });
  return customer && !customer.restricted ? { grantCitizenship: grantCitizenship(customer) } : {};
}

// ---------------------------------------------------------------- customers and members
export async function getCustomerView(actor: Actor, id: string): Promise<Customer> {
  requireModuleAction(actor, "customers", "view");
  const customer = await loadCustomer(id);
  const broad = hasOperationPermission(actor.identity, "customers.viewAll");
  if (!customer) throw notFound("Customer");
  if (broad) return clientCustomer(customer);
  const members = hasOperationPermission(actor.identity, "customers.viewDownline") ? await loadScopeMembers() : [];
  const owners = getCustomerScopeOwners(actor.identity, { members });
  if (!getVisibleCustomerIds(actor.identity, { customers: [customer] }, owners).has(id)) throw notFound("Customer");
  // Downline view never receives the full profile (doc 04 section 11).
  return customer.ownerMemberId === actor.identity.memberId ? clientCustomer(customer) : restrictCustomer(customer);
}

/** Members the person may see: everyone for office roles, the downline for IST, themselves for OST. */
export async function listMemberViews(actor: Actor): Promise<OrgMember[]> {
  requireModuleAction(actor, "sales-network-members", "view");
  const members = await loadMembersFull();
  const visible = getVisibleMemberIds(actor.identity, { members });
  return members.filter((member) => visible.has(member.id));
}

export const listProducts = () => loadProducts();
export const listPaymentSchemes = () => loadPaymentSchemes();
export const listTierLevels = () => loadTierLevels();
