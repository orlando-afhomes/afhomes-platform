// Targeted QA1203 staging cleanup. Dry run by default. Apply only with:
//   node --env-file=.env.staging node_modules/vite-node/vite-node.mjs -c vitest.config.ts scripts/qa1203-cleanup-apply.ts --apply --confirm=afhomes-staging
// Removes only the exact QA1203 records. Keeps audit events, issued-number reservations, the owner draft,
// departments and the closed November month.
import { getAuth } from "firebase-admin/auth";
import { getAdminApp } from "@/server/firebase-admin";
import { dbRead, dbWrite } from "@/server/db";

const STAGING_PROJECT = "afhomes-staging";
const APPLY = process.argv.includes("--apply");
const CONFIRM = process.argv.find((argument) => argument.startsWith("--confirm="))?.slice("--confirm=".length);
const QA_EMAILS = [
  "qa1203.ratecheck@gmail.com",
  "qa1203.approvecheck@gmail.com",
  "qa1203.hr@example.com",
  "qa1203.finance@example.com",
  "qa1203.clerk@example.com",
];
const MEMBER_IDS = ["5024d87227774d79ba8c7f1bbeafcdf9", "18d49eec0234428c8c73eb1112b6b603"];
const CUSTOMER_IDS = ["ba60f212ea99466495fcfff616b27fd1", "7252ee96498843ceacc1a0c6b44b1299"];
const CONTRACT_IDS = ["9259fa90cd5f4d4483794139dd3b76ff"];
const SALE_IDS = ["b708fb5696e243b3ad5fc997d300ffa4"];
const EXPERIENCE_SLUG = "qa1203-retest-experience";
const STAFF_IDS = ["b8294ac71c5545e68054a8658498b8e8", "65fe6b71bc6b41b29bcc68131ef1a649", "5677de0350d44f48be0cafbbc7d10d8f"];
const ACCOUNT_IDS = ["d6837a18a66d4e4f899b6a3a9f017c95", "4f9231af5b0f44cb866a5bc163cbef17", "1b7146e4f0ca4321b151b72e7bc1ce7a", "36e824daaec54f52bb6813724e1d9ad2", "142806d8e3b2437b89c08cf8f5d0cdf5"];
const AA_NUMBERS = ["AAI26120016", "AAI26120017"];
const OWNER_DRAFT_CUSTOMER = "675b99b31307473cb28cb2f23513d857";

if (process.env.FIREBASE_PROJECT_ID !== STAGING_PROJECT || process.env.STAGING_PROJECT_ID !== STAGING_PROJECT) throw new Error("This cleanup needs the approved staging project.");
if (process.env.DATA_CONNECT_LOCATION !== "asia-east1" || process.env.DATA_CONNECT_SERVICE_ID !== "afhomes") throw new Error("This cleanup needs the approved SQL Connect service.");
if (process.env.DATA_CONNECT_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIREBASE_STORAGE_EMULATOR_HOST) throw new Error("This cleanup cannot use an emulator.");
if (APPLY && CONFIRM !== STAGING_PROJECT) throw new Error(`Applying needs --confirm=${STAGING_PROJECT}.`);

async function count(plural: string, where?: string): Promise<number> {
  const args = ["limit: 10000", where ? `where: ${where}` : ""].filter(Boolean).join(", ");
  const result = await dbRead<Record<string, unknown[]>>(`query { ${plural}(${args}) { __typename } }`);
  return result[plural].length;
}

const ids = (values: string[]) => `[${values.map((value) => `"${value}"`).join(", ")}]`;
const accountWhere = `{ id: { in: ${ids(ACCOUNT_IDS)} } }`;
const memberWhere = `{ id: { in: ${ids(MEMBER_IDS)} } }`;
const customerWhere = `{ id: { in: ${ids(CUSTOMER_IDS)} } }`;
const contractWhere = `{ id: { in: ${ids(CONTRACT_IDS)} } }`;
const saleWhere = `{ id: { in: ${ids(SALE_IDS)} } }`;
const staffWhere = `{ id: { in: ${ids(STAFF_IDS)} } }`;

const before = {
  qaStaff: await count("staffMembers", staffWhere),
  qaAccounts: await count("userAccounts", accountWhere),
  members: await count("members", memberWhere),
  customers: await count("customers", customerWhere),
  contracts: await count("contracts", contractWhere),
  sales: await count("sales", saleWhere),
  experiences: await count("experiences", `{ slug: { eq: "${EXPERIENCE_SLUG}" } }`),
  commissionRateSettings: await count("commissionRateSettings", `{ member: ${memberWhere} }`),
  roleAssignments: await count("roleAssignments", `{ user: ${accountWhere} }`),
  accountStatusEvents: await count("accountStatusEvents", `{ account: ${accountWhere} }`),
  idempotencyRecords: await count("idempotencyRecords", `{ user: ${accountWhere} }`),
  accreditations: await count("accreditations", `{ member: ${memberWhere} }`),
  accreditationNumbers: await count("accreditationNumbers", `{ member: ${memberWhere} }`),
  qaAbReservations: await count("issuedNumberReservations", `{ number: { in: ${ids(AA_NUMBERS)} } }`),
  ownerDraft: await count("customers", `{ id: { eq: "${OWNER_DRAFT_CUSTOMER}" } }`),
  departments: await count("departments"),
  closedMonths: await count("closedMonths"),
  auditEvents: await count("auditEvents"),
};

const authUsers = [];
for (const email of QA_EMAILS) {
  try {
    authUsers.push({ email, uid: (await getAuth(getAdminApp()).getUserByEmail(email)).uid });
  } catch {
    authUsers.push({ email, uid: null });
  }
}

const plan = { mode: APPLY ? "apply" : "dry-run", project: STAGING_PROJECT, before, qaAuthUsers: authUsers };
console.log(JSON.stringify(plan, null, 2));

const expected = {
  qaStaff: 3, qaAccounts: 5, members: 2, customers: 2, contracts: 1, sales: 1, experiences: 1,
  commissionRateSettings: 1, roleAssignments: 5, accountStatusEvents: 3, idempotencyRecords: 0,
  accreditations: 2, accreditationNumbers: 2, qaAbReservations: 2, ownerDraft: 1, departments: 10, closedMonths: 1,
};
const failures = Object.entries(expected).filter(([key, value]) => before[key as keyof typeof before] !== value).map(([key, value]) => `${key}: expected ${value}, found ${before[key as keyof typeof before]}`);
if (before.auditEvents < 1) failures.push("auditEvents: expected at least 1");
if (authUsers.filter((user) => user.uid).length !== 5) failures.push("qaAuthUsers: expected 5");
if (failures.length) {
  console.error(JSON.stringify({ stopped: true, failures }, null, 2));
  process.exit(1);
}
if (!APPLY) process.exit(0);

async function del(label: string, mutation: string) {
  await dbWrite(mutation);
  console.log(`deleted ${label}`);
}

await del("QA idempotency records", `mutation { idempotencyRecord_deleteMany(where: { user: ${accountWhere} }) }`);
await del("QA commission rate settings", `mutation { commissionRateSetting_deleteMany(where: { member: ${memberWhere} }) }`);
await del("QA sales", `mutation { sale_deleteMany(where: ${saleWhere}) }`);
await del("QA contracts", `mutation { contract_deleteMany(where: ${contractWhere}) }`);
await del("QA customers", `mutation { customer_deleteMany(where: ${customerWhere}) }`);
await del("QA accreditation numbers", `mutation { accreditationNumber_deleteMany(where: { member: ${memberWhere} }) }`);
await del("QA accreditations", `mutation { accreditation_deleteMany(where: { member: ${memberWhere} }) }`);
await del("QA account status events", `mutation { accountStatusEvent_deleteMany(where: { account: ${accountWhere} }) }`);
await del("QA role assignments", `mutation { roleAssignment_deleteMany(where: { user: ${accountWhere} }) }`);
await del("QA member links", `mutation { userAccount_updateMany(where: ${accountWhere}, data: { memberId: null, staffId: null }) }`);
await del("QA members", `mutation { member_deleteMany(where: ${memberWhere}) }`);
await del("QA staff", `mutation { staffMember_deleteMany(where: ${staffWhere}) }`);
await del("QA accounts", `mutation { userAccount_deleteMany(where: ${accountWhere}) }`);
for (const user of authUsers) {
  if (user.uid) await getAuth(getAdminApp()).deleteUser(user.uid);
}
console.log(`deleted ${authUsers.filter((user) => user.uid).length} Firebase QA users`);
await del("QA experience", `mutation { experience_deleteMany(where: { slug: { eq: "${EXPERIENCE_SLUG}" } }) }`);

const left = {
  qaStaff: await count("staffMembers", staffWhere),
  qaAccounts: await count("userAccounts", accountWhere),
  members: await count("members", memberWhere),
  customers: await count("customers", customerWhere),
  contracts: await count("contracts", contractWhere),
  sales: await count("sales", saleWhere),
  experiences: await count("experiences", `{ slug: { eq: "${EXPERIENCE_SLUG}" } }`),
  commissionRateSettings: await count("commissionRateSettings", `{ member: ${memberWhere} }`),
  roleAssignments: await count("roleAssignments", `{ user: ${accountWhere} }`),
  ownerDraft: await count("customers", `{ id: { eq: "${OWNER_DRAFT_CUSTOMER}" } }`),
  departments: await count("departments"),
  closedMonths: await count("closedMonths"),
  auditEvents: await count("auditEvents"),
  qaAbReservations: await count("issuedNumberReservations", `{ number: { in: ${ids(AA_NUMBERS)} } }`),
};
console.log(JSON.stringify({ mode: "applied", left }, null, 2));
