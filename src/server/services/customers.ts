import "server-only";
import { ApiError } from "@/server/api/errors";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { selfApprovalNote } from "@/modules/audit/self-approval";
import { applyCustomerInput } from "@/modules/customers/apply-input";
import { customerAttributionErrors, pendingAttributionMemberIds } from "@/modules/customers/attribution";
import { currentManilaYear, nextCustomerId } from "@/modules/customers/customer-number";
import { MAX_EXPORT_ROWS } from "@/modules/customers/export";
import { approvalErrors, canReviewRegistration, isEditableRegistration } from "@/modules/customers/review";
import { sellerIsReferrer } from "@/modules/customers/referral-number";
import { composeCustomerName, customerRecordName, restrictCustomer, validateCustomerForSubmit } from "@/modules/customers/rules";
import { isEditableContractStatus, preferOpenContract } from "@/modules/contracts/rules";
import type { Contract } from "@/modules/contracts/types";
import type { Customer, CustomerDraftInput } from "@/modules/customers/types";
import { getGrantedModuleIds, hasOperationPermission } from "@/modules/identity/permissions";
import { canSeeContractRecord, getCustomerScopeOwners, getVisibleCustomerIds, getVisibleMemberIds } from "@/modules/identity/record-scope";
import { isSellableProduct } from "@/modules/vip/tier-options";
import type { Actor } from "@/server/auth/actor";
import { loadScopeMembers, loadScopeMembersByIds, requireModule, requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { uniqueViolation } from "@/server/db";
import {
  customerColumns,
  highestCustomerNumberForYear,
  loadContractsOfCustomer,
  loadContractsOfCustomers,
  loadCustomer,
  loadCustomerListPage,
  loadCustomerProfile,
  loadCustomers,
  loadCustomersByNumbers,
  loadCustomersWhere,
  loadMembershipForContract,
} from "@/server/repositories/records";
import { loadPaymentSchemes, loadProducts } from "@/server/repositories/catalog";
import { loadAccreditationsByMember } from "@/server/repositories/sales-network";
import { type IdentityHolder, attachCustomerIdentityImage, customerIdentityFileOf, deleteCustomerIdentityFile, downloadCustomerIdentityImage } from "@/server/storage";
import { manilaDateOf } from "@/shared/lib/dates";
import { normalizePhilippineMobile } from "@/shared/utils/input-sanitizers";
import { conflict, invalid, newId, notFound, nowIso, today, transact } from "@/server/services/common";
import { endFormerFamily } from "@/server/services/family-access";
import { listPage, type ListConfig, type ListQuery } from "@/server/services/list-page";
import { customersWithWaitingSlips, seesWaitingSlips } from "@/server/services/waiting-slips";
import { REFERRAL_CLAIM, referralConflict, settleReferralReference, type ReferralIssue } from "@/server/services/referral-numbers";
import type { OrgMember } from "@/modules/organization/types";

const isBroad = (actor: Actor) => hasOperationPermission(actor.identity, "customers.viewAll");
const canManage = (actor: Actor) => hasOperationPermission(actor.identity, "customers.manage");

function failValidation(errors: Record<string, string | undefined>): never {
  throw invalid("Check the highlighted fields.", errors as Record<string, string>);
}

/** The client never receives the private storage path; it receives an authenticated file URL instead. */
export function clientCustomer(customer: Customer): Customer {
  const record = customer as unknown as Record<string, unknown>;
  const file = customerIdentityFileOf(record);
  const extraFile = customerIdentityFileOf(record, "supplementary");
  const { identityFile: _file, supplementaryIdentityFile: _extra, ...rest } = customer as Customer & { identityFile?: unknown; supplementaryIdentityFile?: unknown };
  void _file;
  void _extra;
  const url = (holder: string, meta: { fileId: string; fileName: string; uploadedAt?: string }) => ({ fileName: meta.fileName, uploadedAt: meta.uploadedAt ?? null, dataUrl: `/api/v1/customers/${customer.id}/id-image/${meta.fileId}${holder === "supplementary" ? "?holder=supplementary" : ""}` });
  const out = { ...rest } as Customer;
  if (file) out.governmentIdImage = url("primary", file);
  if (extraFile && out.supplementaryHolder) out.supplementaryHolder = { ...out.supplementaryHolder, governmentIdImage: url("supplementary", extraFile) };
  return out;
}

/** Full record for the owner and office roles, a restricted projection for downline views (doc 04 section 11). */
function visibleTo(actor: Actor, customers: Customer[], members: OrgMember[]): Customer[] {
  const memberIds = getCustomerScopeOwners(actor.identity, { members });
  const ids = getVisibleCustomerIds(actor.identity, { customers }, memberIds);
  const broad = isBroad(actor);
  return customers.filter((customer) => ids.has(customer.id)).map((customer) => (broad || customer.ownerMemberId === actor.identity.memberId ? customer : restrictCustomer(customer)));
}

/** Newest first; sent-back and submitted records rise ahead on the same date (owner ruling 2026-11-20), as the table shows them. */
const CUSTOMER_LIST: ListConfig<Customer> = {
  id: (customer) => customer.id,
  text: (customer) => [customerRecordName(customer), customer.customerNumber],
  status: (customer, status) => (status === "open" ? customer.status === "draft" || customer.status === "sent_back" : status === "holder" ? customer.status === "approved" || customer.status === "active_member" : customer.status === status),
  filter: (customer, query) =>
    (query.owner === "me" ? query.memberId != null && customer.ownerMemberId === query.memberId : true) &&
    // Customer Growth rows: created in the period (Asia/Manila date).
    (!query.from || !query.to || (Boolean(customer.createdAt) && manilaDateOf(customer.createdAt!) >= query.from && manilaDateOf(customer.createdAt!) <= query.to)),
  sorts: {
    recent: (customer) => Date.parse(customer.createdAt ?? "") || 0,
    name: (customer) => customerRecordName(customer).toLowerCase(),
    status: (customer) => customer.status,
  },
  defaultSort: { key: "recent", dir: "desc" },
  counts: (rows) => ({ submitted: rows.filter((row) => row.status === "submitted").length, draft: rows.filter((row) => row.status === "draft").length }),
};

/** The next automatic Customer ID (null once the year is used up) and whether `check` already belongs to a customer other than `selfId`. */
export async function customerNumberPreview(actor: Actor, query: { check?: string; selfId?: string }) {
  requireModule(actor, "customers");
  let next: string | null = null;
  try {
    next = nextCustomerId([{ customerNumber: await highestCustomerNumberForYear(String(currentManilaYear())) }], currentManilaYear());
  } catch {
    next = null;
  }
  const taken = query.check ? (await loadCustomersByNumbers([query.check])).some((item) => item.id !== query.selfId) : false;
  return { next, taken };
}

/** The customers the person may see (null when the Customers module is not granted to them). */
export async function visibleCustomerList(actor: Actor): Promise<Customer[] | null> {
  try {
    requireModule(actor, "customers");
  } catch {
    return null;
  }
  return visibleTo(actor, await loadCustomers(), await loadScopeMembers());
}

export type CustomerContractLink = { openContractId: string | null; openContractEditable?: boolean; hasContract: boolean; currentPlanCode?: string | null };

/** The stored statuses a list status filter stands for (the same grouping as CUSTOMER_LIST.status). */
function storedStatuses(status: string | undefined): string[] | undefined {
  if (!status || status === "all") return undefined;
  return status === "open" ? ["draft", "sent_back"] : status === "holder" ? ["approved", "active_member"] : [status];
}

/**
 * The SQL list reader serves only a numbered page in the default order with no search and no date range, to the office roles whose
 * records are never redacted. Everything else keeps the in-memory path. It stays off (AFHOMES_CUSTOMERS_SQL_LIST) until
 * reconcileCustomerListColumns reports no mismatch and the parity test passes.
 */
function sqlListEligible(actor: Actor, query: ListQuery): boolean {
  return query.status !== "payment-slips" && process.env.AFHOMES_CUSTOMERS_SQL_LIST === "1" && query.page !== undefined && !query.sort && !query.q?.trim() && !query.from && !query.to && isBroad(actor);
}

async function sqlCustomerPage(actor: Actor, query: ListQuery & { page: number }) {
  const statuses = storedStatuses(query.status);
  const empty = query.owner === "me" && !actor.identity.memberId;
  const { items, statusCounts } = empty
    ? { items: [], statusCounts: {} as Record<string, number> }
    : await loadCustomerListPage({ statuses, ownerMemberId: query.owner === "me" ? actor.identity.memberId ?? undefined : undefined }, { offset: (query.page - 1) * query.limit, limit: query.limit });
  const total = Object.values(statusCounts).reduce((sum, count) => sum + count, 0);
  const start = (query.page - 1) * query.limit;
  return { items, total, nextCursor: start + items.length < total ? String(query.page + 1) : null, counts: { submitted: statusCounts.submitted ?? 0, draft: statusCounts.draft ?? 0 } };
}

/**
 * Finance views every report without the Customers module (doc 11 section 7), so the customer report's own two reads (a page, and the
 * rows of a period) give it only the columns that report shows. Every other customer read stays closed to Finance.
 */
const readsReportOnly = (actor: Actor, query: ListQuery) => {
  if (query.page === undefined && !(query.from && query.to)) return false;
  const modules = getGrantedModuleIds(actor.identity);
  return !modules.has("customers") && modules.has("reports") && hasOperationPermission(actor.identity, "finance.reports.view");
};

async function customerReportRows(actor: Actor, query: ListQuery) {
  const result = listPage(await loadCustomersWhere({ statuses: storedStatuses(query.status) }), { ...query, memberId: null, userId: actor.userId }, CUSTOMER_LIST);
  const items = result.items.map((customer): Customer => ({
    id: customer.id, displayName: customerRecordName(customer), branchId: customer.branchId, ownerMemberId: customer.ownerMemberId, status: customer.status,
    customerNumber: customer.customerNumber, vipPlan: customer.vipPlan ?? null, createdAt: customer.createdAt, restricted: true,
  }));
  return query.page === undefined ? { ...result, items } : { ...result, items, contractLinks: {} };
}

export async function listCustomers(actor: Actor, query: ListQuery) {
  if (readsReportOnly(actor, query)) return customerReportRows(actor, query);
  requireModule(actor, "customers");
  const sql = sqlListEligible(actor, query) ? await sqlCustomerPage(actor, query as ListQuery & { page: number }) : null;
  const members = sql ? [] : await loadScopeMembers();
  // Narrow in SQL what the person may see and the status asked for; search, date, sort and counts stay in listPage so the result is unchanged.
  const ownerIds = isBroad(actor) ? (query.owner === "me" ? (actor.identity.memberId ? [actor.identity.memberId] : []) : undefined) : [...getCustomerScopeOwners(actor.identity, { members })];
  // "Payment slip to enter" is not a stored status: the office sees the customers whose slip still waits for a receipt.
  const slips = query.status === "payment-slips" ? (seesWaitingSlips(actor) ? await customersWithWaitingSlips() : new Set<string>()) : null;
  const all = sql ? [] : visibleTo(actor, await loadCustomersWhere({ ownerIds, statuses: slips ? undefined : storedStatuses(query.status) }), members);
  const visible = slips ? all.filter((customer) => slips.has(customer.id) && customer.status !== "rejected") : all;
  const result = sql ?? listPage(visible, { ...query, ...(slips ? { status: undefined } : {}), memberId: actor.identity.memberId, userId: actor.userId }, CUSTOMER_LIST);
  const items = result.items.map(clientCustomer);
  if (query.page === undefined) return { ...result, items };
  // The table's row menu needs each customer's open contract and whether any contract exists; one read covers this page's customers.
  const contractsByCustomer = await loadContractsOfCustomers(items.map((customer) => customer.id));
  const links = items.map((customer): [string, CustomerContractLink] => {
    const contracts = contractsByCustomer.get(customer.id) ?? [];
    const open = contracts.filter((contract) => canSeeContractRecord(actor.identity, contract)).reduce<Contract | undefined>((current, contract) => preferOpenContract(current, contract), undefined);
    return [customer.id, { openContractId: open?.id ?? null, openContractEditable: open ? isEditableContractStatus(open.status) : false, hasContract: contracts.length > 0, currentPlanCode: open?.productCode ?? null }];
  });
  return { ...result, items, contractLinks: Object.fromEntries(links) as Record<string, CustomerContractLink> };
}

/** The owner or an office role; anything else is reported as not found so a record's existence is not leaked. */
async function ownRecord(actor: Actor, id: string): Promise<Customer> {
  const customer = await loadCustomer(id);
  if (!customer || (!isBroad(actor) && !(customer.ownerMemberId && customer.ownerMemberId === actor.identity.memberId &&
    hasOperationPermission(actor.identity, "customers.viewOwn")))) throw notFound("Customer");
  return customer;
}

function assertReferences(members: OrgMember[], input: CustomerDraftInput, products: readonly Awaited<ReturnType<typeof loadProducts>>[number][], schemes: readonly Awaited<ReturnType<typeof loadPaymentSchemes>>[number][]): void {
  if (input.recommenderMemberId && !members.some((item) => item.id === input.recommenderMemberId)) throw invalid("The referrer must be a Sales Network seller.");
  if (input.vipPlan && !products.some((item) => item.code === input.vipPlan && isSellableProduct(item))) throw invalid("The selected VIP plan is not approved and active.");
  if (input.paymentSchemeId && !schemes.some((item) => item.id === input.paymentSchemeId)) throw invalid("The selected payment plan does not exist.");
  if (input.supplementaryHolder && !supplementaryAllowed(input.vipPlan, products)) throw invalid("The selected VIP plan does not allow an extra cardholder.");
}

function supplementaryAllowed(plan: CustomerDraftInput["vipPlan"], products: readonly Awaited<ReturnType<typeof loadProducts>>[number][]): boolean {
  return (products.find((item) => item.code === plan)?.supplementaryHolders ?? 0) > 0;
}

/** `recorded` is the saved application: a seller may keep a referrer the office recorded from another team, but not name one. */
async function assertAttribution(actor: Actor, members: OrgMember[], input: CustomerDraftInput, recorded?: Pick<Customer, "recommenderMemberId" | "referrerMemberId">): Promise<void> {
  if (!input.recommenderMemberId && !input.referrerMemberId) return;
  const visibleIds = getVisibleMemberIds(actor.identity, { members });
  const unavailable: Record<string, string> = {};
  for (const field of ["recommenderMemberId", "referrerMemberId"] as const) {
    const id = input[field];
    if (id && ((!visibleIds.has(id) && id !== recorded?.[field]) || !members.some((member) => member.id === id))) unavailable[field] = "Choose a seller available to your account.";
  }
  if (Object.keys(unavailable).length > 0) failValidation(unavailable);
  const named = [...new Set([input.recommenderMemberId, input.referrerMemberId].filter((id): id is string => Boolean(id)))];
  const accreditations = (await Promise.all(named.map((id) => loadAccreditationsByMember(id, { includeNumberHistory: false })))).flat();
  const errors = customerAttributionErrors(input, pendingAttributionMemberIds(accreditations));
  if (Object.keys(errors).length > 0) failValidation(errors as Record<string, string>);
}

function step(customer: Customer, actor: Actor, status: Customer["status"], reason: string | null = null) {
  (customer.statusHistory ??= []).push({ status, at: nowIso(), actorId: actor.userId, ...(reason ? { reason } : {}) });
}

/** The closing seller is ownerMemberId; office roles may name or change it until approval (doc 04 section 7.8). */
function assignClosingSeller(members: OrgMember[], customer: Customer, input: CustomerDraftInput): void {
  if (input.ownerMemberId && input.ownerMemberId !== customer.ownerMemberId) {
    const owner = members.find((member) => member.id === input.ownerMemberId);
    if (!owner) failValidation({ ownerMemberId: "Choose a seller from the Sales Network." });
    customer.ownerMemberId = owner.id;
    customer.branchId = owner.branchId;
  } else if (input.branchId !== undefined) {
    customer.branchId = input.branchId;
  } else if (customer.branchId === null && customer.ownerMemberId) {
    customer.branchId = members.find((member) => member.id === customer.ownerMemberId)?.branchId ?? null;
  }
}

/** Office roles see every member, so a draft read only the members it names; sellers and managers still read the network for their scope. */
async function membersForDraft(actor: Actor, input: CustomerDraftInput, ...alsoNamed: Array<string | null | undefined>): Promise<OrgMember[]> {
  if (!isBroad(actor)) return loadScopeMembers();
  const ids = [input.recommenderMemberId, input.referrerMemberId, input.ownerMemberId, actor.identity.memberId, ...alsoNamed].filter((id): id is string => Boolean(id));
  return loadScopeMembersByIds([...new Set(ids)]);
}

export async function createCustomerDraft(actor: Actor, input: CustomerDraftInput): Promise<Customer> {
  requireOperation(actor, "customers.draft");
  requireModuleAction(actor, "customers", "create");
  const members = await membersForDraft(actor, input);
  const [products, schemes] = await Promise.all([loadProducts(), loadPaymentSchemes()]);
  await assertAttribution(actor, members, input);
  assertReferences(members, input, products, schemes);
  const ownerFromInput = !actor.identity.memberId && input.ownerMemberId ? members.find((member) => member.id === input.ownerMemberId) : undefined;
  const ownerMemberId = actor.identity.memberId ?? ownerFromInput?.id ?? null;
  const owner = members.find((member) => member.id === ownerMemberId);
  const branchId = input.branchId ?? owner?.branchId ?? actor.identity.branchId ?? null;
  const customer: Customer = { id: newId(), displayName: (composeCustomerName(input) || input.displayName).trim(), branchId, ownerMemberId, status: "draft", createdAt: today(), submittedAt: null };
  applyCustomerInput(customer, input);
  const { columns, profile } = customerColumns(customer);
  await transact(actor, {
    variableDefinitions: "$d: Customer_Data!",
    fields: "customer: customer_insert(data: $d)",
    variables: { d: { id: customer.id, ...columns, profile } },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.CUSTOMER_DRAFT_CREATED, entityType: "customer", entityId: customer.id, details: { module: "customers", newValue: "draft" } }],
  });
  return clientCustomer(customer);
}

/**
 * Owner decision 2026-12-14: when the closing seller is also the referrer, the Clerk enters the referral form date and
 * the system issues `RF-YYYY-NNNN`, stored as `RF-2026-0003 · dated 2026-12-01`. An issued number is kept (only its date
 * may change); a legacy typed reference is kept until a date is entered. Returns the new number to reserve, if any.
 */
async function settleReferral(customer: Customer): Promise<ReferralIssue | null> {
  const same = sellerIsReferrer(customer);
  const { reference, issue } = await settleReferralReference({ same, current: customer.referralReference, date: customer.referralDate, field: "referralDate" });
  customer.referralReference = reference;
  if (!same) customer.referralDate = null;
  return issue;
}

/** Writes the record back only while it is still in one of the expected states (a concurrent change makes this fail with 409). */
async function saveCustomer(actor: Actor, customer: Customer, fromStatuses: string[], audit: { action: string; details: Record<string, unknown> }, referral: ReferralIssue | null = null): Promise<void> {
  const { columns, profile } = customerColumns(customer);
  await transact(actor, {
    variableDefinitions: `$id: UUID!, $from: [String!]!, $displayName: String!, $owner: UUID, $branch: String, $status: String!, $number: String, $createdOn: Date!, $rank: Int!, $profile: Any!${referral ? `, ${REFERRAL_CLAIM.definitions}` : ""}`,
    fields: `upd: customer_updateMany(where: { id: { eq: $id }, status: { in: $from } }, data: { displayName: $displayName, ownerMemberId: $owner, branchId: $branch, status: $status, customerNumber: $number, createdOn: $createdOn, listRank: $rank, profile: $profile })
${referral ? REFERRAL_CLAIM.fields : ""}
query @redact { customer(id: $id) @check(expr: "response.upd == 1", message: "STALE_CUSTOMER") { id } }`,
    variables: { id: customer.id, from: fromStatuses, displayName: columns.displayName, owner: columns.ownerMemberId ?? null, branch: customer.branchId, status: columns.status, number: columns.customerNumber ?? null, createdOn: columns.createdOn, rank: columns.listRank, profile, ...(referral ? { referral: referral.claim } : {}) },
    audit: [{ action: audit.action, entityType: "customer", entityId: customer.id, details: { module: "customers", ...audit.details } }],
    markers: { STALE_CUSTOMER: conflict("customer_changed", "This customer changed while you were working. Reload and try again.") },
  });
}

export async function updateCustomerDraft(actor: Actor, id: string, input: CustomerDraftInput): Promise<Customer> {
  if (!hasOperationPermission(actor.identity, "customers.draft") && !canManage(actor)) throw new ApiError(403, "forbidden", "Customer draft update is not allowed for this account.");
  requireModuleAction(actor, "customers", "edit");
  const customer = await ownRecord(actor, id);
  const editable = customer.status === "draft" || (customer.status === "sent_back" && canManage(actor));
  if (!editable) throw conflict("not_editable", "Only draft customers can be updated.");
  const members = await membersForDraft(actor, input, customer.ownerMemberId);
  const [products, schemes] = await Promise.all([loadProducts(), loadPaymentSchemes()]);
  await assertAttribution(actor, members, input, customer);
  assertReferences(members, input, products, schemes);
  assignClosingSeller(members, customer, input);
  applyCustomerInput(customer, input);
  await saveCustomer(actor, customer, [customer.status], { action: BUSINESS_AUDIT_ACTIONS.CUSTOMER_DRAFT_UPDATED, details: { newValue: "draft" } });
  return clientCustomer(customer);
}

export async function discardCustomerDraft(actor: Actor, id: string): Promise<void> {
  requireOperation(actor, "customers.draft");
  requireModuleAction(actor, "customers", "delete");
  const customer = await ownRecord(actor, id);
  if (customer.status !== "draft") throw conflict("not_draft", "Only draft customers can be discarded.");
  await transact(actor, {
    variableDefinitions: "$id: UUID!",
    fields: "customer: customer_delete(id: $id)",
    variables: { id },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.CUSTOMER_DRAFT_DISCARDED, entityType: "customer", entityId: id, details: { module: "customers", previousValue: "draft" } }],
  });
  await deleteCustomerIdentityFile(customer as unknown as Record<string, unknown>);
}

/**
 * The checks run in the same transaction as the delete. The database does not block the delete when a contract is
 * attached (a direct customer_delete succeeded on the emulator), so these checks are the guard against a race between
 * the pre-check below and the delete itself. Contracts carry every sale, receipt and membership; the IGP rows point to
 * the customer directly.
 */
export const DELETE_REJECTED_FIELDS = [
  "query @redact {",
  '  k: customer(id: $id) @check(expr: "this.status == \'rejected\'", message: "NOT_REJECTED") { status }',
  '  c: contracts(where: { customer: { id: { eq: $id } } }, limit: 1) @check(expr: "this.size() == 0", message: "HAS_CONTRACT") { id }',
  '  i: igpSales(where: { customer: { id: { eq: $id } } }, limit: 1) @check(expr: "this.size() == 0", message: "HAS_CONTRACT") { id }',
  '  b: igpBuyerMemberships(where: { customer: { id: { eq: $id } } }, limit: 1) @check(expr: "this.size() == 0", message: "HAS_CONTRACT") { id }',
  "}",
  "customer: customer_delete(id: $id)",
].join("\n");
const DELETE_REJECTED_MARKERS = {
  NOT_REJECTED: conflict("not_rejected", "Only a rejected application can be deleted."),
  HAS_CONTRACT: conflict("has_contract", "This application has a contract attached, so it cannot be deleted."),
};

/**
 * Owner ruling 2026-12-04: an Admin or Super Admin may permanently delete a rejected application at once.
 * The audit history stays (it holds no personal data); the record and its ID images are erased.
 * A customer with a contract is refused, so sales, receipts and memberships are never wiped with it.
 */
export async function deleteRejectedCustomer(actor: Actor, id: string): Promise<void> {
  requireOperation(actor, "customers.approve");
  const customer = await ownRecord(actor, id);
  if (customer.status !== "rejected") throw conflict("not_rejected", "Only a rejected application can be deleted.");
  if ((await loadContractsOfCustomer(id)).length > 0) throw conflict("has_contract", "This application has a contract attached, so it cannot be deleted.");
  await transact(actor, {
    variableDefinitions: "$id: UUID!",
    fields: DELETE_REJECTED_FIELDS,
    variables: { id },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.CUSTOMER_REJECTED_DELETED, entityType: "customer", entityId: id, details: { module: "customers", previousValue: "rejected" } }],
    markers: DELETE_REJECTED_MARKERS,
  });
  await deleteCustomerIdentityFile(customer as unknown as Record<string, unknown>);
}

export async function submitCustomer(actor: Actor, id: string, input: CustomerDraftInput): Promise<Customer> {
  requireOperation(actor, "customers.manage");
  requireModuleAction(actor, "customers", "edit");
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const customer = await ownRecord(actor, id);
    if (!isEditableRegistration(customer.status)) throw conflict("not_submittable", "Only draft or sent-back customers can be submitted.");
    const previousStatus = customer.status;
    const members = await loadScopeMembers();
    const [products, schemes] = await Promise.all([loadProducts(), loadPaymentSchemes()]);
    const merged: CustomerDraftInput = {
      ...customer, ...input,
      displayName: input.displayName || customer.displayName,
      customerIdMode: input.customerIdMode ?? customer.customerIdMode,
      recommenderMemberId: input.recommenderMemberId === undefined ? customer.recommenderMemberId : input.recommenderMemberId,
      referrerMemberId: input.referrerMemberId === undefined ? customer.referrerMemberId : input.referrerMemberId,
    };
    // Doc 04 section 7.7: only Submit consumes the official Customer ID sequence; drafts never do.
    const year = currentManilaYear();
    const requestedNumber = typeof merged.customerNumber === "string" ? merged.customerNumber.trim() : "";
    const assignsNumber = !customer.customerNumber && (merged.customerIdMode === "auto" || (merged.customerIdMode === undefined && requestedNumber === ""));
    if (assignsNumber) merged.customerNumber = nextCustomerId([{ customerNumber: await highestCustomerNumberForYear(year) }], year);
    const numberCandidates = !assignsNumber && requestedNumber ? await loadCustomersByNumbers([requestedNumber]) : [];
    const errors = validateCustomerForSubmit(merged, numberCandidates, customer.id, supplementaryAllowed(merged.vipPlan, products));
    if (Object.keys(errors).length > 0) failValidation(errors as Record<string, string>);
    await assertAttribution(actor, members, merged);
    assertReferences(members, merged, products, schemes);
    assignClosingSeller(members, customer, input);
    applyCustomerInput(customer, input);
    const referral = await settleReferral(customer);
    if (assignsNumber) customer.customerNumber = merged.customerNumber;
    customer.status = "submitted";
    customer.submittedAt = today();
    customer.reviewReason = null;
    step(customer, actor, "submitted");
    const notes = [assignsNumber ? `customerNumber:${customer.customerNumber}` : null, referral ? `referral:${referral.number}` : null].filter(Boolean);
    try {
      await saveCustomer(actor, customer, ["draft", "sent_back"], { action: BUSINESS_AUDIT_ACTIONS.CUSTOMER_SUBMITTED, details: { previousValue: previousStatus, newValue: ["submitted", ...notes].join("; ") } }, referral);
      return clientCustomer(customer);
    } catch (error) {
      if (assignsNumber && uniqueViolation(error) === "customer_customerNumber_uidx") continue;
      if (referral && referralConflict(error)) continue;
      if (uniqueViolation(error) === "customer_customerNumber_uidx") failValidation({ customerNumber: "This Customer ID is already used by another customer." });
      throw error;
    }
  }
  throw conflict("number_busy", "Could not assign the Customer ID or referral number. Try again.");
}

export async function approveCustomer(actor: Actor, id: string): Promise<Customer> {
  requireOperation(actor, "customers.approve");
  const customer = await ownRecord(actor, id);
  if (!canReviewRegistration(customer.status)) throw conflict("not_reviewable", "Only a submitted registration can be reviewed.");
  const [accreditations, members] = customer.ownerMemberId
    ? await Promise.all([loadAccreditationsByMember(customer.ownerMemberId), loadScopeMembersByIds([customer.ownerMemberId])])
    : [[], []];
  const errors = approvalErrors(customer, accreditations, today(), members);
  if (Object.keys(errors).length > 0) failValidation(errors as Record<string, string>);
  customer.status = "approved";
  customer.approvedAt = today();
  customer.reviewReason = null;
  step(customer, actor, "approved");
  const submittedBy = [...(customer.statusHistory ?? [])].reverse().find((entry) => entry.status === "submitted")?.actorId;
  const selfNote = selfApprovalNote(submittedBy, actor.userId, "submitted this registration");
  await saveCustomer(actor, customer, ["submitted"], { action: BUSINESS_AUDIT_ACTIONS.CUSTOMER_APPROVED, details: { previousValue: "submitted", newValue: "approved", ...(selfNote ? { reason: selfNote } : {}) } });
  return clientCustomer(customer);
}

async function reviewCustomer(actor: Actor, id: string, reason: string, status: "sent_back" | "rejected", action: string): Promise<Customer> {
  requireOperation(actor, "customers.approve");
  const text = reason.trim();
  if (!text) throw invalid("A reason is required.");
  const customer = await ownRecord(actor, id);
  if (!canReviewRegistration(customer.status)) throw conflict("not_reviewable", "Only a submitted registration can be reviewed.");
  customer.status = status;
  customer.reviewReason = text;
  step(customer, actor, status, text);
  await saveCustomer(actor, customer, ["submitted"], { action, details: { previousValue: "submitted", newValue: status, reason: text } });
  return clientCustomer(customer);
}

export const sendBackCustomer = (actor: Actor, id: string, reason: string) => reviewCustomer(actor, id, reason, "sent_back", BUSINESS_AUDIT_ACTIONS.CUSTOMER_SENT_BACK);
export const rejectCustomer = (actor: Actor, id: string, reason: string) => reviewCustomer(actor, id, reason, "rejected", BUSINESS_AUDIT_ACTIONS.CUSTOMER_REJECTED);

/** A card holder's mobile or email changes only through an approved contact change (doc 09, 2026-12-27). */
async function assertContactUnchanged(customer: Customer, input: CustomerDraftInput): Promise<void> {
  const mobile = (value: string | null | undefined) => (value?.trim() ? normalizePhilippineMobile(value.trim()) : "");
  const email = (value: string | null | undefined) => value?.trim().toLowerCase() ?? "";
  const changed = (input.mobileNumber !== undefined && mobile(input.mobileNumber) !== mobile(customer.mobileNumber))
    || (input.email !== undefined && email(input.email) !== email(customer.email));
  if (!changed) return;
  for (const contract of await loadContractsOfCustomer(customer.id)) {
    if ((await loadMembershipForContract(contract.id))?.cardId) {
      throw conflict("use_contact_change", "This customer has a VIP card. Use Change Contact on the Membership page for the mobile number or email.");
    }
  }
}

export async function correctCustomer(actor: Actor, id: string, input: CustomerDraftInput, reason: string): Promise<Customer> {
  requireOperation(actor, "customers.manage");
  requireModuleAction(actor, "customers", "edit");
  if (!reason.trim()) throw invalid("A reason is required for a data correction.");
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const customer = await ownRecord(actor, id);
    if (isEditableRegistration(customer.status)) throw conflict("edit_directly", "Draft customers are edited directly.");
    if (customer.status === "rejected") throw conflict("rejected", "A rejected registration cannot be corrected.");
    await assertContactUnchanged(customer, input);
    const members = await loadScopeMembers();
    const [products, schemes] = await Promise.all([loadProducts(), loadPaymentSchemes()]);
    const merged = { ...customer, ...input, displayName: input.displayName || customer.displayName } as CustomerDraftInput;
    const requestedNumber = typeof merged.customerNumber === "string" ? merged.customerNumber.trim() : "";
    const numberCandidates = requestedNumber ? await loadCustomersByNumbers([requestedNumber]) : [];
    const errors = validateCustomerForSubmit(merged, numberCandidates, customer.id, supplementaryAllowed(merged.vipPlan, products));
    if (Object.keys(errors).length > 0) failValidation(errors as Record<string, string>);
    assertReferences(members, merged, products, schemes);
    const previousNumber = customer.customerNumber ?? null;
    const previousReferral = customer.referralReference ?? null;
    assignClosingSeller(members, customer, input);
    applyCustomerInput(customer, input);
    const referral = await settleReferral(customer);
    const nextNumber = customer.customerNumber ?? null;
    const nextReferral = customer.referralReference ?? null;
    const changes = [
      nextNumber !== previousNumber ? [`customerNumber:${previousNumber ?? "none"}`, `customerNumber:${nextNumber ?? "none"}`] : null,
      nextReferral !== previousReferral ? [`referral:${previousReferral ?? "none"}`, `referral:${nextReferral ?? "none"}`] : null,
    ].filter((change): change is string[] => change !== null);
    const details = changes.length > 0
      ? { previousValue: changes.map(([before]) => before).join("; "), newValue: changes.map(([, after]) => after).join("; ") }
      : { newValue: customer.status };
    try {
      await saveCustomer(actor, customer, [customer.status], { action: BUSINESS_AUDIT_ACTIONS.CUSTOMER_CORRECTED, details: { ...details, reason: reason.trim() } }, referral);
      await endFormerFamily(actor, customer.id);
      return clientCustomer(customer);
    } catch (error) {
      if (referral && referralConflict(error)) continue;
      throw error;
    }
  }
  throw conflict("number_busy", "Could not assign a referral number. Try again.");
}

// ---------------------------------------------------------------- export
export async function exportCustomers(actor: Actor, input: { format: "xlsx" | "csv" | "pdf"; count: number; ids?: string[] }): Promise<Customer[]> {
  requireOperation(actor, "customers.export");
  // When the page names the customers it shows, choose them first and cap afterwards, so a long list is never cut before the filter.
  const wanted = input.ids ? new Set(input.ids) : null;
  const visible = visibleTo(actor, await loadCustomers(), await loadScopeMembers())
    .filter((customer) => !customer.restricted && (wanted === null || wanted.has(customer.id)))
    .slice(0, MAX_EXPORT_ROWS);
  await transact(actor, {
    variableDefinitions: "",
    fields: "",
    variables: {},
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.CUSTOMERS_EXPORTED, entityType: "customer-export", entityId: input.format, details: { module: "customers", newValue: `rows:${Math.min(input.count, visible.length)}` } }],
  });
  return visible.map(clientCustomer);
}

// ---------------------------------------------------------------- private ID image
async function assertCanSeeCustomer(actor: Actor, id: string): Promise<Customer> {
  return ownRecord(actor, id);
}

export async function uploadCustomerIdImage(actor: Actor, id: string, bytes: Buffer, originalName: string | null, holder: IdentityHolder = "primary") {
  await assertCanSeeCustomer(actor, id);
  requireModuleAction(actor, "customers", "edit");
  if (!hasOperationPermission(actor.identity, "customers.draft") && !canManage(actor)) throw new ApiError(403, "forbidden", "This account cannot change the customer image.");
  // Read raw profile JSON, not the flattened Customer: writing the flattened object back would persist derived columns into profile.
  const profile = await loadCustomerProfile(id);
  return attachCustomerIdentityImage(actor, id, profile, bytes, originalName, holder);
}

export async function downloadCustomerIdImage(actor: Actor, id: string, fileId: string, holder: IdentityHolder = "primary") {
  await assertCanSeeCustomer(actor, id);
  const profile = await loadCustomerProfile(id);
  return downloadCustomerIdentityImage(id, profile, fileId, holder);
}
