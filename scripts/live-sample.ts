// Adds or removes SAMPLE records on the live database, or on the test emulator to rehearse.
// Rehearse: npm run live:sample [-- --apply] [-- --remove --apply]
// Live:     npm run live:sample -- --project afhomes-platform [--remove] [--apply]
// Without --apply nothing is written. Needs the signed-in Firebase CLI; no key is saved.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildHistory, buildSamplePeople, type SampleRow } from "@/data/seed/history";
import { liveTarget, REHEARSAL_HOST } from "@/data/seed/live-target";
import { idIn, plural, selectSample, type ListRows } from "@/data/seed/sample-graph";
import { SUPER_ROLE_WHERE, isSampleEmail } from "@/data/seed/sample-marker";

const target = liveTarget(process.argv.slice(2));
const config = target.live ? "firebase-production.json" : "firebase.test.json";
const schemaFile = target.live ? "dataconnect-production/schema/schema.gql" : "dataconnect/schema/schema.gql";
const env = { ...process.env };
if (target.live) delete env.FIREBASE_DATA_CONNECT_EMULATOR_HOST;
else env.FIREBASE_DATA_CONNECT_EMULATOR_HOST = REHEARSAL_HOST;

const work = mkdtempSync(join(tmpdir(), "live-sample-"));
process.on("exit", () => rmSync(work, { recursive: true, force: true }));
type Json = Record<string, unknown>;

/** One GraphQL operation through the Firebase CLI. */
async function query<T>(document: string, variables?: Json): Promise<T> {
  const file = join(work, "operation.gql");
  writeFileSync(file, document);
  const args = [resolve("node_modules/firebase-tools/lib/bin/firebase.js"), "dataconnect:execute", file, "--no-debug-details", "--config", config, "--project", target.project, "--service", "afhomes", "--location", "asia-southeast1"];
  if (variables) {
    writeFileSync(join(work, "variables.json"), JSON.stringify(variables));
    args.push("--vars", `@${join(work, "variables.json")}`);
  }
  const run = spawnSync(process.execPath, args, { env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  // On Windows the CLI can crash while closing, after it has printed the reply, so the reply decides.
  const out = run.stdout ?? "";
  let reply: { data?: T; errors?: { message: string }[] } | undefined;
  try {
    reply = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
  } catch {
    reply = undefined;
  }
  if (!reply?.data || reply.errors?.length) {
    throw new Error([...new Set((reply?.errors ?? []).map(({ message }) => message))].slice(0, 3).join("; ") || `No reply from SQL Connect: ${(run.stderr || out).slice(-1500)}`);
  }
  return reply.data;
}

const LIMIT = 5000;
const listAll: ListRows = async <T>(field: string, selection: string, options: { where?: string; orderBy?: string } = {}) => {
  const where = options.where ? `where: ${options.where}, ` : "";
  const data = await query<Record<string, T[]>>(`query { ${field}(${where}limit: ${LIMIT}) { ${selection} } }`);
  if (data[field].length === LIMIT) throw new Error(`Too many ${field} to read in one request.`);
  return data[field];
};

const field = (type: string) => type[0].toLowerCase() + type.slice(1);

/** Parents before the rows that point at them. */
const ORDER = ["UserAccount", "Member", "PayrollProfile", "IgpProject", "IgpUnit", "Customer", "Contract", "Sale", "SaleAdjustment", "Payment", "Membership", "IgpSale", "IgpBuyerMembership", "Commission", "ResortSpend"];
/** SQL Connect turns one operation into one statement, so the rows go in small transactions. */
const BATCH = 50;

async function insertAll(rows: readonly SampleRow[]) {
  const unknown = rows.find((row) => !ORDER.includes(row.type));
  if (unknown) throw new Error(`No insert order for ${unknown.type}. Nothing was added.`);
  const sorted = [...rows].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
  for (let start = 0; start < sorted.length; start += BATCH) {
    const batch = sorted.slice(start, start + BATCH);
    await query(
      `mutation(${batch.map(({ type }, i) => `$d${i}: ${type}_Data!`).join(", ")}) @transaction {
        ${batch.map(({ type }, i) => `r${i}: ${field(type)}_insert(data: $d${i})`).join("\n")}
      }`,
      Object.fromEntries(batch.map((row, i) => [`d${i}`, row.data])),
    );
    console.log(`Written ${start + batch.length} of ${sorted.length}.`);
  }
}

type Person = { id: string; email: string | null };
async function sampleRoots() {
  const [accounts, members, customers, staff, projects] = [
    await listAll<Person & { firebaseUid: string | null }>("userAccounts", "id email firebaseUid"),
    await listAll<Person>("members", "id email: normalizedEmail"),
    await listAll<Person>("customers", "id email: normalizedEmail"),
    await listAll<Person>("staffMembers", "id email"),
    await listAll<{ id: string; name: string }>("igpProjects", "id name"),
  ];
  return {
    accounts: accounts.filter(({ email }) => isSampleEmail(email)),
    members: members.filter(({ email }) => isSampleEmail(email)),
    customers: customers.filter(({ email }) => isSampleEmail(email)),
    staff: staff.filter(({ email }) => isSampleEmail(email)),
    projects: projects.filter(({ name }) => name.startsWith("Sample ")),
    realCustomers: customers.filter(({ email }) => !isSampleEmail(email)).length,
    projectCount: projects.length,
  };
}

async function add() {
  const roots = await sampleRoots();
  if (roots.accounts.length || roots.members.length || roots.customers.length || roots.projects.length) throw new Error("Sample records are already there. Remove them first. Nothing was added.");
  const state = await query<Record<string, { _count: number }[]>>("query { contracts { _count } sales { _count } closedMonths { _count } commissionPayoutLists { _count } }");
  const used = Object.entries(state).filter(([, rows]) => rows[0]?._count);
  if (roots.realCustomers || roots.projectCount || used.length) throw new Error("The database already has real business records. Nothing was added.");

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  const people = buildSamplePeople(today);
  const outlets = await listAll<{ id: string; key: string }>("outlets", "id key");
  const reserved = await listAll<{ month: string | null; sequence: number | null }>("issuedNumberReservations", "month sequence", { where: '{ numberType: { eq: "VIP" } }' });
  const payments = await listAll<{ referenceNo: string | null }>("payments", "referenceNo");
  const history = buildHistory({
    today, members: people.members, staff: people.staff, outletIds: new Map(outlets.map((row) => [row.key, row.id])),
    taken: { vip: reserved, customerNumbers: [], paymentReferences: payments.map((row) => row.referenceNo) }, markNames: true,
  });
  const rows = [...people.rows, ...history.rows];
  const counts: Record<string, number> = {};
  for (const row of rows) counts[row.type] = (counts[row.type] ?? 0) + 1;
  const pesos = (type: string, key: string, status?: string) => rows.filter((row) => row.type === type && (!status || row.data.status === status)).reduce((sum, row) => sum + Number(row.data[key]), 0) / 100;
  console.log("Records:", counts, "Total:", rows.length);
  console.log("From", history.summary.from, "to", today);
  console.log("Money (PHP):", { salesValue: pesos("Sale", "valueCentavos"), verifiedPayments: pesos("Payment", "amountCentavos", "verified"), commissions: pesos("Commission", "amountCentavos") });
  if (!target.apply) return console.log("Dry run only. Nothing was written.");
  try {
    await insertAll(rows);
  } catch (error) {
    console.error("Adding failed. Removing what was written.");
    await remove().catch((cleanup) => console.error("Removal also failed. Run again with --remove --apply.", cleanup));
    throw error;
  }
  console.log("Added.");
}

/** A sample customer's records are removed with them, so a real seller's work on one has to be moved or deleted first. */
async function assertNoRealSellers(sellers: ReadonlySet<string>, customers: ReadonlySet<string>) {
  type Deal = { customer: { id: string } | null; sellerMember: { id: string } | null; referrerMember?: { id: string } | null };
  const [contracts, sales, igpSales] = [
    await listAll<Deal>("contracts", "customer { id } sellerMember { id }"),
    await listAll<Deal>("sales", "customer { id } sellerMember { id } referrerMember { id }"),
    await listAll<Deal>("igpSales", "customer { id } sellerMember { id } referrerMember { id }"),
  ];
  const real = (member?: { id: string } | null) => Boolean(member) && !sellers.has(member!.id);
  const found = [...contracts, ...sales, ...igpSales].filter((deal) => deal.customer && customers.has(deal.customer.id) && (real(deal.sellerMember) || real(deal.referrerMember))).length;
  if (found) throw new Error(`A real seller is on ${found} record(s) of sample customers. Nothing was removed.`);
}

async function remove() {
  const roots = await sampleRoots();
  const ids = (rows: { id: string }[]) => rows.map(({ id }) => id);
  if (roots.staff.length) throw new Error("A staff record uses the sample email domain. The live sample adds none, so nothing was removed.");
  const supers = await listAll<{ user: { id: string } }>("roleAssignments", "user { id }", { where: `{ ${SUPER_ROLE_WHERE} }` });
  if (roots.accounts.some((row) => supers.some(({ user }) => user.id === row.id))) throw new Error("A Super Administrator has a sample email. Nothing was removed.");
  if (roots.accounts.some((row) => row.firebaseUid)) throw new Error("A sample account has a sign-in. The live sample adds none, so nothing was removed.");
  await assertNoRealSellers(new Set(ids(roots.members)), new Set(ids(roots.customers)));
  const units = roots.projects.length ? await listAll<{ id: string }>("igpUnits", "id", { where: `{ project: ${idIn(ids(roots.projects))} }` }) : [];
  const { deletes } = await selectSample({
    listAll, query, staffIds: [], sampleAccountIds: ids(roots.accounts), schema: readFileSync(schemaFile, "utf8"),
    roots: [["userAccount", ids(roots.accounts)], ["igpProject", ids(roots.projects)], ["igpUnit", ids(units)], ["member", ids(roots.members)], ["customer", ids(roots.customers)]],
  });
  const operations = [...deletes].reverse().filter(([, { count }]) => count > 0);
  console.log("Would delete:", Object.fromEntries(operations.map(([table, { count }]) => [plural(table), count])));
  if (!target.apply) return console.log("Dry run only. Nothing was deleted.");
  if (!operations.length) return console.log("Nothing to delete.");
  // Accounts point to members, so delete sellers last.
  const ordered = [...operations.filter(([table]) => table !== "member"), ...operations.filter(([table]) => table === "member")];
  const results = await query<Record<string, number>>(`mutation @transaction {
    ${ordered.map(([table, { where }]) => `${table}: ${table}_deleteMany(where: ${where})`).join("\n")}
  }`);
  for (const [table, { count }] of ordered) if (results[table] !== count) throw new Error(`Expected to delete ${count} ${plural(table)}; deleted ${results[table]}. Run the preview again.`);
  console.log("Deleted.");
}

console.log(target.live ? "LIVE database: afhomes-platform" : `Rehearsal on the test emulator ${REHEARSAL_HOST}`);
await (target.remove ? remove() : add());
