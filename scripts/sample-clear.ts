// Remove local sample records only. Default to a dry run.
import { readFileSync } from "node:fs";
import { getAuth } from "firebase-admin/auth";
import { getStorage } from "firebase-admin/storage";
import { idIn, plural, selectSample } from "@/data/seed/sample-graph";
import { SAMPLE_ALLOWANCE_START, SUPER_ROLE_WHERE, isProtectedEmail, isSampleEmail } from "@/data/seed/sample-marker";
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
const [userAccounts, staffMembers, members, customers, supers] = await Promise.all([
  listAll<Account>("userAccounts", "id email firebaseUid"),
  listAll<Person>("staffMembers", "id email"),
  listAll<Person>("members", "id email: normalizedEmail"),
  listAll<Person>("customers", "id email: normalizedEmail"),
  listAll<{ user: { id: string } }>("roleAssignments", "user { id }", { where: `{ ${SUPER_ROLE_WHERE} }`, orderBy: "[{ role: ASC }]" }),
]);

const superIds = new Set(supers.map(({ user }) => user.id));
const protectedUid = (uid: string | null) => uid === "sample-super-orlando" || uid === "sample-super-claud";
const protectedAccounts = userAccounts.filter((row) => isProtectedEmail(row.email) || superIds.has(row.id) || protectedUid(row.firebaseUid));
const protectedUids = new Set(protectedAccounts.flatMap(({ firebaseUid }) => firebaseUid ? [firebaseUid] : []));
const sampleAccounts = userAccounts.filter(({ email }) => isSampleEmail(email));
if (sampleAccounts.some((row) => protectedAccounts.includes(row))) throw new Error("A protected Super Administrator has a sample email. No data was cleared.");

const staffIds = staffMembers.filter(({ email }) => isSampleEmail(email)).map(({ id }) => id);
const { owned, deletes } = await selectSample({
  listAll, query: gql, staffIds, sampleAccountIds: sampleAccounts.map(({ id }) => id),
  schema: readFileSync(new URL("../dataconnect/schema/schema.gql", import.meta.url), "utf8"),
  roots: [
    ["userAccount", sampleAccounts.map(({ id }) => id)],
    ["staffMember", staffIds],
    ["member", members.filter(({ email }) => isSampleEmail(email)).map(({ id }) => id)],
    ["customer", customers.filter(({ email }) => isSampleEmail(email)).map(({ id }) => id)],
  ],
});
const sampleRatePeriods = await listAll<{ id: string }>("commissionRatePeriods", "id", { where: "{ sample: { eq: true } }" });
deletes.set("commissionRatePeriod", { where: "{ sample: { eq: true } }", count: sampleRatePeriods.length });
// Version 1 is the untouched seed row; a row edited in Allowance Rates has a later version and is kept.
const datedAllowances = `{ startMonth: { eq: "${SAMPLE_ALLOWANCE_START}" }, version: { eq: 1 } }`;
const sampleAllowancePeriods = await listAll<{ position: string }>("allowanceRatePeriods", "position", { where: datedAllowances });
deletes.set("allowanceRatePeriod", { where: datedAllowances, count: sampleAllowancePeriods.length });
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
const prefixes = [...owned.get("payment")!.map((id) => `payments/${id}/`), ...owned.get("portalAccess")!.map((id) => `portal/${id}/`), ...owned.get("portalReceipt")!.map((id) => `portal-receipts/${id}/`)];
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
    if (sampleAccounts.length) rootChecks.push(`roleAssignments(where: { user: ${idIn(sampleAccounts.map(({ id }) => id))}, ${SUPER_ROLE_WHERE} }) @check(expr: "this.size() == 0", message: "A sample account is now protected.") { role }`);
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
