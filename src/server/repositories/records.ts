import "server-only";
import { movementFrom } from "@/modules/stay-points/movement";
import type { MovementRow } from "@/modules/booking/types";
import type { Contract } from "@/modules/contracts/types";
import type { Commission, CommissionClawback, CommissionPayoutList, CommissionRatePeriod, CommissionRateSetting } from "@/modules/commissions/types";
import type { Designation } from "@/modules/organization/types";
import type { AllowanceReview, AllowanceReviewInput } from "@/modules/commissions/allowances";
import type { ReceiptDeclineReason } from "@/modules/customer-portal/receipts";
import type { Membership } from "@/modules/membership/types";
import type { GiftLedgerEntry, ResortSpend, SpendRefund, WaiverRequest } from "@/modules/stay-points/types";
import type { PointsBucket } from "@/modules/redemption/types";
import type { Customer, CustomerStatus } from "@/modules/customers/types";
import type { Payment, PaymentAdjustment } from "@/modules/finance/types";
import type { OrgMember } from "@/modules/organization/types";
import type { Sale } from "@/modules/sales/types";
import type { SeatVacancy } from "@/modules/sales-network/vacancy";
import { dbRead, listAll } from "@/server/db";
import { centavosToInt64, int64ToCentavos } from "@/server/money";
import { manilaDateOf } from "@/shared/lib/dates";
import { normalizePhilippineMobile } from "@/shared/utils/input-sanitizers";
import { customerCreatedOn, customerListRank } from "@/modules/customers/rules";

type Json = Record<string, unknown>;
type Ref = { id: string } | null;

/** The database returns UUIDs without hyphens. Accept both spellings from callers and normalise. */
export function normalizeId(value: string): string | null {
  const bare = value.replaceAll("-", "").toLowerCase();
  return /^[0-9a-f]{32}$/.test(bare) ? bare : null;
}

// ---------------------------------------------------------------- customers
export type CustomerRow = {
  id: string; displayName: string; branchId: string; status: string; customerNumber: string | null; profile: Json | null; ownerMember: Ref;
  normalizedEmail: string | null; normalizedMobile: string | null; normalizedName: string | null; dateOfBirth: string | null;
};
export const CUSTOMER_FIELDS = "id displayName branchId status customerNumber profile normalizedEmail normalizedMobile normalizedName dateOfBirth ownerMember { id }";

export function toCustomer(row: CustomerRow): Customer {
  const profile = row.profile ?? {};
  return {
    ...profile,
    id: row.id,
    displayName: row.displayName,
    branchId: row.branchId,
    ownerMemberId: row.ownerMember?.id ?? null,
    status: row.status as CustomerStatus,
    // A draft keeps its requested manual ID in the profile so it never occupies the official unique column.
    customerNumber: row.customerNumber ?? (typeof profile.customerNumber === "string" ? profile.customerNumber : null),
  } as Customer;
}

/** Splits a customer into the indexed columns and the jsonb `profile` for everything else. */
export function customerColumns(customer: Customer) {
  const { id: _id, displayName, branchId, ownerMemberId, status, customerNumber, ...rest } = customer;
  void _id;
  const profile: Record<string, unknown> = { ...rest };
  // A draft's requested number stays in the profile; only submission consumes the official Customer ID column.
  if (status === "draft") profile.customerNumber = customerNumber ?? undefined;
  // The primary ID image is stored as server-side metadata (`identityFile`); the client URL never enters jsonb.
  profile.governmentIdImage = undefined;
  const email = typeof profile.email === "string" ? profile.email.trim().toLowerCase() : "";
  const mobile = typeof profile.mobileNumber === "string" ? profile.mobileNumber.trim() : "";
  const firstName = typeof profile.firstName === "string" ? profile.firstName.trim().toLowerCase() : "";
  const lastName = typeof profile.lastName === "string" ? profile.lastName.trim().toLowerCase() : "";
  return {
    columns: {
      displayName,
      branchId,
      ownerMemberId: ownerMemberId ?? undefined,
      status,
      customerNumber: status === "draft" ? undefined : customerNumber ?? undefined,
      normalizedEmail: email || undefined,
      normalizedMobile: mobile ? normalizePhilippineMobile(mobile) : undefined,
      normalizedName: firstName && lastName ? `${firstName}|${lastName}` : undefined,
      dateOfBirth: typeof profile.dateOfBirth === "string" && profile.dateOfBirth.trim() ? profile.dateOfBirth.trim() : undefined,
      createdOn: customerCreatedOn(profile.createdAt),
      listRank: customerListRank(status),
    },
    profile: Object.fromEntries(Object.entries(profile).filter(([, value]) => value !== undefined)),
  };
}

export async function loadCustomers(): Promise<Customer[]> {
  return (await listAll<CustomerRow>("customers", CUSTOMER_FIELDS)).map(toCustomer);
}

/**
 * Customers narrowed in SQL before they are read: `ownerIds` keeps only those owned by one of the members (record scope),
 * `statuses` keeps only those in one of the stored statuses. A missing option does not narrow; an empty list matches nothing.
 */
export async function loadCustomersWhere(filter: { ownerIds?: readonly string[]; statuses?: readonly string[] }): Promise<Customer[]> {
  if (filter.ownerIds?.length === 0 || filter.statuses?.length === 0) return [];
  const conditions: string[] = [];
  const definitions: string[] = [];
  const variables: Record<string, unknown> = {};
  if (filter.ownerIds) { conditions.push("ownerMember: { id: { in: $owners } }"); definitions.push("$owners: [UUID!]!"); variables.owners = [...filter.ownerIds]; }
  if (filter.statuses) { conditions.push("status: { in: $statuses }"); definitions.push("$statuses: [String!]!"); variables.statuses = [...filter.statuses]; }
  if (conditions.length === 0) return loadCustomers();
  const rows = await listAll<CustomerRow>("customers", CUSTOMER_FIELDS, { where: `{ ${conditions.join(", ")} }`, variableDefinitions: definitions.join(", "), variables });
  return rows.map(toCustomer);
}

/**
 * One numbered page of the Customers list in the default order (newest first by the time of creation), with the exact
 * counts per status for the same filter. Reads only the page plus one small aggregate; needs createdOn and listRank filled.
 */
export async function loadCustomerListPage(filter: { statuses?: readonly string[]; ownerMemberId?: string }, window: { offset: number; limit: number }): Promise<{ items: Customer[]; statusCounts: Record<string, number> }> {
  const conditions: string[] = [];
  const definitions: string[] = [];
  const variables: Record<string, unknown> = {};
  if (filter.ownerMemberId) { conditions.push("ownerMember: { id: { eq: $owner } }"); definitions.push("$owner: UUID!"); variables.owner = filter.ownerMemberId; }
  if (filter.statuses) { conditions.push("status: { in: $statuses }"); definitions.push("$statuses: [String!]!"); variables.statuses = [...filter.statuses]; }
  const where = conditions.length > 0 ? `where: { ${conditions.join(", ")} }, ` : "";
  const counted = dbRead<{ customers: Array<{ status: string; _count: number }> }>(`query${definitions.length > 0 ? `(${definitions.join(", ")})` : ""} { customers${where ? `(${where.replace(/, $/, "")})` : ""} { status _count } }`, variables);
  type ListRow = CustomerRow & { createdOn: string | null };
  const select = async (clause: string, limit: number, offset: number): Promise<ListRow[]> => {
    const found: ListRow[] = [];
    while (found.length < limit) {
      const size = Math.min(100, limit - found.length);
      const page = await dbRead<{ customers: ListRow[] }>(
        `query(${[...definitions, "$limit: Int!", "$offset: Int!"].join(", ")}) { customers(${clause}orderBy: [{ createdOn: DESC }, { listRank: DESC }, { id: ASC }], limit: $limit, offset: $offset) { ${CUSTOMER_FIELDS} createdOn } }`,
        { ...variables, limit: size, offset: offset + found.length },
      );
      found.push(...page.customers);
      if (page.customers.length < size) break;
    }
    return found;
  };
  const rows = await select(where, window.limit, window.offset);
  let items = rows.map(toCustomer);
  if (items.length > 0) {
    // SQL only knows the day. Read the whole days this page touches and order them by the time of creation.
    const day = (row: ListRow) => row.createdOn ?? "1970-01-01";
    const first = day(rows[0]);
    const last = day(rows.at(-1)!);
    const within = (range: string) => `where: { ${[...conditions, `createdOn: { ${range} }`].join(", ")} }, `;
    const days = await select(within(`ge: "${last}", le: "${first}"`), Number.MAX_SAFE_INTEGER, 0);
    const newer = await dbRead<{ customers: Array<{ _count: number }> }>(`query${definitions.length > 0 ? `(${definitions.join(", ")})` : ""} { customers(${within(`gt: "${first}"`).replace(/, $/, "")}) { _count } }`, variables);
    const start = window.offset - (newer.customers[0]?._count ?? 0);
    const time = (value: string | undefined) => Date.parse(value ?? "") || 0;
    items = days
      .map((row) => ({ day: day(row), customer: toCustomer(row) }))
      .sort((a, b) => b.day.localeCompare(a.day) || time(b.customer.createdAt) - time(a.customer.createdAt) || (a.customer.id < b.customer.id ? -1 : 1))
      .slice(start, start + window.limit)
      .map((entry) => entry.customer);
  }
  const statusCounts: Record<string, number> = {};
  for (const group of (await counted).customers) statusCounts[group.status] = group._count;
  return { items, statusCounts };
}

export async function loadCustomer(id: string): Promise<Customer | null> {
  const result = await dbRead<{ customer: CustomerRow | null }>(`query($id: UUID!) { customer(id: $id) { ${CUSTOMER_FIELDS} } }`, { id });
  return result.customer ? toCustomer(result.customer) : null;
}

/** The raw stored profile JSON, for server-only metadata merges that must not write derived columns back. */
export async function loadCustomerProfile(id: string): Promise<Json | null> {
  const result = await dbRead<{ customer: { profile: Json | null } | null }>(`query($id: UUID!) { customer(id: $id) { profile } }`, { id });
  return result.customer?.profile ?? null;
}

/** Customers holding one of these official Customer IDs (manual duplicate validation). */
export async function loadCustomersByNumbers(numbers: readonly string[]): Promise<Customer[]> {
  const wanted = numbers.map((number) => number.trim()).filter(Boolean);
  if (wanted.length === 0) return [];
  return (await listAll<CustomerRow>("customers", CUSTOMER_FIELDS, { where: "{ customerNumber: { in: $numbers } }", variableDefinitions: "$numbers: [String!]!", variables: { numbers: wanted } })).map(toCustomer);
}

/** Highest official Customer ID already issued for a year, as text (`YYYY-NNNN`). */
export async function highestCustomerNumberForYear(year: string): Promise<string | null> {
  const result = await dbRead<{ customers: Array<{ customerNumber: string | null }> }>(
    `query($prefix: String!) { customers(where: { customerNumber: { startsWith: $prefix } }, orderBy: [{ customerNumber: DESC }], limit: 1) { customerNumber } }`,
    { prefix: `${year}-` },
  );
  return result.customers[0]?.customerNumber ?? null;
}

// ---------------------------------------------------------------- contracts
export type ContractRow = {
  id: string; productCode: string; priceCentavos: string; classification: string; status: string; raNumber: string | null; vipNumber: string | null;
  signedAgreementRecordedDate: string | null; createdAt: string; collectionVersion: number; details: Json | null; customer: Ref; sellerMember: Ref;
};
export const CONTRACT_FIELDS = "id productCode priceCentavos classification status raNumber vipNumber signedAgreementRecordedDate createdAt collectionVersion details customer { id } sellerMember { id }";

/** Where a contract's signed Reservation Agreement PDFs live. Server-only: storage paths never leave the API. */
export type SignedAgreementFileMeta = {
  fileId: string;
  storagePath: string;
  fileName: string;
  size: number;
  contentType: string;
  uploadedBy: string;
  uploadedByName: string;
  uploadedAt: string;
  version: number;
  reason: string | null;
};

/** Server-only metadata carrier on a loaded Contract; spreads copy it, JSON never serializes it. */
export const CONTRACT_SIGNED_FILES: unique symbol = Symbol("signedAgreementFiles");

export type ContractWithSignedFiles = Contract & { [CONTRACT_SIGNED_FILES]?: SignedAgreementFileMeta[] };

/** Reads every stored signed agreement version in upload order. Malformed entries are skipped. */
export function signedAgreementFilesOf(details: Json | null): SignedAgreementFileMeta[] {
  const raw = (details as { signedAgreementFiles?: unknown } | null)?.signedAgreementFiles;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const item = entry as Partial<SignedAgreementFileMeta>;
    if (typeof item.fileId !== "string" || typeof item.storagePath !== "string" || typeof item.contentType !== "string") return [];
    return [{
      fileId: item.fileId,
      storagePath: item.storagePath,
      fileName: typeof item.fileName === "string" ? item.fileName : "signed-agreement.pdf",
      size: typeof item.size === "number" ? item.size : 0,
      contentType: item.contentType,
      uploadedBy: typeof item.uploadedBy === "string" ? item.uploadedBy : "",
      uploadedByName: typeof item.uploadedByName === "string" ? item.uploadedByName : "",
      uploadedAt: typeof item.uploadedAt === "string" ? item.uploadedAt : "",
      version: typeof item.version === "number" ? item.version : 1,
      reason: typeof item.reason === "string" ? item.reason : null,
    }];
  });
}

export function toContract(row: ContractRow): Contract {
  const signedFiles = signedAgreementFilesOf(row.details ?? null);
  const { signedAgreementFiles: _signedAgreementFiles, ...details } = (row.details ?? {}) as Record<string, unknown>;
  void _signedAgreementFiles;
  const contract = {
    ...details,
    id: row.id, customerId: row.customer?.id, productCode: row.productCode, priceCentavos: int64ToCentavos(row.priceCentavos),
    classification: row.classification, status: row.status, raNumber: row.raNumber, sellerMemberId: row.sellerMember?.id ?? null,
    createdAt: manilaDateOf(row.createdAt),
    ...(row.vipNumber ? { vipNumber: row.vipNumber, vipNumberIssueBlocker: undefined } : {}),
    ...(row.signedAgreementRecordedDate ? { signedAgreementRecordedDate: row.signedAgreementRecordedDate } : {}),
    [CONTRACT_SIGNED_FILES]: signedFiles,
  };
  return contract as unknown as Contract;
}

/** Columns for a contract write; the remaining domain fields travel in `details`. */
export function contractColumns(contract: Contract) {
  const signedFiles = (contract as ContractWithSignedFiles)[CONTRACT_SIGNED_FILES];
  const { id: _id, customerId, productCode, priceCentavos, classification, status, raNumber, vipNumber, signedAgreementRecordedDate, sellerMemberId, createdAt: _created, ...rest } = contract;
  void _id; void _created;
  const details: Record<PropertyKey, unknown> = { ...rest };
  delete details[CONTRACT_SIGNED_FILES];
  if (signedFiles && signedFiles.length > 0) details.signedAgreementFiles = signedFiles;
  return {
    columns: { customerId, productCode, priceCentavos: centavosToInt64(priceCentavos), classification, status, raNumber: raNumber ?? null, vipNumber: vipNumber ?? null, signedAgreementRecordedDate: signedAgreementRecordedDate ?? null, sellerMemberId: sellerMemberId ?? null },
    details: details as Record<string, unknown>,
  };
}

export async function loadContract(id: string): Promise<{ contract: Contract; version: number } | null> {
  const result = await dbRead<{ contract: ContractRow | null }>(`query($id: UUID!) { contract(id: $id) { ${CONTRACT_FIELDS} } }`, { id });
  return result.contract ? { contract: toContract(result.contract), version: result.contract.collectionVersion } : null;
}

/** Loads only the server-side signed agreement metadata for a contract. */
export async function loadContractSignedFiles(id: string): Promise<SignedAgreementFileMeta[]> {
  const result = await dbRead<{ contract: { details: Json | null } | null }>(`query($id: UUID!) { contract(id: $id) { details } }`, { id });
  return signedAgreementFilesOf(result.contract?.details ?? null);
}

// ---------------------------------------------------------------- payments
export type PaymentRow = {
  id: string; purpose: string; amountCentavos: string; method: string; paidDate: string; countedDate: string | null; referenceNo: string | null; documentNo: string | null;
  status: string; submittedAt: string; verifiedAt: string | null; verifiedDate: string | null; decisionReason: string | null; details: Json | null;
  contract: Ref; customer: Ref; submittedBy: Ref; verifiedBy: Ref;
};
export const PAYMENT_FIELDS = "id purpose amountCentavos method paidDate countedDate referenceNo documentNo status submittedAt verifiedAt verifiedDate decisionReason details contract { id } customer { id } submittedBy { id } verifiedBy { id }";

/** Where a receipt file lives. Server-only: the storage path never leaves the API. */
export type PaymentEvidenceMeta = { fileId: string; storagePath: string; fileName: string; size: number; contentType: string; uploadedBy: string; uploadedAt: string };

export function paymentEvidenceOf(details: Json | null): PaymentEvidenceMeta | null {
  const evidence = (details as { evidence?: Partial<PaymentEvidenceMeta> } | null)?.evidence;
  if (!evidence?.fileId || !evidence.storagePath || !evidence.contentType) return null;
  return evidence as PaymentEvidenceMeta;
}

export function toPayment(row: PaymentRow, saleId: string | null, adjustments: PaymentAdjustment[] = []): Payment {
  // The internal evidence pointer stays on the server; the view builds its private URL separately.
  // `adjustments` are read from their insert-only table, not from older `details` copies.
  const { evidence: _evidence, adjustments: _detailsAdjustments, ...details } = (row.details ?? {}) as Record<string, unknown>;
  void _evidence; void _detailsAdjustments;
  return {
    adjustments, history: [], evidenceFileName: null,
    ...details,
    id: row.id, contractId: row.contract?.id, customerId: row.customer?.id, saleId, purpose: row.purpose, amountCentavos: int64ToCentavos(row.amountCentavos),
    method: row.method, paidDate: row.paidDate, ...(row.countedDate ? { countedDate: row.countedDate } : {}), referenceNo: row.referenceNo, documentNo: row.documentNo,
    status: row.status, submittedBy: row.submittedBy?.id ?? "", submittedAt: row.submittedAt, verifiedBy: row.verifiedBy?.id ?? null, verifiedAt: row.verifiedAt,
    verifiedDate: row.verifiedDate, decisionReason: row.decisionReason,
  } as unknown as Payment;
}

type PaymentAdjustmentRow = { id: string; payment: Ref; kind: string; amountCentavos: string; date: string; reason: string; actor: Ref };
const PAYMENT_ADJUSTMENT_FIELDS = "id payment { id } kind amountCentavos date reason actor { id }";
const toPaymentAdjustment = (row: PaymentAdjustmentRow): PaymentAdjustment => ({
  id: row.id, kind: row.kind === "refund" || row.kind === "transfer_out" ? row.kind : "reversal", amountCentavos: int64ToCentavos(row.amountCentavos), date: row.date, reason: row.reason, actorId: row.actor?.id ?? "",
});

/** Reversals and refunds grouped by payment; one query for a list, one for a single payment. */
export async function loadPaymentAdjustments(paymentIds?: readonly string[]): Promise<Map<string, PaymentAdjustment[]>> {
  const rows = await listAll<PaymentAdjustmentRow>("paymentAdjustments", PAYMENT_ADJUSTMENT_FIELDS, { orderBy: "[{ createdAt: ASC }, { id: ASC }]" });
  const grouped = new Map<string, PaymentAdjustment[]>();
  for (const row of rows) {
    const paymentId = row.payment?.id;
    if (!paymentId || (paymentIds && !paymentIds.includes(paymentId))) continue;
    grouped.set(paymentId, [...(grouped.get(paymentId) ?? []), toPaymentAdjustment(row)]);
  }
  return grouped;
}

export async function loadPayment(id: string): Promise<Payment | null> {
  const result = await dbRead<{ payment: PaymentRow | null }>(`query($id: UUID!) { payment(id: $id) { ${PAYMENT_FIELDS} } }`, { id });
  if (!result.payment) return null;
  const sale = await loadSaleForContract(result.payment.contract!.id);
  const adjustments = (await loadPaymentAdjustments([id])).get(id) ?? [];
  return toPayment(result.payment, sale?.sale.id ?? null, adjustments);
}

export async function loadPaymentsOfContract(contractId: string, saleId: string | null): Promise<Payment[]> {
  const rows = await listAll<PaymentRow>("payments", PAYMENT_FIELDS, { where: "{ contract: { id: { eq: $c } } }", orderBy: "[{ submittedAt: ASC }, { id: ASC }]", variableDefinitions: "$c: UUID!", variables: { c: contractId } });
  const adjustments = await loadPaymentAdjustments(rows.map((row) => row.id));
  return rows.map((row) => toPayment(row, saleId, adjustments.get(row.id) ?? []));
}

// ---------------------------------------------------------------- sales
export type SaleRow = {
  id: string; productCode: string; branchId: string; valueCentavos: string; recordedDate: string; status: string; approvedAt: string | null; confirmedDate: string | null; financialHold: boolean;
  details: Json | null; contract: Ref; customer: Ref; sellerMember: Ref; referrerMember: Ref; approvedBy: Ref;
};
export const SALE_FIELDS = "id productCode branchId valueCentavos recordedDate status approvedAt confirmedDate financialHold details contract { id } customer { id } sellerMember { id } referrerMember { id } approvedBy { id }";
type AdjustmentRow = { id: string; date: string; amountCentavos: string; kind: string; reason: string; actor: Ref };

export function toSale(row: SaleRow, adjustments: AdjustmentRow[]): Sale {
  return {
    team: [],
    ...(row.details ?? {}),
    id: row.id, contractId: row.contract?.id, customerId: row.customer?.id, productCode: row.productCode, branchId: row.branchId, valueCentavos: int64ToCentavos(row.valueCentavos),
    recordedDate: row.recordedDate, approval: row.approvedAt && row.approvedBy ? { approvedAt: row.approvedAt, approvedBy: row.approvedBy.id } : null,
    sellerMemberId: row.sellerMember?.id ?? null, referrerMemberId: row.referrerMember?.id ?? null, status: row.status, confirmedDate: row.confirmedDate,
    financialHold: row.financialHold,
    adjustments: adjustments.map((item) => ({ id: item.id, date: item.date, amountCentavos: int64ToCentavos(item.amountCentavos), kind: item.kind, reason: item.reason, actorId: item.actor?.id ?? "" })),
  } as unknown as Sale;
}

async function adjustmentsOf(saleId: string): Promise<AdjustmentRow[]> {
  return listAll<AdjustmentRow>("saleAdjustments", "id date amountCentavos kind reason actor { id }", { where: "{ sale: { id: { eq: $s } } }", orderBy: "[{ createdAt: ASC }, { id: ASC }]", variableDefinitions: "$s: UUID!", variables: { s: saleId } });
}

export async function loadSale(id: string): Promise<Sale | null> {
  const result = await dbRead<{ sale: SaleRow | null }>(`query($id: UUID!) { sale(id: $id) { ${SALE_FIELDS} } }`, { id });
  return result.sale ? toSale(result.sale, await adjustmentsOf(result.sale.id)) : null;
}

export async function loadSaleForContract(contractId: string): Promise<{ sale: Sale } | null> {
  const result = await dbRead<{ sales: SaleRow[] }>(`query($c: UUID!) { sales(where: { contract: { id: { eq: $c } } }, limit: 1) { ${SALE_FIELDS} } }`, { c: contractId });
  const row = result.sales[0];
  return row ? { sale: toSale(row, await adjustmentsOf(row.id)) } : null;
}

export async function loadContractsOfCustomer(customerId: string): Promise<Contract[]> {
  const rows = await listAll<ContractRow>("contracts", CONTRACT_FIELDS, { where: "{ customer: { id: { eq: $c } } }", variableDefinitions: "$c: UUID!", variables: { c: customerId } });
  return rows.map(toContract);
}

/** Every contract of the given customers in one read, grouped by customer id (the customers list row menu). */
export async function loadContractsOfCustomers(customerIds: readonly string[]): Promise<Map<string, Contract[]>> {
  const byCustomer = new Map<string, Contract[]>();
  if (customerIds.length === 0) return byCustomer;
  const rows = await listAll<ContractRow>("contracts", CONTRACT_FIELDS, { where: "{ customer: { id: { in: $c } } }", variableDefinitions: "$c: [UUID!]!", variables: { c: [...customerIds] } });
  for (const contract of rows.map(toContract)) {
    const list = byCustomer.get(contract.customerId);
    if (list) list.push(contract);
    else byCustomer.set(contract.customerId, [contract]);
  }
  return byCustomer;
}

export async function loadVerifiedPayments(): Promise<Payment[]> {
  const rows = await listAll<PaymentRow>("payments", PAYMENT_FIELDS, { where: `{ status: { eq: "verified" } }` });
  const adjustments = await loadPaymentAdjustments(rows.map((row) => row.id));
  return rows.map((row) => toPayment(row, null, adjustments.get(row.id) ?? []));
}

/** Payments whose reference or document number starts with a prefix (used to find the next free number). */
export async function loadNumbersWithPrefix(prefix: string): Promise<Array<{ referenceNo: string | null; documentNo: string | null }>> {
  return listAll("payments", "referenceNo documentNo", { where: "{ _or: [{ referenceNo: { startsWith: $p } }, { documentNo: { startsWith: $p } }] }", variableDefinitions: "$p: String!", variables: { p: prefix } });
}

/** Payments that already hold this exact number as a reference or a document number. */
export async function loadNumberHolders(number: string): Promise<Array<{ id: string; referenceNo: string | null; documentNo: string | null }>> {
  const result = await dbRead<{ payments: Array<{ id: string; referenceNo: string | null; documentNo: string | null }> }>(
    `query($n: String!) { payments(where: { _or: [{ referenceNo: { eq: $n } }, { documentNo: { eq: $n } }] }) { id referenceNo documentNo } }`, { n: number });
  return result.payments;
}

// ---------------------------------------------------------------- members (full record)
type FullMemberRow = { id: string; displayName: string; designation: string; branchId: string; status: string; teamName: string | null; referralCode: string | null; aaNumber: string | null; clawbackAddendumSignedDate: string | null; contractStartDate: string | null; details: Json | null; parent: Ref };

/** Complete member records as the screens expect them. Record scope uses the lighter `loadScopeMembers`. */
export async function loadMembersFull(): Promise<OrgMember[]> {
  const rows = await listAll<FullMemberRow>("members", "id displayName designation branchId status teamName referralCode aaNumber clawbackAddendumSignedDate contractStartDate details parent { id }");
  return rows.map((row) => ({
    ...(row.details ?? {}), id: row.id, displayName: row.displayName, designation: row.designation, branchId: row.branchId, status: row.status, parentId: row.parent?.id ?? null,
    teamName: row.teamName, referralCode: row.referralCode, aaNumber: row.aaNumber, clawbackAddendumSignedDate: row.clawbackAddendumSignedDate ?? null,
    contractStartDate: row.contractStartDate ?? null,
  })) as unknown as OrgMember[];
}

// ---------------------------------------------------------------- memberships and Stay Points (F7)
export type MembershipRow = {
  id: string; productCode: string; status: string; activationDate: string | null; fullSettlementDate: string | null; lateReview?: unknown; cardState?: unknown;
  cardClaimDate: string | null; cardClaimKind: string | null; validityEndDate: string | null; deemedPadDate: string | null; cardId: string | null; raNumber: string | null;
  financialHold: boolean; restoredFromHoldOn: string | null; transferDate: string | null;
  cardServices: unknown; history: unknown; details: Json | null; version: number; customer: Ref; contract: Ref; createdAt: string;
};
export const MEMBERSHIP_FIELDS = "id productCode status activationDate fullSettlementDate cardClaimDate cardClaimKind validityEndDate deemedPadDate cardId raNumber financialHold restoredFromHoldOn transferDate cardServices history details lateReview cardState version customer { id } contract { id } createdAt";

export function toMembership(row: MembershipRow): Membership {
  return {
    ...(row.details ?? {}),
    id: row.id, customerId: row.customer?.id ?? "", contractId: row.contract?.id ?? "",
    productCode: row.productCode as Membership["productCode"], status: row.status as Membership["status"],
    activationDate: row.activationDate, fullSettlementDate: row.fullSettlementDate, lateReview: (row.lateReview as Membership["lateReview"]) ?? null, cardState: (row.cardState as Membership["cardState"]) ?? null,
    cardClaimDate: row.cardClaimDate, ...(row.cardClaimKind ? { cardClaimKind: row.cardClaimKind as "actual" | "deemed" } : {}),
    validityEndDate: row.validityEndDate, ...(row.deemedPadDate ? { deemedPadDate: row.deemedPadDate } : {}),
    cardId: row.cardId, raNumber: row.raNumber,
    financialHold: row.financialHold,
    ...(row.restoredFromHoldOn ? { restoredFromHoldOn: row.restoredFromHoldOn } : {}),
    ...(row.transferDate ? { transferDate: row.transferDate } : {}),
    ...(row.cardServices ? { cardServices: row.cardServices as Membership["cardServices"] } : {}),
    createdAt: row.createdAt, version: row.version,
    history: (row.history as unknown as Membership["history"]) ?? [],
  } as Membership;
}

export async function loadMemberships(): Promise<Membership[]> {
  return (await listAll<MembershipRow>("memberships", MEMBERSHIP_FIELDS)).map(toMembership);
}

export async function loadMembership(id: string): Promise<Membership | null> {
  const result = await dbRead<{ membership: MembershipRow | null }>(`query($id: UUID!) { membership(id: $id) { ${MEMBERSHIP_FIELDS} } }`, { id });
  return result.membership ? toMembership(result.membership) : null;
}

export async function loadMembershipForContract(contractId: string): Promise<Membership | null> {
  const result = await dbRead<{ memberships: MembershipRow[] }>(`query($c: UUID!) { memberships(where: { contract: { id: { eq: $c } } }, limit: 1) { ${MEMBERSHIP_FIELDS} } }`, { c: contractId });
  return result.memberships[0] ? toMembership(result.memberships[0]) : null;
}

type ResortSpendRow = {
  id: string; date: string; grossCentavos: string; excludedCentavos: string | null; amountCentavos: string; status: string;
  verificationRef: string | null; holder: string | null; description: string | null; approvedDate: string | null;
  refunds: unknown; version: number; details: Json | null; membership: Ref; venue: Ref; enteredBy: Ref; approvedBy: Ref;
};
export const RESORT_SPEND_FIELDS = "id date grossCentavos excludedCentavos amountCentavos status verificationRef holder description approvedDate refunds version details membership { id } venue { id } enteredBy { id } approvedBy { id }";

function toResortSpend(row: ResortSpendRow): ResortSpend {
  return {
    ...(row.details ?? {}), id: row.id, version: row.version, membershipId: row.membership?.id ?? "", date: row.date,
    amountCentavos: int64ToCentavos(row.amountCentavos), grossCentavos: int64ToCentavos(row.grossCentavos),
    excludedCentavos: int64ToCentavos(row.excludedCentavos ?? "0"),
    status: row.status as ResortSpend["status"], verificationRef: row.verificationRef,
    venueId: row.venue?.id ?? undefined, holder: (row.holder as ResortSpend["holder"]) ?? undefined,
    description: row.description ?? "", enteredBy: row.enteredBy?.id ?? undefined, approvedBy: row.approvedBy?.id ?? undefined,
    approvedDate: row.approvedDate ?? undefined,
  } as ResortSpend;
}

/** The membership's resort bills and their dated refunds (doc 09 §11–13). */
export async function loadMembershipSpends(membershipId: string): Promise<{ spends: ResortSpend[]; refunds: SpendRefund[] }> {
  const rows = await listAll<ResortSpendRow>("resortSpends", RESORT_SPEND_FIELDS, { where: "{ membership: { id: { eq: $m } } }", variableDefinitions: "$m: UUID!", variables: { m: membershipId } });
  return {
    spends: rows.map(toResortSpend),
    refunds: rows.flatMap((row) => (row.refunds as unknown as SpendRefund[] | null) ?? []),
  };
}

type WaiverRow = { id: string; tranche: number; date: string; ground: string; supportingReference: string; requestedBy: Ref; decision: unknown; membership: Ref };
export const WAIVER_FIELDS = "id tranche date ground supportingReference requestedBy { id } decision membership { id }";

export async function loadWaiversOfMembership(membershipId: string): Promise<WaiverRequest[]> {
  const rows = await listAll<WaiverRow>("stayPointsWaivers", WAIVER_FIELDS, { where: "{ membership: { id: { eq: $m } } }", variableDefinitions: "$m: UUID!", variables: { m: membershipId } });
  return rows.map(toWaiver);
}

function toWaiver(row: WaiverRow): WaiverRequest {
  return {
    id: row.id, membershipId: row.membership?.id ?? "", tranche: row.tranche, date: row.date,
    ground: row.ground as WaiverRequest["ground"], supportingReference: row.supportingReference,
    requestedBy: row.requestedBy?.id ?? "", decision: (row.decision as WaiverRequest["decision"]) ?? undefined,
  };
}

type LedgerEntryRow = { tranche: number; bucket: string; type: string; points: number; date: string; reference: string | null; actor: Ref; membership: Ref };
export const LEDGER_ENTRY_FIELDS = "tranche bucket type points date reference actor { id } membership { id }";

/** The insert-only Annual Welcome Gift ledger entries of one membership (doc 09 §15.2). */
export async function loadLedgerEntries(membershipId: string): Promise<GiftLedgerEntry[]> {
  // The composite-key table has no id column, so the read orders by business date.
  const rows = await listAll<LedgerEntryRow>("stayPointsLedgerEntries", LEDGER_ENTRY_FIELDS, { where: "{ membership: { id: { eq: $m } } }", orderBy: "[{ date: ASC }]", variableDefinitions: "$m: UUID!", variables: { m: membershipId } });
  return rows.map(toLedgerEntry);
}

function toLedgerEntry(row: LedgerEntryRow): GiftLedgerEntry {
  return {
    membershipId: row.membership?.id ?? "", vipNumber: "", tranche: row.tranche,
    bucket: row.bucket as PointsBucket, type: (row.type.startsWith("correction:") ? "correction" : row.type) as GiftLedgerEntry["type"], points: row.points, date: row.date,
    reference: row.reference, actorId: row.actor?.id ?? "system",
  };
}

type MovementDbRow = { tranche: number; bucket: string; type: string; points: number; date: string; booking: { id: string; status: string; checkIn: string; checkOut: string; roomName: string; reference: string; customer: { id: string } } };
const MOVEMENT_FIELDS = "tranche bucket type points date booking { id status checkIn checkOut roomName reference customer { id } }";

function toMovement(row: MovementDbRow): MovementRow {
  const { id, customer, ...booking } = row.booking;
  return {
    bookingId: id, tranche: row.tranche, bucket: row.bucket as PointsBucket, type: row.type as MovementRow["type"], points: row.points, date: row.date,
    booking: { ...booking, status: booking.status as MovementRow["booking"]["status"], customerId: customer.id },
  };
}

/** Every points movement of the stays booked with one card (doc 10 section 13). */
export async function loadMovements(membershipId: string): Promise<MovementRow[]> {
  const rows = await listAll<MovementDbRow>("stayPointsMovements", MOVEMENT_FIELDS, { where: "{ membership: { id: { eq: $m } } }", orderBy: "[{ createdAt: ASC }, { tranche: ASC }, { bucket: ASC }, { type: ASC }]", variableDefinitions: "$m: UUID!", variables: { m: membershipId } });
  return rows.map(toMovement);
}

/** SQL Connect returns at most 100 rows of a nested list and drops the rest silently, so a full list is read again in pages. */
const NESTED_LIMIT = 100;

/**
 * One membership with its contract, bills, waivers, ledger entries and card level in a single read, for the member portal.
 * `places` is the venue name of each bill.
 */
export async function loadMembershipRecord(membershipId: string, productCode: string) {
  type SpendWithPlace = ResortSpendRow & { venue: { id: string; name: string } | null };
  type ReceiptRow = { id: string; customer: { id: string }; venue: { name: string } | null; date: string; grossCentavos: string; receiptNumber: string; status: string; declineReason: string | null; decidedAt: string | null };
  // SQL Connect refuses the same relation twice in one selection, so the venue is widened in place.
  const spendFields = RESORT_SPEND_FIELDS.replace("venue { id }", "venue { id name }");
  const result = await dbRead<{
    membership: { contract: ContractRow | null; bills: SpendWithPlace[]; waivers: WaiverRow[]; entries: LedgerEntryRow[]; movements: MovementDbRow[]; receipts: ReceiptRow[] } | null;
    usage: Array<{ id: string; kind: string; status: string; date: string; createdAt: string; data: unknown }>;
    products: Array<{ tierLevel: { name: string; colorKey: string } | null }>;
  }>(
    `query($m: UUID!, $ref: String!, $code: String!) {
      usage: vipRecords(where: { membershipRef: { eq: $ref }, kind: { in: ["stay", "slip"] } }, limit: ${NESTED_LIMIT}) { id kind status date createdAt data }
      membership(id: $m) {
        contract { ${CONTRACT_FIELDS} }
        bills: resortSpends_on_membership(orderBy: [{ id: ASC }], limit: ${NESTED_LIMIT}) { ${spendFields} }
        waivers: stayPointsWaivers_on_membership(orderBy: [{ id: ASC }], limit: ${NESTED_LIMIT}) { ${WAIVER_FIELDS} }
        entries: stayPointsLedgerEntries_on_membership(orderBy: [{ date: ASC }], limit: ${NESTED_LIMIT}) { ${LEDGER_ENTRY_FIELDS} }
        movements: stayPointsMovements_on_membership(orderBy: [{ createdAt: ASC }], limit: ${NESTED_LIMIT}) { ${MOVEMENT_FIELDS} }
        receipts: portalReceipts_on_membership(where: { status: { in: ["sent", "declined"] } }, orderBy: [{ createdAt: DESC }], limit: 50) { id customer { id } venue { name } date grossCentavos receiptNumber status declineReason decidedAt }
      }
      products(where: { code: { eq: $code } }, limit: 1) { tierLevel { name colorKey } }
    }`,
    { m: membershipId, ref: membershipId, code: productCode },
  );
  const row = result.membership;
  const all = <T>(field: string, selection: string, first: T[], orderBy?: string): Promise<T[]> | T[] => (first.length < NESTED_LIMIT ? first
    : listAll<T>(field, selection, { where: "{ membership: { id: { eq: $m } } }", orderBy, variableDefinitions: "$m: UUID!", variables: { m: membershipId } }));
  const [bills, waivers, entries, movements] = await Promise.all([
    all("resortSpends", spendFields, row?.bills ?? []),
    all("stayPointsWaivers", WAIVER_FIELDS, row?.waivers ?? []),
    all("stayPointsLedgerEntries", LEDGER_ENTRY_FIELDS, row?.entries ?? [], "[{ tranche: ASC }, { bucket: ASC }, { type: ASC }]"),
    (row?.movements.length ?? 0) < NESTED_LIMIT ? (row?.movements ?? []).map(toMovement) : loadMovements(membershipId),
  ]);
  return {
    contract: row?.contract ? toContract(row.contract) : null,
    tier: result.products[0]?.tierLevel ?? null,
    spends: bills.map(toResortSpend),
    refunds: bills.flatMap((bill) => (bill.refunds as unknown as SpendRefund[] | null) ?? []),
    places: Object.fromEntries(bills.flatMap((bill) => (bill.venue ? [[bill.id, bill.venue.name]] : []))) as Record<string, string>,
    waivers: waivers.map(toWaiver),
    persisted: entries.map(toLedgerEntry),
    // Hotel stays and counter slips; the member's own bookings are in `movements`.
    movement: movementFrom(result.usage.filter((item) => item.kind === "stay"), result.usage.filter((item) => item.kind === "slip")),
    movements,
    desk: result.usage,
    receipts: (row?.receipts ?? []).map((receipt) => ({
      id: receipt.id, customerId: receipt.customer.id, place: receipt.venue?.name ?? null, date: receipt.date, number: receipt.receiptNumber,
      grossCentavos: int64ToCentavos(receipt.grossCentavos), status: receipt.status, reason: receipt.declineReason as ReceiptDeclineReason | null, decidedAt: receipt.decidedAt,
    })),
  };
}

// ---------------------------------------------------------------- commissions (F6)
type CommissionRow = {
  id: string; product: string; role: string; stage: string; recipientName: string; recipientDesignation: string;
  basisCentavos: string; percentBp: number; rateEffectiveFrom: string | null; rateSource: string | null; rateIssuedOn: string | null; amountCentavos: string; releaseDate: string | null; status: string;
  approvedAt: string | null; holdTrigger: string | null; holdReason: string | null; releaseRestorable: boolean | null; rereleaseAfter: string | null;
  payoutReference: string | null; payoutMethod: string | null; payoutDate: string | null; payoutCountedDate: string | null;
  payoutInitiatedAt: string | null; payoutConfirmedAt: string | null; payoutEvidenceFileName: string | null;
  payoutEvidence?: Json | null; voidedPayouts: Json | null; history: Json | null;
  sale: Ref; igpSale: Ref; contract: Ref; recipientMember: Ref; approvedBy: Ref; payoutProcessedBy: Ref;
};
export const COMMISSION_FIELDS = [
  "id product role stage recipientName recipientDesignation basisCentavos percentBp rateEffectiveFrom rateSource rateIssuedOn amountCentavos releaseDate status approvedAt",
  "holdTrigger holdReason releaseRestorable rereleaseAfter payoutReference payoutMethod payoutDate payoutCountedDate",
  "payoutInitiatedAt payoutConfirmedAt payoutEvidenceFileName voidedPayouts history",
  "sale { id } igpSale { id } contract { id } recipientMember { id } approvedBy { id } payoutProcessedBy { id }",
].join(" ");

export function toCommission(row: CommissionRow, options: { fullEvidence?: boolean } = {}): Commission {
  const previousPayouts = (row.voidedPayouts as unknown as Commission["previousPayouts"]) ?? [];
  return {
    id: row.id, saleId: row.sale?.id ?? row.igpSale?.id ?? "", contractId: row.contract?.id ?? "",
    recipientMemberId: row.recipientMember?.id ?? "", recipientName: row.recipientName, recipientDesignation: row.recipientDesignation,
    basisCentavos: int64ToCentavos(row.basisCentavos), percentBp: row.percentBp, rateEffectiveFrom: row.rateEffectiveFrom, rateSource: row.rateSource as Commission["rateSource"], rateIssuedOn: row.rateIssuedOn ?? undefined, amountCentavos: int64ToCentavos(row.amountCentavos),
    product: row.product as Commission["product"], role: row.role as Commission["role"], stage: row.stage as Commission["stage"],
    ...(row.releaseDate ? { releaseDate: row.releaseDate } : {}),
    status: row.status as Commission["status"], approvedBy: row.approvedBy?.id ?? "", approvedAt: row.approvedAt ?? "",
    holdTrigger: (row.holdTrigger as Commission["holdTrigger"]) ?? undefined, holdReason: row.holdReason,
    ...(row.releaseRestorable ? { releaseRestorable: true } : {}), ...(row.rereleaseAfter ? { rereleaseAfter: row.rereleaseAfter } : {}),
    payout: row.payoutReference && row.payoutDate ? {
      reference: row.payoutReference, method: row.payoutMethod, payoutDate: row.payoutDate,
      ...(row.payoutCountedDate ? { countedDate: row.payoutCountedDate } : {}),
      processedBy: row.payoutProcessedBy?.id ?? "", initiatedAt: row.payoutInitiatedAt ?? "", confirmedAt: row.payoutConfirmedAt,
      evidenceFileName: row.payoutEvidenceFileName,
      evidenceFileDataUrl: options.fullEvidence ? ((row.payoutEvidence as { dataUrl?: string | null } | null)?.dataUrl ?? null) : null,
    } : null,
    // Lists carry only the voided payout history, not proof bytes; the open detail loads the full row.
    previousPayouts: options.fullEvidence ? previousPayouts : previousPayouts.map((payout) => ({ ...payout, evidenceFileDataUrl: null })),
    history: (row.history as unknown as Commission["history"]) ?? [],
  };
}

/** Database columns for one commission row; domain extras travel in the mapped columns above. */
export function commissionColumns(commission: Commission) {
  return {
    saleId: commission.product === "IGP" ? undefined : commission.saleId,
    igpSaleId: commission.product === "IGP" ? commission.saleId : undefined,
    contractId: commission.product === "IGP" ? undefined : commission.contractId,
    recipientMemberId: commission.recipientMemberId,
    recipientName: commission.recipientName,
    recipientDesignation: commission.recipientDesignation,
    product: commission.product, role: commission.role, stage: commission.stage,
    basisCentavos: centavosToInt64(commission.basisCentavos), percentBp: commission.percentBp, amountCentavos: centavosToInt64(commission.amountCentavos),
    releaseDate: commission.releaseDate ?? null,
    rateEffectiveFrom: commission.rateEffectiveFrom ?? null,
    rateSource: commission.rateSource ?? null,
    rateIssuedOn: commission.rateIssuedOn ?? null,
    status: commission.status,
    approvedById: commission.approvedBy || undefined,
    approvedAt: commission.approvedAt || null,
    holdTrigger: commission.holdTrigger ?? null,
    holdReason: commission.holdReason ?? null,
    releaseRestorable: Boolean(commission.releaseRestorable),
    rereleaseAfter: commission.rereleaseAfter ?? null,
    payoutReference: commission.payout?.reference ?? null,
    payoutMethod: commission.payout?.method ?? null,
    payoutDate: commission.payout?.payoutDate ?? null,
    payoutCountedDate: commission.payout?.countedDate ?? null,
    payoutProcessedById: commission.payout?.processedBy || undefined,
    payoutInitiatedAt: commission.payout?.initiatedAt ?? null,
    payoutConfirmedAt: commission.payout?.confirmedAt ?? null,
    payoutEvidenceFileName: commission.payout?.evidenceFileName ?? null,
    payoutEvidence: commission.payout?.evidenceFileDataUrl ? { dataUrl: commission.payout.evidenceFileDataUrl } : null,
    voidedPayouts: commission.previousPayouts ?? [],
    history: commission.history ?? [],
  };
}

export async function loadCommission(id: string): Promise<Commission | null> {
  const result = await dbRead<{ commission: CommissionRow | null }>(`query($id: UUID!) { commission(id: $id) { ${COMMISSION_FIELDS} payoutEvidence } }`, { id });
  return result.commission ? toCommission(result.commission, { fullEvidence: true }) : null;
}

/** Payout proof bytes load only for the open detail panel; lists never carry them (review 2026-12-10). */
export async function loadCommissionPayoutEvidence(id: string): Promise<{ recipientMemberId: string; dataUrl: string | null; fileName: string | null } | null> {
  const result = await dbRead<{ commission: { recipientMember?: Ref; payoutEvidence?: Json | null; payoutEvidenceFileName: string | null } | null }>(
    `query($id: UUID!) { commission(id: $id) { recipientMember { id } payoutEvidence payoutEvidenceFileName } }`,
    { id },
  );
  if (!result.commission) return null;
  return {
    recipientMemberId: result.commission.recipientMember?.id ?? "",
    dataUrl: (result.commission.payoutEvidence as { dataUrl?: string | null } | null)?.dataUrl ?? null,
    fileName: result.commission.payoutEvidenceFileName,
  };
}

export async function loadCommissionsOfSale(saleId: string): Promise<Commission[]> {
  const [vip, igp] = await Promise.all([
    listAll<CommissionRow>("commissions", COMMISSION_FIELDS, { where: "{ sale: { id: { eq: $s } } }", variableDefinitions: "$s: UUID!", variables: { s: saleId } }),
    listAll<CommissionRow>("commissions", COMMISSION_FIELDS, { where: "{ igpSale: { id: { eq: $s } } }", variableDefinitions: "$s: UUID!", variables: { s: saleId } }),
  ]);
  return [...vip, ...igp].map((row) => toCommission(row));
}

export async function loadCommissions(): Promise<Commission[]> {
  return (await listAll<CommissionRow>("commissions", COMMISSION_FIELDS)).map((row) => toCommission(row));
}

type RateSettingRow = { id: string; product: string; role: string; rateBp: number; version: number | null; member: Ref };
export async function loadCommissionRateSettings(): Promise<CommissionRateSetting[]> {
  // The composite-key table has no id column, so the read orders by its updatedAt column instead.
  const rows = await listAll<RateSettingRow>("commissionRateSettings", "member { id } product role rateBp version", { orderBy: "[{ updatedAt: ASC }]" });
  return rows.map((row) => ({
    memberId: row.member?.id ?? "", product: row.product as "VIP" | "IGP", role: row.role as "DSC" | "DRI",
    rateBp: row.rateBp, ...(row.version != null ? { version: row.version } : {}),
  }));
}

type RatePeriodRow = { id: string; product: string; designation: string; role: string; rateBp: number; effectiveFrom: string; effectiveUntil: string | null; version: number };
export async function loadCommissionRatePeriods(): Promise<CommissionRatePeriod[]> {
  const rows = await listAll<RatePeriodRow>("commissionRatePeriods", "id product designation role rateBp effectiveFrom effectiveUntil version", { orderBy: "[{ effectiveFrom: ASC }]" });
  return rows.map((row) => ({
    id: row.id, product: row.product as CommissionRatePeriod["product"], designation: row.designation as CommissionRatePeriod["designation"],
    role: row.role as CommissionRatePeriod["role"], rateBp: row.rateBp, effectiveFrom: row.effectiveFrom,
    effectiveUntil: row.effectiveUntil ?? null, version: row.version,
  }));
}

/** Member positions used to resolve the dated rate schedule at issuance. */
export async function loadMemberDesignations(): Promise<Map<string, Designation>> {
  const rows = await listAll<{ id: string; designation: string }>("members", "id designation");
  return new Map(rows.map((row) => [row.id, row.designation as Designation]));
}

type ClawbackRow = {
  id: string; trigger: string; raisedDate: string; amountCentavos: string; refundDueCentavos: string | null;
  recoveries: CommissionClawback["recoveries"] | null; writeOff: CommissionClawback["writeOff"] | null; refundPaid: CommissionClawback["refundPaid"] | null; version: number;
  commission: Ref; sale: Ref; igpSale: Ref; recipientMember: Ref;
};
export const CLAWBACK_FIELDS = "id trigger raisedDate amountCentavos refundDueCentavos recoveries writeOff refundPaid version commission { id } sale { id } igpSale { id } recipientMember { id }";

export function toClawback(row: ClawbackRow): CommissionClawback {
  return {
    id: row.id, commissionId: row.commission?.id ?? "", saleId: row.sale?.id ?? row.igpSale?.id ?? "",
    recipientMemberId: row.recipientMember?.id ?? "", trigger: row.trigger as CommissionClawback["trigger"],
    raisedDate: row.raisedDate, amountCentavos: int64ToCentavos(row.amountCentavos),
    recoveries: row.recoveries ?? [], writeOff: row.writeOff ?? null, version: row.version,
    ...(row.refundDueCentavos != null ? { refundDueCentavos: int64ToCentavos(row.refundDueCentavos) } : {}),
    ...(row.refundPaid ? { refundPaid: row.refundPaid } : {}),
  };
}

export async function loadClawback(id: string): Promise<CommissionClawback | null> {
  const result = await dbRead<{ commissionClawback: ClawbackRow | null }>(`query($id: UUID!) { commissionClawback(id: $id) { ${CLAWBACK_FIELDS} } }`, { id });
  return result.commissionClawback ? toClawback(result.commissionClawback) : null;
}

export async function loadCommissionClawbacks(): Promise<CommissionClawback[]> {
  return (await listAll<ClawbackRow>("commissionClawbacks", CLAWBACK_FIELDS)).map(toClawback);
}

export async function loadClawbacksOfMember(memberId: string): Promise<CommissionClawback[]> {
  const rows = await listAll<ClawbackRow>("commissionClawbacks", CLAWBACK_FIELDS, { where: "{ recipientMember: { id: { eq: $m } } }", variableDefinitions: "$m: UUID!", variables: { m: memberId } });
  return rows.map(toClawback);
}

type PayoutListRow = {
  id: string; month: string; entries: CommissionPayoutList["entries"]; approvedCommissionIds: Json | null; offsets: Json | null;
  preparedBy: Ref; preparedAt: string; approvedBy: Ref; approvedAt: string | null;
};
function toPayoutList(row: PayoutListRow): CommissionPayoutList {
  return {
    id: row.id, month: row.month, entries: row.entries ?? [],
    preparedBy: row.preparedBy?.id ?? "", preparedAt: row.preparedAt,
    approvedBy: row.approvedBy?.id ?? null, approvedAt: row.approvedAt,
    ...(row.approvedCommissionIds ? { approvedCommissionIds: row.approvedCommissionIds as unknown as string[] } : {}),
    ...(row.offsets ? { offsets: row.offsets as unknown as NonNullable<CommissionPayoutList["offsets"]> } : {}),
  };
}

export async function loadCommissionPayoutLists(): Promise<CommissionPayoutList[]> {
  const rows = await listAll<PayoutListRow>("commissionPayoutLists", "id month entries approvedCommissionIds offsets preparedBy { id } preparedAt approvedBy { id } approvedAt");
  return rows.map(toPayoutList);
}

export async function loadCommissionPayoutList(id: string): Promise<CommissionPayoutList | null> {
  const result = await dbRead<{ commissionPayoutList: PayoutListRow | null }>(`query($id: UUID!) { commissionPayoutList(id: $id) { id month entries approvedCommissionIds offsets preparedBy { id } preparedAt approvedBy { id } approvedAt } }`, { id });
  return result.commissionPayoutList ? toPayoutList(result.commissionPayoutList) : null;
}

type AllowanceReviewRow = { id: string; month: string; result: AllowanceReview["result"]; inputs: AllowanceReviewInput | null; clawbackOffsetCentavos: string | null; reviewedBy: Ref; reviewedAt: string; member: Ref };
export async function loadAllowanceReviews(): Promise<AllowanceReview[]> {
  const rows = await listAll<AllowanceReviewRow>("allowanceReviews", "id month result inputs clawbackOffsetCentavos reviewedBy { id } reviewedAt member { id }");
  return rows.map((row) => {
    const inputs = (row.inputs ?? {}) as AllowanceReviewInput;
    return {
      ...inputs, id: row.id, month: row.month, memberId: row.member?.id ?? "",
      result: row.result, withholdBa: Boolean(inputs.withholdingReason),
      ...(row.clawbackOffsetCentavos != null ? { clawbackOffsetCentavos: int64ToCentavos(row.clawbackOffsetCentavos) } : {}),
      reviewedAt: row.reviewedAt, reviewedBy: row.reviewedBy?.id ?? "",
    } as AllowanceReview;
  });
}

// ---------------------------------------------------------------- F8: reporting and reconciliation
/** Every sale with its dated adjustments, for the reconciliation source totals (doc 11 section 26). */
export async function loadSales(): Promise<Sale[]> {
  const [rows, adjustmentRows] = await Promise.all([
    listAll<SaleRow>("sales", SALE_FIELDS),
    listAll<AdjustmentRow & { sale: Ref }>("saleAdjustments", "id date amountCentavos kind reason actor { id } sale { id }", { orderBy: "[{ createdAt: ASC }, { id: ASC }]" }),
  ]);
  const bySale = new Map<string, AdjustmentRow[]>();
  for (const row of adjustmentRows) {
    const saleId = row.sale?.id;
    if (saleId) bySale.set(saleId, [...(bySale.get(saleId) ?? []), row]);
  }
  return rows.map((row) => toSale(row, bySale.get(row.id) ?? []));
}

type VacancyRow = { id: string; holderEndDate: string; startDate: string; filledOn: string | null; filledMethod: string | null; seatMember: Ref; filledByMember: Ref };
/** Effective-dated vacant leader seats (doc 02 section 5.1.1), for the switch readiness check. */
export async function loadSeatVacancies(): Promise<SeatVacancy[]> {
  const rows = await listAll<VacancyRow>("seatVacancies", "id seatMember { id } holderEndDate startDate filledOn filledMethod filledByMember { id }");
  return rows.map((row) => ({
    id: row.id, seatMemberId: row.seatMember?.id ?? "", holderEndDate: row.holderEndDate, startDate: row.startDate,
    filledOn: row.filledOn, filledMethod: (row.filledMethod ?? null) as SeatVacancy["filledMethod"],
    filledByMemberId: row.filledByMember?.id ?? null, recordedBy: "", recordedAt: "",
  }));
}
