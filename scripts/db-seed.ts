// Seeds the local Firebase emulators with reference data and the selected accounts and records.
// Run: npm run db:seed        (true data only; the emulator must be running: npm run emulators)
// Run: npm run db:seed:sample (small sample database)
// Run: npm run db:seed:test   (small sample database on disposable test emulators)
// Safety: local mode refuses any host except localhost and any project not starting with "demo-".
import { DEV_IDENTITIES } from "@/data/seed/dev-identities";
import { CLEAN_SEED_ACCOUNT } from "@/data/seed/dev-credentials";
import { assertSeedTarget } from "@/data/seed/target-guard";
import { buildPaymentSchemes, buildProducts } from "@/data/seed/catalog";
import { buildSampleSeed } from "@/data/seed/sample";
import { sampleAuditRows } from "@/data/seed/audit-rows";
import { SAMPLE_ALLOWANCE_START } from "@/data/seed/sample-marker";
import { SHIPPED_ALLOWANCE_TERMS } from "@/modules/commissions/allowances";
import { vipMonthPrefix } from "@/modules/membership/rules";
import { buildBaselineDepartments, buildDepartments } from "@/data/seed/organization";
import { PRINT_TEMPLATES } from "@/modules/contracts/print-templates";
import { seedExperiences } from "@/modules/experiences/sample-seed";
import { activeRoles } from "@/modules/identity/active-roles";
import { seedOutlets, seedReferenceEntries } from "@/modules/settings/lists";
import { normalizePhilippineMobile } from "@/shared/utils/input-sanitizers";
import { customerCreatedOn, customerListRank } from "@/modules/customers/rules";
import { normalizedSellerEmail } from "@/server/repositories/sales-network";
import { seedTierLevels } from "@/modules/vip/tier-levels";
import { DEFAULT_IGP_GRANT_TIER_RULES } from "@/modules/igp/types";
import { centavosToInt64 } from "@/server/money";
import { getAuth } from "firebase-admin/auth";
import { getStorage } from "firebase-admin/storage";
import { getAdminApp } from "@/server/firebase-admin";

const PROJECT = process.env.FIREBASE_PROJECT_ID ?? "demo-afhomes";
const HOST = process.env.DATA_CONNECT_EMULATOR_HOST ?? "127.0.0.1:9399";
const SERVICE = process.env.DATA_CONNECT_SERVICE_ID ?? "afhomes";
const LOCATION = process.env.DATA_CONNECT_LOCATION ?? "asia-southeast1";
const args = process.argv.slice(2);
const unknown = args.filter((arg) => !["--clean", "--sample", "--test", "--dry"].includes(arg));
if (unknown.length) throw new Error(`Unsupported seed arguments: ${unknown.join(", ")}.`);
const DRY = args.includes("--dry");
const MODE = args.includes("--sample") ? "sample" : "clean";
const TEST = args.includes("--test");
const hosts = [HOST, process.env.FIREBASE_AUTH_EMULATOR_HOST, process.env.FIREBASE_STORAGE_EMULATOR_HOST];
for (const host of hosts) assertSeedTarget({ project: PROJECT, host: host ?? "" });
if (TEST && hosts.some((host, index) => !host?.endsWith(`:${[9596, 9296, 9297][index]}`))) {
  throw new Error("The test seed requires the disposable test emulators.");
}

type Json = Record<string, unknown>;
const endpoint = `http://${HOST}/v1/projects/${PROJECT}/locations/${LOCATION}/services/${SERVICE}:executeGraphql`;

async function gql(query: string, variables?: Json): Promise<Json> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer owner" },
    body: JSON.stringify({ query, variables }),
  });
  const body = (await response.json()) as { data?: Json; errors?: Array<{ message: string }> };
  if (body.errors?.length) throw new Error(body.errors.map((error) => error.message).join("; "));
  return body.data ?? {};
}

async function insert(typeName: string, table: string, data: Json): Promise<string | undefined> {
  const result = await gql(`mutation($d: ${typeName}_Data!) { ${table}_insert(data: $d) }`, { d: data });
  return (result[`${table}_insert`] as { id?: string } | undefined)?.id;
}

// Some seed timestamps are date-only strings; read them as Manila midnight (+08:00).
const ts = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00+08:00` : value ?? undefined);

const clean = (value: Json) => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Json;
const pick = (source: Json, keys: string[]) => {
  const picked: Json = {};
  const rest: Json = { ...source };
  for (const key of keys) {
    picked[key] = source[key];
    delete rest[key];
  }
  return { picked, rest };
};

/**
 * JSON snapshots in the sample seed mention sample member ids. The server carries the
 * inserted member UUIDs, so record scope must compare the same ids: rewrite them here.
 */
const mapMemberRefs = (entries: unknown) =>
  Array.isArray(entries)
    ? entries.map((entry) => {
        const row = entry as Json;
        return { ...row, memberId: memberIds.get(row.memberId as string) ?? row.memberId };
      })
    : entries;
const withMappedMembers = (rest: Json) => {
  const details = { ...rest };
  if (details.genealogy) details.genealogy = mapMemberRefs(details.genealogy);
  if (details.team) details.team = mapMemberRefs(details.team);
  if (MODE === "sample" && details.commissionRates) details.commissionRates = mapMemberRefs(details.commissionRates);
  return details;
};

const sample = MODE === "sample" ? buildSampleSeed() : null;
const identities = sample?.identities ?? DEV_IDENTITIES.filter((identity) => identity.id === "dev-super-admin");
const accounts = sample?.accounts ?? [CLEAN_SEED_ACCOUNT];
const { members = [], customers = [], contracts = [], sales = [], payments = [] } = sample ?? {};

const tierLevels = seedTierLevels();
const products = buildProducts();
const paymentSchemes = buildPaymentSchemes();
const experiences = seedExperiences();
const outlets = seedOutlets();
const referenceEntries = seedReferenceEntries();
const printTemplates = PRINT_TEMPLATES;

if (DRY) {
  console.log(JSON.stringify({ mode: MODE, project: PROJECT, service: SERVICE, location: LOCATION, userAccounts: identities.length, members: members.length, customers: customers.length, contracts: contracts.length, sales: sales.length, payments: payments.length, tierLevels: tierLevels.length, products: products.length, paymentSchemes: paymentSchemes.length, experiences: experiences.length, outlets: outlets.length, referenceEntries: referenceEntries.length, printTemplates: printTemplates.length }));
  process.exit(0);
}

const TABLES_TO_WIPE = ["vipRecord", "reconciliationEntry", "monthSwitchSignOff", "commissionClawback", "commissionPayoutList", "commission", "allowanceReview", "commissionRateSetting", "allowanceOverride", "allowanceRatePeriod", "commissionRatePeriod", "commissionRateLock", "paymentAdjustment", "closedMonth", "monthLock", "unmatchedReceipt", "igpBuyerMembership", "igpSale", "igpAccreditation", "igpUnit", "igpProject", "igpSettings", "accreditationNumber", "accreditation", "registrationApplication", "seatVacancy", "product", "paymentScheme", "tierLevel", "experience", "outlet", "referenceEntry", "printTemplate", "payment", "saleAdjustment", "sale", "stayPointsLedgerEntry", "resortSpend", "stayPointsWaiver", "stayPointsMovement", "stayNightClaim", "stayBooking", "stayWait", "tableBooking", "bookingVenue", "bookingRoom", "bookingHoliday", "portalReceipt", "portalSession", "portalAccess", "portalFamilySession", "portalFamilyAccess", "membership", "collectionFollowUp", "historyBatchRow", "historyBatch", "contract", "customer", "auditEvent", "idempotencyRecord", "roleAssignment", "accountStatusEvent", "userAccount", "staffMember", "departmentRole", "department"];
for (const table of TABLES_TO_WIPE) await gql(`mutation { ${table}_deleteMany(all: true) }`);
// Members reference themselves, so break the parent links before deleting them.
await gql(`mutation { member_updateMany(all: true, data: { parentId: null }) }`);
await gql(`mutation { member_deleteMany(all: true) }`);

// Receipt files and member app pictures live in private storage, not in the SQL tables. Clear them so a reseed is a true reset.
try {
  const bucket = getStorage(getAdminApp()).bucket(process.env.FIREBASE_STORAGE_BUCKET ?? `${PROJECT}.appspot.com`);
  const files = (await Promise.all(["payments/", "portal/", "portal-receipts/"].map(async (prefix) => (await bucket.getFiles({ prefix }))[0]))).flat();
  await Promise.all(files.map((file) => file.delete().catch(() => undefined)));
} catch (error) {
  console.warn(`Receipt files and member pictures were not cleared: ${error instanceof Error ? error.message : String(error)}`);
}

// Confirmed reference data (docs 05 and 06). It is configuration, not sample records: both seeds load it.
const tierLevelIds = new Map<string, string>();
for (const level of tierLevels) {
  const id = await insert("TierLevel", "tierLevel", { key: level.id, name: level.name, colorKey: level.colorKey, sortOrder: level.sortOrder, status: level.status });
  tierLevelIds.set(level.id, id!);
}
for (const product of products) {
  await insert("Product", "product", clean({
    code: product.code,
    name: product.name,
    tierLevelId: tierLevelIds.get(product.tierLevelId),
    priceCentavos: centavosToInt64(product.priceCentavos),
    priceStatus: product.priceStatus,
    priceNote: product.priceNote ?? undefined,
    validityYears: product.validityYears,
    earningCycles: product.earningCycles,
    vipDiscountPercent: product.vipDiscountPercent,
    lifetimePoints: product.lifetimePoints,
    pointsPerCycle: product.pointsPerCycle,
    weekdayPointsPerCycle: product.weekdayPointsPerCycle,
    weekendPointsPerCycle: product.weekendPointsPerCycle,
    minSpendPerCycleCentavos: centavosToInt64(product.minSpendPerCycleCentavos),
    supplementaryHolders: product.supplementaryHolders,
    description: product.description ?? undefined,
    benefitsSummary: product.benefitsSummary ?? undefined,
    imageUrl: product.imageUrl ?? undefined,
    imageFileName: product.imageFileName ?? undefined,
    status: product.status,
    approvalStatus: product.approvalStatus,
    publiclyListed: product.publiclyListed,
    configVersion: product.configVersion,
    effectiveDate: product.effectiveDate ?? undefined,
    changes: product.changes,
  }));
}
for (const [index, scheme] of paymentSchemes.entries()) {
  await insert("PaymentScheme", "paymentScheme", clean({
    key: scheme.id,
    label: scheme.label,
    historicalLabel: scheme.historicalLabel ?? undefined,
    category: scheme.category,
    paymentCode: scheme.paymentCode ?? undefined,
    paymentCodeByTier: scheme.paymentCodeByTier ?? undefined,
    applicableTiers: scheme.applicableTiers,
    reservationCentavos: scheme.reservationCentavos === null ? undefined : centavosToInt64(scheme.reservationCentavos),
    installmentCount: scheme.installmentCount ?? undefined,
    installmentCentavosByTier: scheme.installmentCentavosByTier,
    priceCentavosByTier: scheme.priceCentavosByTier,
    installmentCountByTier: scheme.installmentCountByTier ?? undefined,
    downPaymentBasisPoints: scheme.downPaymentBasisPoints ?? undefined,
    commercialStatus: scheme.commercialStatus,
    source: scheme.source,
    availability: scheme.availability,
    ownerHold: scheme.ownerHold ?? undefined,
    configVersion: scheme.configVersion,
    effectiveDate: scheme.effectiveDate ?? undefined,
    changes: scheme.changes,
    sortOrder: index + 1,
  }));
}

for (const experience of experiences) {
  await insert("Experience", "experience", {
    key: experience.id,
    slug: experience.slug,
    title: experience.title,
    category: experience.category,
    summary: experience.summary,
    status: experience.status,
    statusTone: experience.statusTone,
    image: experience.image,
    overview: experience.overview,
    highlights: experience.highlights,
    standard: experience.standard,
    published: experience.published,
    createdAt: experience.createdAt,
    updatedAt: experience.updatedAt,
  });
}
for (const outlet of outlets) {
  await insert("Outlet", "outlet", { key: outlet.id, name: outlet.name, type: outlet.type, status: outlet.status, sample: outlet.sample });
}
for (const entry of referenceEntries) {
  await insert("ReferenceEntry", "referenceEntry", {
    key: entry.id, list: entry.list, value: entry.value, label: entry.label, status: entry.status, sortOrder: entry.sortOrder,
  });
}
for (const [index, template] of printTemplates.entries()) {
  await insert("PrintTemplate", "printTemplate", clean({
    key: template.key, name: template.name, kind: template.kind, revision: template.revision,
    assetPath: template.assetPath ?? undefined, status: "active", sortOrder: index + 1,
  }));
}

// Property sales (IGP): settings are configuration (both seeds); projects and units are sample records.
await insert("IgpSettings", "igpSettings", {
  key: "igp", thresholdBp: 1_000,
  grantTierRules: DEFAULT_IGP_GRANT_TIER_RULES.map((rule) => ({ ...rule })),
});
// Members: parents first so every parent id exists.
const memberIds = new Map<string, string>();
const pending = [...members];
while (pending.length) {
  const ready = pending.filter((member) => !member.parentId || memberIds.has(member.parentId));
  if (!ready.length) throw new Error("Member genealogy has a cycle or a missing parent.");
  for (const member of ready) {
    const { picked, rest } = pick(member as unknown as Json, ["id", "displayName", "designation", "branchId", "parentId", "status", "teamName", "referralCode", "aaNumber", "parentHistory"]);
    const id = await insert("Member", "member", clean({
      displayName: picked.displayName,
      designation: picked.designation,
      branchId: picked.branchId,
      parentId: member.parentId ? memberIds.get(member.parentId) : undefined,
      status: picked.status,
      teamName: picked.teamName ?? undefined,
      referralCode: picked.referralCode ?? undefined,
      aaNumber: picked.aaNumber ?? undefined,
      parentHistory: picked.parentHistory ?? undefined,
      normalizedEmail: normalizedSellerEmail(member as never) ?? undefined,
      details: rest,
    }));
    memberIds.set(member.id, id!);
    pending.splice(pending.indexOf(member), 1);
  }
}

// Sample dated rate schedule and one seller-specific override.
// Both rate tables are seed-owned rows: a re-seed replaces them instead of duplicating.
if (sample) {
  for (const period of sample.ratePeriods) {
    await insert("CommissionRatePeriod", "commissionRatePeriod", {
      product: period.product, designation: period.designation, role: period.role, rateBp: period.rateBp,
      effectiveFrom: period.effectiveFrom, effectiveUntil: period.effectiveUntil, version: period.version, sample: true,
    });
  }
  // Dated position allowance rates, so sample reports show an effective date. Same figures as the shipped baseline.
  for (const [position, terms] of Object.entries(SHIPPED_ALLOWANCE_TERMS)) {
    await insert("AllowanceRatePeriod", "allowanceRatePeriod", {
      position, startMonth: SAMPLE_ALLOWANCE_START, version: 1, updatedAt: new Date().toISOString(), pbRateBp: terms.pbRateBp,
      baTarget: centavosToInt64(terms.baTarget), paTarget: centavosToInt64(terms.paTarget), pbTarget: centavosToInt64(terms.pbTarget),
      ba: centavosToInt64(terms.ba), pa: centavosToInt64(terms.pa),
    });
  }
  for (const rate of sample.commissionRateSettings) {
    await insert("CommissionRateSetting", "commissionRateSetting", {
      memberId: memberIds.get(rate.memberId), product: rate.product, role: rate.role, rateBp: rate.rateBp,
    });
  }
}

// Sign-in identities and roles. Each account also gets a Firebase Auth emulator user
// (uid = the sample identity id) and is linked to it by `firebaseUid`.
const auth = getAuth(getAdminApp());
// The emulator's Auth users are wiped completely.
const staleUids: string[] = [];
let pageToken: string | undefined;
do {
  const page = await auth.listUsers(1000, pageToken);
  for (const user of page.users) {
    staleUids.push(user.uid);
  }
  pageToken = page.pageToken;
} while (pageToken);
if (staleUids.length) {
  for (let index = 0; index < staleUids.length; index += 1000) await auth.deleteUsers(staleUids.slice(index, index + 1000));
}

const userIds = new Map<string, string>();
for (const identity of identities) {
  const account = accounts.find((row) => row.identityId === identity.id);
  if (!account) throw new Error(`No sample sign-in account for ${identity.id}.`);
  await auth.createUser({ uid: identity.id, email: account.email, password: account.password, displayName: identity.displayName });
  const id = await insert("UserAccount", "userAccount", clean({
    firebaseUid: identity.id,
    email: account.email,
    displayName: identity.displayName,
    status: identity.status === "active" ? "active" : "deactivated",
    portal: account.portal,
    memberId: identity.memberId ? memberIds.get(identity.memberId) : undefined,
  }));
  userIds.set(identity.id, id!);
  const active = new Set(activeRoles(identity));
  const assignments = identity.roleAssignments ?? identity.roles.map((role) => ({ role, status: "active" as const }));
  for (const assignment of assignments) {
    await gql(`mutation($d: RoleAssignment_Data!) { roleAssignment_insert(data: $d) }`, {
      d: { userId: id, role: assignment.role, status: assignment.status === "active" && (active.has(assignment.role) || identity.status !== "active") ? "active" : "inactive" },
    });
  }
}

// The clean seed still has one Super Admin, so give that account a complete organization row.
if (!sample) {
  const superIdentity = DEV_IDENTITIES.find((row) => row.id === "dev-super-admin")!;
  const superAccount = CLEAN_SEED_ACCOUNT;
  const departmentIds = new Map<string, string>();
  for (const department of buildBaselineDepartments()) {
    const id = await insert("Department", "department", {
      name: department.name,
      code: department.code,
      description: department.description,
      status: department.status,
    });
    departmentIds.set(department.id, id!);
  }
  const departmentId = departmentIds.get("dept-smart-system")!;
  const staffId = await insert("StaffMember", "staffMember", {
    displayName: superIdentity.displayName,
    position: "Super Administrator",
    departmentId,
    status: "active",
    email: superAccount.email,
    profile: {},
  });
  await gql(`mutation($id: UUID!, $staff: UUID!) { userAccount_update(id: $id, data: { staffId: $staff }) }`, { id: userIds.get(superIdentity.id), staff: staffId });
  await gql(`mutation($id: UUID!, $head: String!) { department_update(id: $id, data: { headStaffId: $head }) }`, { id: departmentId, head: staffId });
}

// Link the sample staff to their sign-in accounts. Departments organize staff; access comes from System/Custom roles.
if (sample) {
  const departmentIds = new Map<string, string>();
  const departments = buildDepartments();
  departments.push(...buildBaselineDepartments().filter((base) => !departments.some(({ id }) => id === base.id)));
  for (const department of departments) {
    const id = await insert("Department", "department", {
      name: department.name,
      code: department.code,
      description: department.description,
      status: department.status,
    });
    departmentIds.set(department.id, id!);
  }
  const cleanName = (displayName: string) => displayName.split(" · ")[0];
  let superStaffId: string | undefined;
  for (const spec of sample.staff) {
    const identity = identities.find((row) => row.id === spec.identityId)!;
    const account = accounts.find((row) => row.identityId === spec.identityId)!;
    const staffId = await insert("StaffMember", "staffMember", {
      displayName: cleanName(identity.displayName),
      position: spec.position,
      departmentId: departmentIds.get(spec.departmentId),
      status: "active",
      email: account.email,
      profile: {},
    });
    await gql(`mutation($id: UUID!, $staff: UUID!) { userAccount_update(id: $id, data: { staffId: $staff }) }`, { id: userIds.get(spec.identityId), staff: staffId });
    if (spec.identityId === "sample-super-orlando") superStaffId = staffId ?? undefined;
  }
  if (superStaffId) {
    await gql(`mutation($id: UUID!, $head: String!) { department_update(id: $id, data: { headStaffId: $head }) }`, { id: departmentIds.get("dept-smart-system"), head: superStaffId });
  }
  // Mirror sample AA numbers into the accreditation number ledger.
  const aaMonth = (aaNumber: string) => aaNumber.slice(3, 7);
  const aaSequence = (aaNumber: string) => Number(aaNumber.slice(7));
  for (const record of sample.accreditations) {
    const memberId = memberIds.get(record.memberId);
    if (!memberId) continue;
    const accreditationId = await insert("Accreditation", "accreditation", clean({
      memberId,
      classification: record.classification,
      adminStatus: record.adminStatus,
      originalAccreditationDate: record.originalAccreditationDate ?? undefined,
      effectiveDate: record.effectiveDate ?? undefined,
      expiryDate: record.expiryDate ?? undefined,
      aaNumber: record.aaNumber ?? undefined,
      suspensionEffectiveDate: record.suspensionEffectiveDate ?? undefined,
      endDate: record.endDate ?? undefined,
      history: record.history,
    }));
    if (record.aaNumber && accreditationId) {
      await insert("AccreditationNumber", "accreditationNumber", clean({
        aaNumber: record.aaNumber,
        memberId,
        accreditationId,
        month: aaMonth(record.aaNumber),
        sequence: aaSequence(record.aaNumber),
        issuedOn: record.effectiveDate ?? record.originalAccreditationDate ?? undefined,
      }));
    }
    for (const entry of record.aaNumberHistory ?? []) {
      if (!accreditationId) continue;
      await insert("AccreditationNumber", "accreditationNumber", clean({
        aaNumber: entry.aaNumber,
        memberId,
        accreditationId,
        month: aaMonth(entry.aaNumber),
        sequence: aaSequence(entry.aaNumber),
        issuedOn: entry.replacedOn,
        replacedOn: entry.replacedOn,
      }));
    }
  }
}

const customerIds = new Map<string, string>();
for (const customer of customers) {
  const { picked, rest } = pick(customer as unknown as Json, ["id", "displayName", "branchId", "ownerMemberId", "status", "customerNumber"]);
  const profile = rest as Json;
  const textOf = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const email = textOf(profile.email).toLowerCase();
  const mobile = textOf(profile.mobileNumber);
  const firstName = textOf(profile.firstName).toLowerCase();
  const lastName = textOf(profile.lastName).toLowerCase();
  const dateOfBirth = textOf(profile.dateOfBirth);
  const id = await insert("Customer", "customer", clean({
    displayName: picked.displayName,
    branchId: picked.branchId,
    ownerMemberId: picked.ownerMemberId ? memberIds.get(picked.ownerMemberId as string) : undefined,
    status: picked.status,
    customerNumber: picked.customerNumber ?? undefined,
    normalizedEmail: email || undefined,
    normalizedMobile: mobile ? normalizePhilippineMobile(mobile) : undefined,
    normalizedName: firstName && lastName ? `${firstName}|${lastName}` : undefined,
    dateOfBirth: dateOfBirth || undefined,
    createdOn: customerCreatedOn(profile.createdAt),
    listRank: customerListRank(picked.status as string),
    profile: rest,
  }));
  customerIds.set(customer.id, id!);
}

const contractIds = new Map<string, string>();
for (const contract of contracts) {
  const { picked, rest } = pick(contract as unknown as Json, ["id", "customerId", "productCode", "priceCentavos", "classification", "status", "raNumber", "vipNumber", "signedAgreementRecordedDate", "sellerMemberId", "createdAt"]);
  const id = await insert("Contract", "contract", clean({
    customerId: customerIds.get(contract.customerId),
    productCode: picked.productCode,
    priceCentavos: centavosToInt64(contract.priceCentavos),
    classification: picked.classification,
    status: picked.status,
    raNumber: picked.raNumber ?? undefined,
    vipNumber: picked.vipNumber ?? undefined,
    ...(sample && contract.vipNumber && contract.signedAgreementRecordedDate ? {
      vipMonth: vipMonthPrefix(contract.signedAgreementRecordedDate),
      vipSequence: Number(contract.vipNumber.slice(6, 11)),
    } : {}),
    signedAgreementRecordedDate: picked.signedAgreementRecordedDate ?? undefined,
    sellerMemberId: contract.sellerMemberId ? memberIds.get(contract.sellerMemberId) : undefined,
    createdAt: ts(picked.createdAt),
    details: withMappedMembers(rest),
  }));
  contractIds.set(contract.id, id!);
}

// Sales and their dated adjustment ledger (one sale per contract).
for (const sale of sales) {
  if (!contractIds.has(sale.contractId)) continue;
  const { picked, rest } = pick(sale as unknown as Json, ["id", "contractId", "customerId", "productCode", "branchId", "valueCentavos", "recordedDate", "approval", "sellerMemberId", "referrerMemberId", "status", "confirmedDate", "adjustments"]);
  const approval = sale.approval;
  const saleId = await insert("Sale", "sale", clean({
    contractId: contractIds.get(sale.contractId),
    customerId: customerIds.get(sale.customerId),
    productCode: picked.productCode,
    branchId: picked.branchId,
    valueCentavos: centavosToInt64(sale.valueCentavos),
    recordedDate: picked.recordedDate,
    sellerMemberId: sale.sellerMemberId ? memberIds.get(sale.sellerMemberId) : undefined,
    referrerMemberId: sale.referrerMemberId ? memberIds.get(sale.referrerMemberId) : undefined,
    status: picked.status,
    approvedById: approval ? userIds.get(approval.approvedBy) : undefined,
    approvedAt: approval ? ts(approval.approvedAt) : undefined,
    confirmedDate: picked.confirmedDate ?? undefined,
    details: withMappedMembers(rest),
  }));
  for (const adjustment of sale.adjustments) {
    await insert("SaleAdjustment", "saleAdjustment", clean({
      saleId, date: adjustment.date, amountCentavos: centavosToInt64(adjustment.amountCentavos), kind: adjustment.kind, reason: adjustment.reason, actorId: userIds.get(adjustment.actorId),
    }));
  }
}

const paymentIds = new Map<string, string>();
for (const payment of payments) {
  const { picked, rest } = pick(payment as unknown as Json, ["id", "contractId", "customerId", "purpose", "amountCentavos", "method", "paidDate", "countedDate", "referenceNo", "documentNo", "status", "submittedBy", "submittedAt", "verifiedBy", "verifiedAt", "verifiedDate", "decisionReason"]);
  const paymentId = await insert("Payment", "payment", clean({
    contractId: contractIds.get(payment.contractId),
    customerId: customerIds.get(payment.customerId),
    purpose: picked.purpose,
    amountCentavos: centavosToInt64(payment.amountCentavos),
    method: picked.method,
    paidDate: picked.paidDate,
    countedDate: picked.countedDate ?? undefined,
    referenceNo: picked.referenceNo ?? undefined,
    documentNo: picked.documentNo ?? undefined,
    status: picked.status,
    submittedById: userIds.get(payment.submittedBy),
    submittedAt: ts(picked.submittedAt),
    verifiedById: payment.verifiedBy ? userIds.get(payment.verifiedBy) : undefined,
    verifiedAt: ts(picked.verifiedAt),
    verifiedDate: picked.verifiedDate ?? undefined,
    decisionReason: picked.decisionReason ?? undefined,
    details: rest,
  }));
  paymentIds.set(payment.id, paymentId!);
}

// A new membership has no Welcome Gift ledger entries until a qualifying event.
const membershipIds = new Map<string, string>();
for (const membership of sample?.memberships ?? []) {
  const { id, customerId, contractId, createdAt, history, ...fields } = membership;
  if (!contractIds.has(contractId) || !customerIds.has(customerId)) throw new Error(`Missing links for ${id}.`);
  const membershipId = await insert("Membership", "membership", {
    ...fields, customerId: customerIds.get(customerId), contractId: contractIds.get(contractId), createdAt: ts(createdAt),
    history: history.map((event) => ({ ...event, actorId: userIds.get(event.actorId) ?? event.actorId })),
  });
  membershipIds.set(id, membershipId!);
}

// The audit entries behind that history, so Activity and Audit Logs agree with the dashboard.
if (sample) {
  const recordIds = new Map([...contractIds, ...paymentIds, ...membershipIds]);
  for (const row of sampleAuditRows(sample)) {
    await insert("AuditEvent", "auditEvent", clean({ ...row, actorId: userIds.get(row.actorId), entityId: recordIds.get(row.entityId), module: row.details.module, occurredAt: ts(row.occurredAt), details: clean(row.details) }));
  }
}

const counts = await gql(`query { userAccounts { id } roleAssignments { role } members { id } customers { id } contracts { id } sales { id } memberships { id } saleAdjustments { id } payments { id } tierLevels { id } products { id } paymentSchemes { id } experiences { id } outlets { id } referenceEntries { id } printTemplates { id } }`);
console.log(JSON.stringify(Object.fromEntries(Object.entries(counts).map(([name, rows]) => [name, (rows as unknown[]).length]))));
