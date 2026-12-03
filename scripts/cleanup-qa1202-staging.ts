// One-off staging cleanup of the QA1202 test run (docs/development/qa-plan.md phase 27). Owner approved on 2026-12-02.
// Dry run by default. To delete, add: --apply --confirm=afhomes-staging
//   node --env-file=.env.staging node_modules/vite-node/vite-node.mjs -c vitest.config.ts scripts/cleanup-qa1202-staging.ts
//
// What it removes: the business tables the QA run filled (they were empty before the run), the QA seller and staff
// accounts (email contains "+qa-") with their Firebase sign-ins, QA payment plans, and the two security tables.
// What it keeps: Orlando's account and staff record, the ten departments, the department role, products, card levels,
// reference lists, position commission rates, the issued-number reservations (numbers stay reserved) and every audit
// event (the audit table is append-only; deleting it needs an approved maintenance path, see docs/implementation/02-full-stack/02-staging/qa-records/baseline-cleanup/closeout.md).
import { getAuth } from "firebase-admin/auth";
import { getAdminApp } from "@/server/firebase-admin";
import { dbRead, dbWrite } from "@/server/db";

const STAGING_PROJECT = "afhomes-staging";
const APPLY = process.argv.includes("--apply");
const CONFIRM = process.argv.find((argument) => argument.startsWith("--confirm="))?.slice("--confirm=".length);

if (process.env.FIREBASE_PROJECT_ID !== STAGING_PROJECT || process.env.STAGING_PROJECT_ID !== STAGING_PROJECT) throw new Error("This cleanup needs the approved staging project.");
if (process.env.DATA_CONNECT_LOCATION !== "asia-east1" || process.env.DATA_CONNECT_SERVICE_ID !== "afhomes") throw new Error("This cleanup needs the approved SQL Connect service.");
if (process.env.DATA_CONNECT_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error("This cleanup cannot use an emulator.");
if (APPLY && CONFIRM !== STAGING_PROJECT) throw new Error(`Applying needs --confirm=${STAGING_PROJECT}.`);

// Baseline-empty business tables, in delete order (children first). `plural` is the list query name; `max` is the
// most rows the QA run could have made: more than that means real data, so the script stops.
const TABLES: Array<{ table: string; plural: string; max: number }> = [
  { table: "reconciliationEntry", plural: "reconciliationEntries", max: 10 },
  { table: "monthSwitchSignOff", plural: "monthSwitchSignOffs", max: 10 },
  { table: "commissionClawback", plural: "commissionClawbacks", max: 10 },
  { table: "commissionPayoutList", plural: "commissionPayoutLists", max: 10 },
  { table: "commission", plural: "commissions", max: 20 },
  { table: "allowanceReview", plural: "allowanceReviews", max: 10 },
  { table: "commissionRateSetting", plural: "commissionRateSettings", max: 30 },
  { table: "paymentAdjustment", plural: "paymentAdjustments", max: 20 },
  { table: "closedMonth", plural: "closedMonths", max: 0 },
  { table: "monthLock", plural: "monthLocks", max: 4 },
  { table: "unmatchedReceipt", plural: "unmatchedReceipts", max: 10 },
  { table: "receiptImportBatch", plural: "receiptImportBatches", max: 10 },
  { table: "igpBuyerMembership", plural: "igpBuyerMemberships", max: 10 },
  { table: "igpHistoryBatch", plural: "igpHistoryBatches", max: 10 },
  { table: "igpSale", plural: "igpSales", max: 10 },
  { table: "igpAccreditation", plural: "igpAccreditations", max: 10 },
  { table: "igpUnit", plural: "igpUnits", max: 10 },
  { table: "igpProject", plural: "igpProjects", max: 10 },
  { table: "igpSettings", plural: "igpSettingss", max: 2 },
  { table: "publicSecuritySettings", plural: "publicSecuritySettingss", max: 2 },
  { table: "verifySearchQuota", plural: "verifySearchQuotas", max: 100 },
  { table: "accreditationNumber", plural: "accreditationNumbers", max: 30 },
  { table: "accreditation", plural: "accreditations", max: 30 },
  { table: "registrationApplication", plural: "registrationApplications", max: 10 },
  { table: "seatVacancy", plural: "seatVacancies", max: 10 },
  { table: "payment", plural: "payments", max: 50 },
  { table: "saleAdjustment", plural: "saleAdjustments", max: 20 },
  { table: "sale", plural: "sales", max: 15 },
  { table: "contract", plural: "contracts", max: 15 },
  { table: "customer", plural: "customers", max: 40 },
  { table: "idempotencyRecord", plural: "idempotencyRecords", max: 2000 },
];

const QA_ACCOUNT = `{ email: { contains: "+qa-" } }`;
const FILTERED: Array<{ label: string; table: string; plural: string; where: string; max: number }> = [
  { label: "QA payment plans", table: "paymentScheme", plural: "paymentSchemes", where: `{ label: { startsWith: "QA1202" } }`, max: 4 },
  { label: "QA role assignments", table: "roleAssignment", plural: "roleAssignments", where: `{ user: ${QA_ACCOUNT} }`, max: 40 },
  { label: "QA account status events", table: "accountStatusEvent", plural: "accountStatusEvents", where: `{ account: ${QA_ACCOUNT} }`, max: 100 },
  { label: "QA accounts", table: "userAccount", plural: "userAccounts", where: QA_ACCOUNT, max: 25 },
  { label: "QA staff", table: "staffMember", plural: "staffMembers", where: `{ displayName: { startsWith: "QA1202" } }`, max: 10 },
];

// `__typename` works for every table, including the ones keyed by two columns that have no `id` field.
async function count(plural: string, where?: string): Promise<number> {
  const args = ["limit: 10000", where ? `where: ${where}` : ""].filter(Boolean).join(", ");
  const result = await dbRead<Record<string, unknown[]>>(`query { ${plural}(${args}) { __typename } }`);
  return result[plural].length;
}

const plan: Array<{ label: string; rows: number }> = [];
for (const item of TABLES) {
  const rows = await count(item.plural);
  if (rows > item.max) throw new Error(`${item.table} has ${rows} rows, more than the ${item.max} the QA run could create. Stopping: this may be real data.`);
  plan.push({ label: item.table, rows });
}
for (const item of FILTERED) {
  const rows = await count(item.plural, item.where);
  if (rows > item.max) throw new Error(`${item.label} has ${rows} rows, more than ${item.max}. Stopping.`);
  plan.push({ label: item.label, rows });
}
const members = await count("members");
if (members > 15) throw new Error(`members has ${members} rows, more than the 15 the QA run could create. Stopping.`);
plan.push({ label: "members", rows: members });

const authUsers: Array<{ uid: string; email: string }> = [];
let pageToken: string | undefined;
do {
  const page = await getAuth(getAdminApp()).listUsers(1000, pageToken);
  for (const user of page.users) if (user.email?.includes("+qa-")) authUsers.push({ uid: user.uid, email: user.email });
  pageToken = page.pageToken;
} while (pageToken);
plan.push({ label: "Firebase sign-ins (+qa-)", rows: authUsers.length });

// Safety checks that Orlando's records are untouched by the filters.
const orlando = await dbRead<{ userAccounts: Array<{ id: string }> }>(`query { userAccounts(where: { email: { eq: "orlandodelacruz@afhomes.com.ph" } }) { id } }`);
const departments = await count("departments");
if (orlando.userAccounts.length !== 1) throw new Error("Expected exactly one owner account.");
const qaTouchesOwner = await count("userAccounts", `{ _and: [${QA_ACCOUNT}, { email: { eq: "orlandodelacruz@afhomes.com.ph" } }] }`);
if (qaTouchesOwner !== 0) throw new Error("The QA filter matches the owner account. Stopping.");

console.log(JSON.stringify({ mode: APPLY ? "apply" : "dry-run", project: STAGING_PROJECT, ownerAccount: 1, departmentsKept: departments, plan }, null, 1));
if (!APPLY) process.exit(0);

for (const item of TABLES) {
  await dbWrite(`mutation { ${item.table}_deleteMany(all: true) }`);
  console.log(`deleted ${item.table}`);
}
for (const item of FILTERED.filter((entry) => entry.table !== "userAccount" && entry.table !== "staffMember")) {
  await dbWrite(`mutation { ${item.table}_deleteMany(where: ${item.where}) }`);
  console.log(`deleted ${item.label}`);
}
// Members reference themselves and their accounts: clear the account links first, then the parent links.
await dbWrite(`mutation { userAccount_updateMany(where: ${QA_ACCOUNT}, data: { memberId: null, staffId: null }) }`);
await dbWrite(`mutation { member_updateMany(all: true, data: { parentId: null }) }`);
await dbWrite(`mutation { userAccount_deleteMany(where: ${QA_ACCOUNT}) }`);
console.log("deleted QA accounts");
await dbWrite(`mutation { staffMember_deleteMany(where: { displayName: { startsWith: "QA1202" } }) }`);
console.log("deleted QA staff");
await dbWrite(`mutation { member_deleteMany(all: true) }`);
console.log("deleted members");
for (const user of authUsers) {
  await getAuth(getAdminApp()).deleteUser(user.uid);
}
console.log(`deleted ${authUsers.length} Firebase sign-ins`);

const left = {
  accounts: await count("userAccounts"), staff: await count("staffMembers"), departments: await count("departments"),
  customers: await count("customers"), contracts: await count("contracts"), members: await count("members"),
};
console.log(JSON.stringify({ mode: "applied", left }));
