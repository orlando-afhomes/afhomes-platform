// One-off staging cleanup of the QA1202R2 test run (docs/implementation/02-full-stack/02-staging/qa-records/errors.md, 2026-12-03).
// Applied on 2026-12-03 after the owner approved the exact list; re-running against the cleaned database stops at the
// dry-run count checks. Dry run by default. To delete, add: --apply --confirm=afhomes-staging
//   node --env-file=.env.staging node_modules/vite-node/vite-node.mjs -c vitest.config.ts scripts/cleanup-qa1202r2-staging.ts
//
// What it removes: the QA1202R2 accounts, staff, members, customers, contracts, sales, payments,
// commissions, payout list, membership, import batches, reference entries, experience, personal rates and the two
// customer ID images.
// What it keeps: Orlando's account and staff record, the ten departments, products, card levels, the restored
// Public Verify settings, position commission rates, the closed November month and its lock, the issued-number
// reservations (numbers stay reserved) and every audit event (append-only).
import { getAuth } from "firebase-admin/auth";
import { getAdminApp } from "@/server/firebase-admin";
import { dbRead, dbWrite } from "@/server/db";
import { supabaseCustomerIdFile } from "@/server/supabase-storage";

const STAGING_PROJECT = "afhomes-staging";
const APPLY = process.argv.includes("--apply");
const RESUME = process.argv.includes("--resume");
const CONFIRM = process.argv.find((argument) => argument.startsWith("--confirm="))?.slice("--confirm=".length);
const OWNER_EMAIL = "orlandodelacruz.afhomes@gmail.com";
const OWNER_DRAFT_CUSTOMER = "675b99b31307473cb28cb2f23513d857";
const CLOSED_MONTH = "2026-11";
const QA_EMAIL = "+qa1202r2-";
const QA_CUSTOMER = "qa1202r2-";
const ID_FILES = [
  "customers/a6b2d4c683b84e4a8abec40fb33c4d90/identity/8334c0ad-4c19-4205-9d49-a2d6643f3dc2.png",
  "customers/a047b40b865c4e63beec3092625b2c7b/identity/51255b92-bed1-4f2e-bc96-6ffced2f19a6.png",
];

if (process.env.FIREBASE_PROJECT_ID !== STAGING_PROJECT || process.env.STAGING_PROJECT_ID !== STAGING_PROJECT) throw new Error("This cleanup needs the approved staging project.");
if (process.env.DATA_CONNECT_LOCATION !== "asia-east1" || process.env.DATA_CONNECT_SERVICE_ID !== "afhomes") throw new Error("This cleanup needs the approved SQL Connect service.");
if (process.env.DATA_CONNECT_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIREBASE_STORAGE_EMULATOR_HOST) throw new Error("This cleanup cannot use an emulator.");
if (APPLY && CONFIRM !== STAGING_PROJECT) throw new Error(`Applying needs --confirm=${STAGING_PROJECT}.`);

async function count(plural: string, where?: string): Promise<number> {
  const args = ["limit: 10000", where ? `where: ${where}` : ""].filter(Boolean).join(", ");
  const result = await dbRead<Record<string, unknown[]>>(`query { ${plural}(${args}) { __typename } }`);
  return result[plural].length;
}

const accountWhere = `{ email: { contains: "${QA_EMAIL}" } }`;
const customerWhere = `{ normalizedEmail: { contains: "${QA_CUSTOMER}" } }`;
const referenceWhere = `{ value: { startsWith: "qa1202r2" } }`;
const experienceWhere = `{ slug: { startsWith: "qa1202r2" } }`;

const expected = {
  qaAccounts: 10,
  qaStaff: 5,
  qaCustomers: 5,
  members: 5,
  contracts: 3,
  sales: 3,
  payments: 7,
  paymentAdjustments: 1,
  receiptImportBatches: 2,
  commissions: 2,
  commissionPayoutLists: 1,
  commissionRateSettings: 2,
  memberships: 1,
  referenceEntries: 2,
  experiences: 1,
  reconciliationEntries: 1,
  saleAdjustments: 2,
  closedMonths: 1,
  departments: 10,
  ownerAccounts: 1,
  ownerDraftCustomers: 1,
  issuedReservationsMin: 7,
  qaAuthUsers: 10,
};

const counts: Record<string, number> = {
  qaAccounts: await count("userAccounts", accountWhere),
  qaStaff: await count("staffMembers", accountWhere),
  qaCustomers: await count("customers", customerWhere),
  members: await count("members"),
  contracts: await count("contracts"),
  sales: await count("sales"),
  payments: await count("payments"),
  paymentAdjustments: await count("paymentAdjustments"),
  receiptImportBatches: await count("receiptImportBatches"),
  commissions: await count("commissions"),
  commissionPayoutLists: await count("commissionPayoutLists"),
  commissionRateSettings: await count("commissionRateSettings"),
  memberships: await count("memberships"),
  referenceEntries: await count("referenceEntries", referenceWhere),
  experiences: await count("experiences", experienceWhere),
  reconciliationEntries: await count("reconciliationEntries"),
  closedMonths: await count("closedMonths"),
  departments: await count("departments"),
  ownerAccounts: await count("userAccounts", `{ email: { eq: "${OWNER_EMAIL}" } }`),
  ownerDraftCustomers: await count("customers", `{ id: { eq: "${OWNER_DRAFT_CUSTOMER}" } }`),
  issuedReservations: await count("issuedNumberReservations"),
  auditEvents: await count("auditEvents"),
  stayPointsLedgerEntries: await count("stayPointsLedgerEntries"),
  stayPointsWaivers: await count("stayPointsWaivers"),
  monthSwitchSignOffs: await count("monthSwitchSignOffs"),
  commissionClawbacks: await count("commissionClawbacks"),
  allowanceReviews: await count("allowanceReviews"),
  saleAdjustments: await count("saleAdjustments"),
  unmatchedReceipts: await count("unmatchedReceipts"),
  registrationApplications: await count("registrationApplications"),
  seatVacancies: await count("seatVacancies"),
  idempotencyRecords: await count("idempotencyRecords"),
};

const failures: string[] = [];
if (!RESUME) {
  const exact = (key: string, expectedValue: number) => {
    if (counts[key] !== expectedValue) failures.push(`${key}: expected ${expectedValue}, found ${counts[key]}`);
  };
  for (const key of ["qaAccounts", "qaStaff", "qaCustomers", "members", "contracts", "sales", "payments", "paymentAdjustments", "receiptImportBatches", "commissions", "commissionPayoutLists", "commissionRateSettings", "memberships", "referenceEntries", "experiences", "reconciliationEntries", "saleAdjustments", "closedMonths", "departments", "ownerAccounts", "ownerDraftCustomers"]) {
    exact(key, expected[key as keyof typeof expected] as number);
  }
  if (counts.issuedReservations < expected.issuedReservationsMin) failures.push(`issuedReservations: expected at least ${expected.issuedReservationsMin}, found ${counts.issuedReservations}`);
  if (counts.auditEvents < 1) failures.push("auditEvents: expected at least 1");
  if (counts.stayPointsLedgerEntries !== 0) failures.push(`stayPointsLedgerEntries: expected 0, found ${counts.stayPointsLedgerEntries}`);
  if (counts.stayPointsWaivers !== 0) failures.push(`stayPointsWaivers: expected 0, found ${counts.stayPointsWaivers}`);
  if (counts.monthSwitchSignOffs !== 0) failures.push(`monthSwitchSignOffs: expected 0, found ${counts.monthSwitchSignOffs}`);
  if (counts.commissionClawbacks !== 0) failures.push(`commissionClawbacks: expected 0, found ${counts.commissionClawbacks}`);
  if (counts.allowanceReviews !== 0) failures.push(`allowanceReviews: expected 0, found ${counts.allowanceReviews}`);
  if (counts.unmatchedReceipts !== 0) failures.push(`unmatchedReceipts: expected 0, found ${counts.unmatchedReceipts}`);
  if (counts.registrationApplications !== 0) failures.push(`registrationApplications: expected 0, found ${counts.registrationApplications}`);
  if (counts.seatVacancies !== 0) failures.push(`seatVacancies: expected 0, found ${counts.seatVacancies}`);
} else {
  if (counts.ownerAccounts !== 1) failures.push(`owner account: expected 1, found ${counts.ownerAccounts}`);
  if (counts.ownerDraftCustomers !== 1) failures.push(`owner draft customer: expected 1, found ${counts.ownerDraftCustomers}`);
  if (counts.departments !== 10) failures.push(`departments: expected 10, found ${counts.departments}`);
  if (counts.closedMonths !== 1) failures.push(`closed months: expected 1, found ${counts.closedMonths}`);
  if (counts.auditEvents < 1) failures.push("auditEvents: expected at least 1");
  if (counts.issuedReservations < expected.issuedReservationsMin) failures.push(`issuedReservations: expected at least ${expected.issuedReservationsMin}, found ${counts.issuedReservations}`);
  if (counts.qaAccounts !== 10) failures.push(`QA accounts: expected 10, found ${counts.qaAccounts}`);
  if (counts.qaStaff !== 5) failures.push(`QA staff: expected 5, found ${counts.qaStaff}`);
  if (counts.members !== 5) failures.push(`members: expected 5, found ${counts.members}`);
  if (counts.contracts !== 0 || counts.sales !== 0 || counts.payments !== 0) failures.push("business records remain; resume expects the first pass to have removed them");
}
if (await count("closedMonths", `{ month: { eq: "${CLOSED_MONTH}" } }`) !== 1) failures.push(`closed month ${CLOSED_MONTH} is not present`);
if (await count("customers", `{ normalizedEmail: { contains: "${QA_CUSTOMER}" }, id: { eq: "${OWNER_DRAFT_CUSTOMER}" } }`) !== 0) failures.push("the QA customer filter matches the owner draft");
if (await count("userAccounts", `{ _and: [{ email: { contains: "${QA_EMAIL}" } }, { email: { eq: "${OWNER_EMAIL}" } }] }`) !== 0) failures.push("the QA account filter matches the owner account");

const authUsers: Array<{ uid: string; email: string }> = [];
let pageToken: string | undefined;
do {
  const page = await getAuth(getAdminApp()).listUsers(1000, pageToken);
  for (const user of page.users) if (user.email?.includes(QA_EMAIL)) authUsers.push({ uid: user.uid, email: user.email });
  pageToken = page.pageToken;
} while (pageToken);
if (authUsers.length !== expected.qaAuthUsers) failures.push(`Firebase QA users: expected ${expected.qaAuthUsers}, found ${authUsers.length}`);

const plan = { mode: APPLY ? "apply" : "dry-run", project: STAGING_PROJECT, ownerAccount: counts.ownerAccounts, ownerDraftCustomers: counts.ownerDraftCustomers, departmentsKept: counts.departments, closedMonth: CLOSED_MONTH, auditEventsKept: counts.auditEvents, issuedReservationsKept: counts.issuedReservations, counts, qaAuthUsers: authUsers.map((user) => user.email) };
console.log(JSON.stringify(plan, null, 1));
if (failures.length > 0) {
  console.error(JSON.stringify({ stopped: true, failures }, null, 1));
  process.exit(1);
}
if (!APPLY) process.exit(0);

async function del(label: string, mutation: string) {
  await dbWrite(mutation);
  console.log(`deleted ${label}`);
}

await del("stay-points ledger", "mutation { stayPointsLedgerEntry_deleteMany(all: true) }");
await del("stay-points waivers", "mutation { stayPointsWaiver_deleteMany(all: true) }");
await del("memberships", "mutation { membership_deleteMany(all: true) }");
await del("reconciliation entries", "mutation { reconciliationEntry_deleteMany(all: true) }");
await del("month-switch sign-offs", "mutation { monthSwitchSignOff_deleteMany(all: true) }");
await del("commission clawbacks", "mutation { commissionClawback_deleteMany(all: true) }");
await del("commission payout lists", "mutation { commissionPayoutList_deleteMany(all: true) }");
await del("commissions", "mutation { commission_deleteMany(all: true) }");
await del("allowance reviews", "mutation { allowanceReview_deleteMany(all: true) }");
await del("personal commission rates", "mutation { commissionRateSetting_deleteMany(all: true) }");
await del("payment adjustments", "mutation { paymentAdjustment_deleteMany(all: true) }");
await del("payments", "mutation { payment_deleteMany(all: true) }");
await del("sale adjustments", "mutation { saleAdjustment_deleteMany(all: true) }");
await del("sales", "mutation { sale_deleteMany(all: true) }");
await del("contracts", "mutation { contract_deleteMany(all: true) }");
await del("QA customers", `mutation { customer_deleteMany(where: ${customerWhere}) }`);
await del("accreditation numbers", "mutation { accreditationNumber_deleteMany(all: true) }");
await del("accreditations", "mutation { accreditation_deleteMany(all: true) }");
await del("receipt import batches", "mutation { receiptImportBatch_deleteMany(all: true) }");
await del("unmatched receipts", "mutation { unmatchedReceipt_deleteMany(all: true) }");
await del("QA role assignments", `mutation { roleAssignment_deleteMany(where: { user: ${accountWhere} }) }`);
await del("QA account status events", `mutation { accountStatusEvent_deleteMany(where: { account: ${accountWhere} }) }`);
await del("QA account links", `mutation { userAccount_updateMany(where: ${accountWhere}, data: { memberId: null, staffId: null }) }`);
await del("member links", "mutation { member_updateMany(all: true, data: { parentId: null }) }");
await del("members", "mutation { member_deleteMany(all: true) }");
await del("QA staff", `mutation { staffMember_deleteMany(where: ${accountWhere}) }`);
await del("QA accounts", `mutation { userAccount_deleteMany(where: ${accountWhere}) }`);
await del("idempotency records", "mutation { idempotencyRecord_deleteMany(all: true) }");
await del("QA reference entries", `mutation { referenceEntry_deleteMany(where: ${referenceWhere}) }`);
await del("QA experiences", `mutation { experience_deleteMany(where: ${experienceWhere}) }`);

for (const file of ID_FILES) {
  try {
    await supabaseCustomerIdFile(file).delete();
    console.log(`deleted identity file ${file}`);
  } catch (error) {
    console.error(`identity file not deleted ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
for (const user of authUsers) {
  await getAuth(getAdminApp()).deleteUser(user.uid);
}
console.log(`deleted ${authUsers.length} Firebase QA users`);

const left = {
  accounts: await count("userAccounts"),
  staff: await count("staffMembers"),
  departments: await count("departments"),
  customers: await count("customers"),
  contracts: await count("contracts"),
  sales: await count("sales"),
  payments: await count("payments"),
  members: await count("members"),
  memberships: await count("memberships"),
  commissions: await count("commissions"),
  payoutLists: await count("commissionPayoutLists"),
  importBatches: await count("receiptImportBatches"),
  closedMonths: await count("closedMonths"),
  referenceEntriesQa: await count("referenceEntries", referenceWhere),
  experiencesQa: await count("experiences", experienceWhere),
  auditEvents: await count("auditEvents"),
  issuedReservations: await count("issuedNumberReservations"),
};
console.log(JSON.stringify({ mode: "applied", left }, null, 1));
