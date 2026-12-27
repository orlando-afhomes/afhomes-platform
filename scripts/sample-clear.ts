// Remove local sample records only. Default to a dry run.
import { readFileSync } from "node:fs";
import { getAuth } from "firebase-admin/auth";
import { getStorage } from "firebase-admin/storage";
import { SAMPLE_ALLOWANCE_START, isProtectedEmail, isSampleEmail } from "@/data/seed/sample-marker";
import { assertSeedTarget } from "@/data/seed/target-guard";
import { listAll } from "@/server/db";
import { getAdminApp } from "@/server/firebase-admin";

const project = process.env.FIREBASE_PROJECT_ID ?? "";
const host = process.env.DATA_CONNECT_EMULATOR_HOST ?? "";
for (const target of [host, process.env.FIREBASE_AUTH_EMULATOR_HOST, process.env.FIREBASE_STORAGE_EMULATOR_HOST]) {
  assertSeedTarget({ project, host: target ?? "" });
}
const service = process.env.DATA_CONNECT_SERVICE_ID ?? "afhomes";
const location = process.env.DATA_CONNECT_LOCATION ?? "asia-southeast1";
const endpoint = `http://${host}/v1/projects/${project}/locations/${location}/services/${service}:executeGraphql`;
const apply = process.argv.includes("--apply");

async function gql<T>(query: string): Promise<T> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer owner" },
    body: JSON.stringify({ query }),
  });
  const result = await response.json() as { data?: T; errors?: { message: string }[] };
  if (!response.ok || !result.data || result.errors?.length) {
    throw new Error(result.errors?.map(({ message }) => message).join("; ") || `SQL Connect returned HTTP ${response.status}.`);
  }
  return result.data;
}

type Person = { id: string; email: string | null };
type Account = Person & { firebaseUid: string | null };
const superRole = 'role: { eq: "super_admin" }, status: { eq: "active" }';
const [userAccounts, staffMembers, members, customers, supers] = await Promise.all([
  listAll<Account>("userAccounts", "id email firebaseUid"),
  listAll<Person>("staffMembers", "id email"),
  listAll<Person>("members", "id email: normalizedEmail"),
  listAll<Person>("customers", "id email: normalizedEmail"),
  listAll<{ user: { id: string } }>("roleAssignments", "user { id }", { where: `{ ${superRole} }`, orderBy: "[{ role: ASC }]" }),
]);

const superIds = new Set(supers.map(({ user }) => user.id));
const protectedUid = (uid: string | null) => uid === "sample-super-orlando" || uid === "sample-super-claud";
const protectedAccounts = userAccounts.filter((row) => isProtectedEmail(row.email) || superIds.has(row.id) || protectedUid(row.firebaseUid));
const protectedUids = new Set(protectedAccounts.flatMap(({ firebaseUid }) => firebaseUid ? [firebaseUid] : []));
const sampleAccounts = userAccounts.filter(({ email }) => isSampleEmail(email));
if (sampleAccounts.some((row) => protectedAccounts.includes(row))) throw new Error("A protected Super Administrator has a sample email. No data was cleared.");

const list = (values: readonly string[]) => JSON.stringify(values);
const idIn = (ids: readonly string[]) => `{ id: { in: ${list(ids)} } }`;
const related = (field: string, ids: readonly string[]) => `{ ${field}: ${idIn(ids)} }`;
const either = (where: string[]) => where.length === 1 ? where[0] : `{ _or: [${where.join(", ")}] }`;
const tableName = (type: string) => type[0].toLowerCase() + type.slice(1);
const plural = (table: string) => table.endsWith("y") ? `${table.slice(0, -1)}ies` : /(Batch|Access)$/.test(table) ? `${table}es` : `${table}s`;

// A child is owned by the relationship named here. Other links are checked separately.
const owned = new Map<string, string[]>([
  ["userAccount", sampleAccounts.map(({ id }) => id)],
  ["staffMember", staffMembers.filter(({ email }) => isSampleEmail(email)).map(({ id }) => id)],
  ["member", members.filter(({ email }) => isSampleEmail(email)).map(({ id }) => id)],
  ["customer", customers.filter(({ email }) => isSampleEmail(email)).map(({ id }) => id)],
]);
const deletes = new Map<string, { where: string; count: number }>();
for (const [table, ids] of owned) deletes.set(table, { where: idIn(ids), count: ids.length });

async function include(table: string, parents: [field: string, table: string][], keyField = "id", requireAll = false) {
  const links = parents.map(([field, parent]) => related(field, owned.get(parent) ?? []));
  const where = requireAll ? `{ _and: [${links.join(", ")}] }` : either(links);
  const rows = parents.some(([, parent]) => owned.get(parent)?.length)
    ? await listAll<{ id?: string }>(plural(table), keyField, { where, orderBy: `[{ ${keyField}: ASC }]` })
    : [];
  if (keyField === "id") owned.set(table, rows.map(({ id }) => id!));
  deletes.set(table, { where: keyField === "id" ? idIn(owned.get(table)!) : where, count: rows.length });
}

// Parents first for selection. Deletion uses the reverse order.
await include("contract", [["customer", "customer"]]);
await include("sale", [["contract", "contract"], ["customer", "customer"]], "id", true);
await include("payment", [["contract", "contract"], ["customer", "customer"]], "id", true);
await include("membership", [["contract", "contract"], ["customer", "customer"]], "id", true);
await include("igpSale", [["customer", "customer"]]);
await include("igpBuyerMembership", [["sale", "igpSale"], ["customer", "customer"]], "id", true);
await include("commission", [["sale", "sale"], ["contract", "contract"], ["igpSale", "igpSale"]]);
await include("commissionClawback", [["commission", "commission"], ["sale", "sale"], ["igpSale", "igpSale"]]);
await include("saleAdjustment", [["sale", "sale"]]);
await include("paymentAdjustment", [["payment", "payment"]]);
await include("unmatchedReceipt", [["matchedPayment", "payment"]]);
await include("stayPointsLedgerEntry", [["membership", "membership"]], "tranche");
await include("stayPointsWaiver", [["membership", "membership"]]);
await include("resortSpend", [["membership", "membership"]]);
await include("portalAccess", [["membership", "membership"]]);
await include("portalSession", [["access", "portalAccess"]]);
await include("accreditation", [["member", "member"]]);
await include("accreditationNumber", [["accreditation", "accreditation"], ["member", "member"]], "id", true);
await include("igpAccreditation", [["member", "member"]]);
await include("commissionRateSetting", [["member", "member"]], "product");
await include("allowanceOverride", [["member", "member"]]);
await include("payrollProfile", [["member", "member"]], "position");
const sampleRatePeriods = await listAll<{ id: string }>("commissionRatePeriods", "id", { where: "{ sample: { eq: true } }" });
deletes.set("commissionRatePeriod", { where: "{ sample: { eq: true } }", count: sampleRatePeriods.length });
// Version 1 is the untouched seed row; a row edited in Allowance Rates has a later version and is kept.
const datedAllowances = `{ startMonth: { eq: "${SAMPLE_ALLOWANCE_START}" }, version: { eq: 1 } }`;
const sampleAllowancePeriods = await listAll<{ position: string }>("allowanceRatePeriods", "position", { where: datedAllowances });
deletes.set("allowanceRatePeriod", { where: datedAllowances, count: sampleAllowancePeriods.length });
await include("allowanceReview", [["member", "member"]]);
await include("seatVacancy", [["seatMember", "member"]]);
await include("roleAssignment", [["user", "userAccount"]], "role");
await include("idempotencyRecord", [["user", "userAccount"]], "operation");
await include("accountStatusEvent", [["account", "userAccount"]]);
await include("auditEvent", [["actor", "userAccount"]]);

// A reference alone never makes a row a sample. Check every incoming schema relation
// for surviving rows, including new FK fields added after this script was written.
const schema = readFileSync(new URL("../dataconnect/schema/schema.gql", import.meta.url), "utf8");
const preflight: { table: string; where: string; select: string }[] = [];
for (const [, type, attributes, body] of schema.matchAll(/^type (\w+) ([^\n]*?@table[^\n]*?) \{\r?\n([\s\S]*?)^\}/gm)) {
  const table = tableName(type);
  const select = /@table\(key: \["(\w+)"/.exec(attributes)?.[1] ?? "id";
  const fieldSelection = new RegExp(`^  ${select}: (\\w+)`, "m").exec(body)?.[1];
  const selection = fieldSelection && schema.includes(`type ${fieldSelection} @table`) ? `${select} { id }` : select;
  for (const [, field, targetType] of body.matchAll(/^  (\w+): (\w+)!?/gm)) {
    const ids = owned.get(tableName(targetType));
    if (!ids?.length) continue;
    const references = related(field, ids);
    const deleting = deletes.get(table);
    preflight.push({ table, where: deleting?.count ? `{ _and: [${references}, { _not: ${deleting.where} }] }` : references, select: selection });
  }
}
if (!schema.includes("type UserAccount @table") || (owned.get("member")?.length && preflight.length === 0)) throw new Error("Could not inspect the SQL Connect schema.");
const staffIds = owned.get("staffMember")!;
if (staffIds.length) preflight.push({ table: "department", where: `{ headStaffId: { in: ${list(staffIds)} } }`, select: "id" });
if (sampleAccounts.length) preflight.push({ table: "roleAssignment", where: `{ user: ${idIn(sampleAccounts.map(({ id }) => id))}, ${superRole} }`, select: "role" });
const blocked = new Set<string>();
// SQL Connect limits the number of fields in a single operation.
for (let start = 0; start < preflight.length; start += 12) {
  const batch = preflight.slice(start, start + 12);
  const fields = batch.map(({ table, where, select }, index) => `check${index}: ${plural(table)}(where: ${where}, limit: 1) { ${select} }`);
  const conflicts = await gql<Record<string, unknown[]>>(`query { ${fields.join("\n")} }`);
  batch.forEach(({ table }, index) => { if (conflicts[`check${index}`].length) blocked.add(table); });
}
// Payout lists store their record links in JSON instead of foreign keys.
const payoutIds = new Set(["member", "commission", "commissionClawback", "sale", "igpSale"].flatMap((table) => owned.get(table) ?? []));
if (payoutIds.size) {
  const payoutLists = await listAll<object>("commissionPayoutLists", "entries approvedCommissionIds offsets");
  const refersToSample = (value: unknown): boolean => typeof value === "string" ? payoutIds.has(value)
    : !!value && typeof value === "object" && Object.values(value).some(refersToSample);
  if (payoutLists.some(refersToSample)) blocked.add("commissionPayoutList");
}
if (blocked.size) throw new Error(`Cannot clear sample data: protected or non-sample records reference it (${[...blocked].join(", ")}).`);

const app = getAdminApp();
const auth = getAuth(app);
const uidOwners = new Map(userAccounts.flatMap((row) => row.firebaseUid ? [[row.firebaseUid, row] as const] : []));
const authIds: string[] = [];
let pageToken: string | undefined;
do {
  const page = await auth.listUsers(1000, pageToken);
  for (const { uid, email } of page.users) {
    const owner = uidOwners.get(uid);
    if (!isSampleEmail(email) && !(owner && sampleAccounts.includes(owner))) continue;
    if (protectedUid(uid) || protectedUids.has(uid) || isProtectedEmail(email) || !isSampleEmail(email) || (owner && !isSampleEmail(owner.email))) {
      throw new Error(`Auth user ${uid} has protected or inconsistent ownership. No data was cleared.`);
    }
    authIds.push(uid);
  }
  pageToken = page.pageToken;
} while (pageToken);

const bucket = getStorage(app).bucket();
const prefixes = [...owned.get("payment")!.map((id) => `payments/${id}/`), ...owned.get("portalAccess")!.map((id) => `portal/${id}/`)];
const files = (await Promise.all(prefixes.map(async (prefix) => (await bucket.getFiles({ prefix }))[0]))).flat();
const counts = Object.fromEntries([...deletes].map(([table, { count }]) => [plural(table), count]));
const kept = [...new Set([...protectedAccounts.map(({ email }) => email), ...staffMembers.filter(({ email }) => isProtectedEmail(email)).map(({ email }) => email)])];
console.log("Protected accounts kept:", kept);
console.log("Protected staff kept:", staffMembers.filter(({ email }) => isProtectedEmail(email)).map(({ email }) => email));
if (!apply) {
  console.log("Would delete:", { ...counts, authUsers: authIds.length, privateFiles: files.length });
  console.log("Dry run only. Re-run with --apply to delete.");
} else {
  const operations = [...deletes].reverse().filter(([, { count }]) => count > 0);
  if (operations.length) {
    // Accounts point to staff and members, so delete accounts before those people.
    const people = operations.filter(([table]) => table === "staffMember" || table === "member");
    const ordered = [...operations.filter((op) => !people.includes(op)), ...people];
    const roots = [["userAccount", "email", sampleAccounts], ["staffMember", "email", staffMembers], ["member", "normalizedEmail", members], ["customer", "normalizedEmail", customers]] as const;
    const rootChecks = roots.flatMap(([table, emailField, rows]) => {
      const selected = rows.filter((row) => owned.get(table)!.includes(row.id));
      return selected.length ? [`${plural(table)}(where: { _or: [${selected.map(({ id, email }) => `{ id: { eq: ${JSON.stringify(id)} }, ${emailField}: { eq: ${JSON.stringify(email)} } }`).join(", ")}] }) @check(expr: "this.size() == ${selected.length}", message: "Sample ownership changed. Re-run cleanup.") { id }`] : [];
    });
    if (sampleAccounts.length) rootChecks.push(`roleAssignments(where: { user: ${idIn(sampleAccounts.map(({ id }) => id))}, ${superRole} }) @check(expr: "this.size() == 0", message: "A sample account is now protected.") { role }`);
    const results = await gql<Record<string, number>>(`mutation @transaction {
      query @redact { ${rootChecks.join("\n")} }
      ${ordered.map(([table, { where }]) => `${table}: ${table}_deleteMany(where: ${where})`).join("\n")}
    }`);
    // Delete the selected team in one statement so its internal parent links disappear together.
    for (const [table, { count }] of ordered) {
      if (results[table] !== count) throw new Error(`Expected to delete ${count} ${plural(table)}; SQL Connect deleted ${results[table]}. Re-run the preview.`);
      counts[plural(table)] = results[table];
    }
  }
  let authDeleted = 0;
  let authFailure: unknown;
  for (let index = 0; index < authIds.length; index += 1000) {
    try {
      const result = await auth.deleteUsers(authIds.slice(index, index + 1000));
      authDeleted += result.successCount;
      if (result.failureCount) authFailure = result.errors[0]?.error;
    } catch (error) {
      authFailure = error;
    }
  }
  const receiptResults = await Promise.allSettled(files.map((file) => file.delete({ ignoreNotFound: true })));
  const failedFiles = files.filter((_, index) => receiptResults[index].status === "rejected").map(({ name }) => name);
  console.log("Deleted:", { ...counts, authUsers: authDeleted, privateFiles: files.length - failedFiles.length });
  const errors = [];
  if (authFailure) errors.push(`Some Auth deletions failed. Re-run cleanup to retry: ${String(authFailure)}`);
  if (failedFiles.length) errors.push(`These local files could not be removed: ${failedFiles.join(", ")}`);
  if (errors.length) throw new Error(errors.join("\n"));
}
