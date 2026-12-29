// Adds a year of backdated SAMPLE records on top of the local emulator. Nothing is wiped.
// Dry run: npm run db:sample:history   Write: npm run db:sample:history -- --apply
// Add --month to keep every record inside the current month; it also adds any missing sample sellers.
// `npm run db:sample:clear` removes the people and their records again.
import { createSeedClock } from "@/data/seed/anchor";
import { buildHistory, buildSamplePeople, SAMPLE_ALIASES } from "@/data/seed/history";
import { SAMPLE_EMAIL_DOMAIN, isSampleEmail } from "@/data/seed/sample-marker";
import { assertSeedTarget } from "@/data/seed/target-guard";
import type { OrgMember } from "@/modules/organization/types";

const project = process.env.FIREBASE_PROJECT_ID ?? "";
const host = process.env.DATA_CONNECT_EMULATOR_HOST ?? "";
assertSeedTarget({ project, host });
const endpoint = `http://${host}/v1/projects/${project}/locations/${process.env.DATA_CONNECT_LOCATION ?? "asia-southeast1"}/services/${process.env.DATA_CONNECT_SERVICE_ID ?? "afhomes"}:executeGraphql`;
const apply = process.argv.includes("--apply");
const thisMonthOnly = process.argv.includes("--month");

type Json = Record<string, unknown>;
async function gql(query: string, variables?: Json): Promise<Json> {
  const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer owner" }, body: JSON.stringify({ query, variables }) });
  const body = (await response.json()) as { data?: Json; errors?: Array<{ message: string }> };
  if (body.errors?.length) throw new Error(body.errors.map((error) => error.message).join("; "));
  return body.data ?? {};
}
async function insert(type: string, data: Json): Promise<void> {
  await gql(`mutation($d: ${type}_Data!) { ${type[0].toLowerCase() + type.slice(1)}_insert(data: $d) }`, { d: data });
}

// --------------------------------------------------------------------------- What is already there
type MemberRow = { id: string; displayName: string; designation: OrgMember["designation"]; branchId: string; parentId: string | null; normalizedEmail: string | null };
const existing = (await gql(`query {
  members { id displayName designation branchId parentId normalizedEmail }
  userAccounts { id email }
  customers { customerNumber normalizedEmail }
  contracts { vipMonth vipSequence }
  payments { referenceNo }
  outlets { id key }
  igpProjects { id }
}`)) as unknown as {
  members: MemberRow[]; userAccounts: { id: string; email: string }[]; customers: { customerNumber: string | null; normalizedEmail: string | null }[];
  contracts: { vipMonth: string | null; vipSequence: number | null }[]; payments: { referenceNo: string | null }[]; outlets: { id: string; key: string }[]; igpProjects: unknown[];
};
if (existing.customers.some((row) => row.normalizedEmail?.startsWith("history."))) throw new Error("History records are already there. Run `npm run db:sample:clear -- --apply` and reseed to start over.");
if (existing.igpProjects.length) throw new Error("Property projects already exist. Nothing was added.");

const memberByEmail = (name: string) => {
  const member = existing.members.find((row) => row.normalizedEmail === `${name}@${SAMPLE_EMAIL_DOMAIN}`);
  if (!member || !isSampleEmail(member.normalizedEmail)) throw new Error(`Sample member ${name} is missing. Nothing was added.`);
  return member;
};
const userByEmail = (name: string) => {
  const user = existing.userAccounts.find((row) => row.email === `${name}@${SAMPLE_EMAIL_DOMAIN}`);
  if (!user) throw new Error(`Sample account ${name} is missing. Nothing was added.`);
  return user.id;
};

const today = createSeedClock().today;
const built = buildSamplePeople(today);
const missing = thisMonthOnly ? [...built.members].filter(([name]) => !existing.members.some((row) => row.normalizedEmail === `${name}@${SAMPLE_EMAIL_DOMAIN}`)) : [];
// A new sample seller reports to the sponsor already there, when there is one.
const kept = new Map([...built.members].flatMap(([name, member]) => {
  const found = existing.members.find((row) => row.normalizedEmail === `${name}@${SAMPLE_EMAIL_DOMAIN}`);
  return found ? [[member.id, found.id] as const] : [];
}));
const newIds = new Set(missing.map(([, member]) => member.id));
const newRows = built.rows
  .filter((row) => (row.type === "Member" && newIds.has(row.data.id as string)) || (row.type === "PayrollProfile" && newIds.has(row.data.memberId as string)))
  .map((row) => (kept.has(row.data.parentId as string) ? { ...row, data: { ...row.data, parentId: kept.get(row.data.parentId as string) } } : row));
const added = new Map(missing.map(([name, member]) => [name, { ...member, parentId: kept.get(member.parentId ?? "") ?? member.parentId }]));
const people = new Map(Object.values(SAMPLE_ALIASES).map((name) => [name, added.get(name) ?? memberByEmail(name)]));
const history = buildHistory({
  today, members: people, thisMonthOnly,
  staff: { admin: userByEmail("antonio.reyes"), clerk: userByEmail("beatriz.lopez"), finance: userByEmail("diana.cruz"), gsd: userByEmail("carlos.mendoza") },
  outletIds: new Map(existing.outlets.map((row) => [row.key, row.id])),
  taken: {
    vip: existing.contracts.map((row) => ({ month: row.vipMonth, sequence: row.vipSequence })),
    customerNumbers: existing.customers.map((row) => row.customerNumber),
    paymentReferences: existing.payments.map((row) => row.referenceNo),
  },
});
console.log("History to add:", history.summary, "New sample sellers:", [...added.keys()]);
if (!apply) {
  console.log("Dry run only. Re-run with --apply to add the records.");
  process.exit(0);
}

for (const row of [...newRows, ...history.rows]) await insert(row.type, row.data);
for (const data of history.igpAccreditations) await insert("IgpAccreditation", data);

// Sample leaders were appointed mid-year; move their start to January so every month has figures.
const profiles = (await gql(`query { payrollProfiles { member { id } appointmentDate } }`)).payrollProfiles as { member: { id: string }; appointmentDate: string | null }[];
for (const profile of profiles) {
  if (!history.sellerIds.has(profile.member.id)) continue;
  await gql(`mutation($m: UUID!, $d: Date!) { payrollProfile_update(key: { memberId: $m }, data: { appointmentDate: $d }) }`, { m: profile.member.id, d: `${today.slice(0, 4)}-01-01` });
}
console.log("Added.");
