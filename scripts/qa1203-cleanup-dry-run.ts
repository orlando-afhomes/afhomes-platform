// Read-only QA1203 cleanup dry run. It lists the exact records created by the 2026-12-03 staging retest and
// counts them. It never deletes anything. Run with the approved staging env:
//   node --env-file=.env.staging node_modules/vite-node/vite-node.mjs -c vitest.config.ts scripts/qa1203-cleanup-dry-run.ts
import { getAuth } from "firebase-admin/auth";
import { getAdminApp } from "@/server/firebase-admin";
import { dbRead } from "@/server/db";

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

async function rows<T>(plural: string, fields: string): Promise<T[]> {
  const result = await dbRead<Record<string, T[]>>(`query { ${plural}(limit: 10000) { ${fields} } }`);
  return result[plural] ?? [];
}

const [staff, accounts, members, customers, contracts, sales, experiences, rates, assignments, reservations, audit, departments, closedMonths] = await Promise.all([
  rows<{ id: string; email: string }>("staffMembers", "id email"),
  rows<{ id: string; email: string; status: string }>("userAccounts", "id email status"),
  rows<{ id: string; displayName: string; aaNumber: string | null }>("members", "id displayName aaNumber"),
  rows<{ id: string; customerNumber: string | null; displayName: string; status: string }>("customers", "id customerNumber displayName status"),
  rows<{ id: string; status: string }>("contracts", "id status"),
  rows<{ id: string; status: string }>("sales", "id status"),
  rows<{ id: string; slug: string; title: string; published: boolean }>("experiences", "id slug title published"),
  rows<{ member: { id: string }; product: string; role: string; rateBp: number }>("commissionRateSettings", "member { id } product role rateBp"),
  rows<{ user: { id: string }; role: string }>("roleAssignments", "user { id } role"),
  rows<{ numberType: string; number: string; month: string; sequence: number }>("issuedNumberReservations", "numberType number month sequence"),
  rows<{ id: string }>("auditEvents", "id"),
  rows<{ id: string }>("departments", "id"),
  rows<{ month: string }>("closedMonths", "month"),
]);

const qaStaff = staff.filter((row) => STAFF_IDS.includes(row.id));
const qaAccounts = accounts.filter((row) => ACCOUNT_IDS.includes(row.id));
const qaMembers = members.filter((row) => MEMBER_IDS.includes(row.id));
const qaCustomers = customers.filter((row) => CUSTOMER_IDS.includes(row.id));
const qaContracts = contracts.filter((row) => CONTRACT_IDS.includes(row.id));
const qaSales = sales.filter((row) => SALE_IDS.includes(row.id));
const qaExperiences = experiences.filter((row) => row.slug === EXPERIENCE_SLUG);
const qaRates = rates.filter((row) => MEMBER_IDS.includes(row.member.id));
const qaAssignments = assignments.filter((row) => ACCOUNT_IDS.slice(0, 3).includes(row.user.id));
const qaReservations = reservations.filter((row) => AA_NUMBERS.includes(row.number));
const ownerDraft = customers.filter((row) => row.id === OWNER_DRAFT_CUSTOMER);

const authUsers = [];
for (const email of QA_EMAILS) {
  try {
    const user = await getAuth(getAdminApp()).getUserByEmail(email);
    authUsers.push({ email, uid: user.uid });
  } catch {
    authUsers.push({ email, uid: null });
  }
}

console.log(JSON.stringify({
  mode: "dry-run",
  project: process.env.FIREBASE_PROJECT_ID,
  counts: {
    qaStaff: qaStaff.length,
    qaAccounts: qaAccounts.length,
    qaAuthUsers: authUsers.filter((user) => user.uid).length,
    members: qaMembers.length,
    customers: qaCustomers.length,
    contracts: qaContracts.length,
    sales: qaSales.length,
    experiences: qaExperiences.length,
    commissionRateSettings: qaRates.length,
    roleAssignments: qaAssignments.length,
    issuedReservationsMatching: qaReservations.length,
    auditEventsKept: audit.length,
    departmentsKept: departments.length,
    closedMonthsKept: closedMonths.length,
    ownerDraftCustomersKept: ownerDraft.length,
  },
  records: {
    qaStaff: qaStaff.map((row) => row.email),
    qaAccounts: qaAccounts.map((row) => `${row.email} (${row.status})`),
    qaAuthUsers: authUsers,
    members: qaMembers.map((row) => `${row.displayName} (${row.aaNumber})`),
    customers: qaCustomers.map((row) => `${row.customerNumber} ${row.displayName} (${row.status})`),
    contracts: qaContracts.map((row) => `${row.id} (${row.status})`),
    sales: qaSales.map((row) => `${row.id} (${row.status})`),
    experiences: qaExperiences.map((row) => `${row.slug} (${row.published ? "published" : "archived"})`),
    commissionRateSettings: qaRates.map((row) => `${row.member.id} ${row.product} ${row.role} ${row.rateBp}bp`),
    roleAssignments: qaAssignments.map((row) => `${row.user.id} ${row.role}`),
    issuedReservationsKept: qaReservations.map((row) => `${row.numberType} ${row.number} (${row.month}/${row.sequence})`),
  },
}, null, 2));
