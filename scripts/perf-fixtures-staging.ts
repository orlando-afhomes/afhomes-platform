// Disposable performance fixtures for the approved staging project (owner-approved 2026-12-07).
// Inserts clearly marked "PERF " records so list and lookup timings are measured on a realistic amount of data:
// a seller tree (SVD > SSM > SM > OST) with no accounts, no logins and no AA numbers, and customers with no contracts.
// Dry run by default. Insert:  --apply --confirm=afhomes-staging     Remove only PERF rows:  --clean --apply --confirm=afhomes-staging
// Run: node --env-file=.env.staging node_modules/vite-node/vite-node.mjs -c vitest.config.ts scripts/perf-fixtures-staging.ts
import { dbRead, dbWrite } from "@/server/db";
import { customerColumns } from "@/server/repositories/records";
import { memberColumns } from "@/server/repositories/sales-network";
import { newId } from "@/server/services/common";

const APPLY = process.argv.includes("--apply");
const CLEAN = process.argv.includes("--clean");
const SELLERS = Number(process.env.PERF_SELLERS ?? 300);
const CUSTOMERS = Number(process.env.PERF_CUSTOMERS ?? 2000);
if (process.env.FIREBASE_PROJECT_ID !== "afhomes-staging" || process.env.STAGING_PROJECT_ID !== "afhomes-staging") throw new Error("Approved staging project only.");
if (process.env.DATA_CONNECT_LOCATION !== "asia-east1" || process.env.DATA_CONNECT_SERVICE_ID !== "afhomes") throw new Error("Approved SQL Connect service only.");
if (process.env.DATA_CONNECT_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error("No emulators.");
if (APPLY && !process.argv.includes("--confirm=afhomes-staging")) throw new Error("--apply needs --confirm=afhomes-staging");

async function count(plural: string, where: string): Promise<number> {
  const r = await dbRead<Record<string, Array<{ _count: number }>>>(`query { ${plural}(where: ${where}) { _count } }`);
  return r[plural][0]?._count ?? 0;
}
const perfMembers = `{ displayName: { startsWith: "PERF " } }`;
const perfCustomers = `{ displayName: { startsWith: "PERF " } }`;
const existing = { members: await count("members", perfMembers), customers: await count("customers", perfCustomers) };
console.log(JSON.stringify({ mode: CLEAN ? "clean" : "insert", apply: APPLY, existing, plan: CLEAN ? undefined : { sellers: SELLERS, customers: CUSTOMERS } }));
if (!APPLY) process.exit(0);

if (CLEAN) {
  await dbWrite(`mutation { customer_deleteMany(where: ${perfCustomers}) }`);
  // Children first: clear the parent links, then delete.
  await dbWrite(`mutation { member_updateMany(where: ${perfMembers}, data: { parentId: null }) }`);
  await dbWrite(`mutation { member_deleteMany(where: ${perfMembers}) }`);
  console.log(JSON.stringify({ cleaned: true, left: { members: await count("members", perfMembers), customers: await count("customers", perfCustomers) } }));
  process.exit(0);
}
if (existing.members > 0 || existing.customers > 0) throw new Error("PERF rows already exist; run --clean first.");

// SQL Connect rejects an insertMany payload over 100 values (rows x fields), so a member row (more fields) needs a smaller batch.
async function insertMany(type: "Member" | "Customer", table: "member" | "customer", rows: Array<Record<string, unknown>>) {
  const batch = type === "Member" ? 8 : 25;
  for (let i = 0; i < rows.length; i += batch) {
    await dbWrite(`mutation($d: [${type}_Data!]!) { ${table}_insertMany(data: $d) }`, { d: rows.slice(i, i + batch) });
  }
}

// Seller tree by level so every parent exists before its children.
type Level = { designation: "SVD" | "SSM" | "SM" | "OST"; share: number; parents: string[] };
const levels: Level[] = [
  { designation: "SVD", share: 0.03, parents: [] }, { designation: "SSM", share: 0.1, parents: [] },
  { designation: "SM", share: 0.2, parents: [] }, { designation: "OST", share: 0.67, parents: [] },
];
const branchOf = new Map<string, string>();
let serial = 0;
const made: Array<{ id: string; designation: string }> = [];
for (let l = 0; l < levels.length; l += 1) {
  const level = levels[l];
  const n = Math.max(1, Math.round(SELLERS * level.share));
  const rows: Array<Record<string, unknown>> = [];
  for (let i = 0; i < n; i += 1) {
    serial += 1;
    const id = newId();
    const parentId = l === 0 ? null : levels[l - 1].parents[i % levels[l - 1].parents.length];
    const branchId = l === 0 ? `branch-perf-${serial}` : branchOf.get(parentId!)!;
    branchOf.set(id, branchId);
    const email = `perf.seller.${serial}@example.com`;
    const { columns, details } = memberColumns({
      id, displayName: `PERF Seller ${serial}`, designation: level.designation, branchId, parentId, status: "active", teamName: l === 0 ? `PERF Team ${serial}` : null,
      referralCode: null, aaNumber: null, parentHistory: [],
      sellerProfile: { firstName: "PERF", middleName: null, lastName: `Seller${serial}`, suffix: null, mobileNumber: `0917${String(serial).padStart(7, "0")}`, dateOfBirth: "1990-01-01", email, profilePhotoName: null, profilePhotoUrl: null, address: { street: "1 Perf Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027" }, governmentIdType: "Passport", governmentIdNumber: `PF${serial}`, cardApplicationDate: "2026-01-01", programCategory: "non_vip_client", vipCardLevel: "B1", gender: "Male", civilStatus: "Single", sellerSource: "manual-admin", originalAccreditationDate: "2026-01-01", expiryDate: "2027-01-01" },
    } as never);
    rows.push({ id, ...columns, details, rowVersion: 0 });
    level.parents.push(id);
    made.push({ id, designation: level.designation });
  }
  await insertMany("Member", "member", rows);
  console.log(`inserted ${n} ${level.designation}`);
}

const statuses = ["draft", "draft", "submitted", "sent_back", "rejected", ...Array<string>(14).fill("approved"), "active_member"];
const customers: Array<Record<string, unknown>> = [];
for (let i = 0; i < CUSTOMERS; i += 1) {
  const day = new Date(Date.UTC(2026, 3, 1) + (i % 240) * 86_400_000).toISOString().slice(0, 10);
  const { columns, profile } = customerColumns({
    id: newId(), displayName: `PERF Customer ${i + 1}`, branchId: "branch-perf-1", ownerMemberId: null, status: statuses[i % statuses.length], createdAt: day, submittedAt: null,
    firstName: "PERF", lastName: `Customer${i + 1}`, email: `perf.customer.${i + 1}@example.com`, mobileNumber: `0918${String(i + 1).padStart(7, "0")}`, street: "1 Perf Street",
    address: { street: "1 Perf Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027" },
  } as never);
  customers.push({ id: newId(), ...columns, profile });
}
await insertMany("Customer", "customer", customers);
console.log(JSON.stringify({ done: true, members: await count("members", perfMembers), customers: await count("customers", perfCustomers) }));
