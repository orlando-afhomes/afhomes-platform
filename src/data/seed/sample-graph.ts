// Finds every row that belongs to the sample people and refuses when a real record depends on one.
// Shared by scripts/sample-clear.ts (local) and scripts/live-sample.ts (live). Reads only.
import { SUPER_ROLE_WHERE } from "@/data/seed/sample-marker";

export type ListRows = <T>(field: string, selection: string, options?: { where?: string; orderBy?: string }) => Promise<T[]>;

const list = (values: readonly string[]) => JSON.stringify(values);
const idIn = (ids: readonly string[]) => `{ id: { in: ${list(ids)} } }`;
const related = (field: string, ids: readonly string[]) => `{ ${field}: ${idIn(ids)} }`;
const either = (where: string[]) => where.length === 1 ? where[0] : `{ _or: [${where.join(", ")}] }`;
const tableName = (type: string) => type[0].toLowerCase() + type.slice(1);
const plural = (table: string) => table.endsWith("y") ? `${table.slice(0, -1)}ies` : /(Batch|Access)$/.test(table) ? `${table}es` : `${table}s`;

export async function selectSample({ listAll, query, schema, roots, staffIds, sampleAccountIds }: {
  listAll: ListRows;
  query: <T>(document: string) => Promise<T>;
  /** The GraphQL schema of the database being read. */
  schema: string;
  /** The ids each table is already known to own, parents first; rows are deleted in reverse. */
  roots: readonly (readonly [table: string, ids: string[]])[];
  staffIds: readonly string[];
  sampleAccountIds: readonly string[];
}) {
  const owned = new Map<string, string[]>(roots.map(([table, ids]) => [table, ids]));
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
  await include("vipServiceRequest", [["contract", "contract"]]);
  await include("stayPointsWaiver", [["membership", "membership"]]);
  await include("resortSpend", [["membership", "membership"]]);
  // The live database gets the member app tables only with its own approved migration.
  if (schema.includes("type PortalAccess @table")) {
    await include("portalAccess", [["membership", "membership"]]);
    await include("portalSession", [["access", "portalAccess"]]);
  }
  if (schema.includes("type PortalFamilyAccess @table")) {
    await include("portalFamilyAccess", [["membership", "membership"]]);
    await include("portalFamilySession", [["access", "portalFamilyAccess"]]);
  }
  if (schema.includes("type CollectionFollowUp @table")) await include("collectionFollowUp", [["contract", "contract"]]);
  if (schema.includes("type PortalReceipt @table")) await include("portalReceipt", [["membership", "membership"]]);
  if (schema.includes("type StayBooking @table")) {
    await include("stayBooking", [["membership", "membership"]]);
    await include("stayPointsMovement", [["membership", "membership"]], "tranche");
    await include("stayNightClaim", [["membership", "membership"]], "roomKey");
    await include("stayWait", [["membership", "membership"]]);
    await include("tableBooking", [["membership", "membership"]]);
  }
  await include("accreditation", [["member", "member"]]);
  await include("accreditationNumber", [["accreditation", "accreditation"], ["member", "member"]], "id", true);
  await include("igpAccreditation", [["member", "member"]]);
  await include("commissionRateSetting", [["member", "member"]], "product");
  await include("allowanceOverride", [["member", "member"]]);
  await include("payrollProfile", [["member", "member"]], "position");
  await include("allowanceReview", [["member", "member"]]);
  await include("seatVacancy", [["seatMember", "member"]]);
  await include("roleAssignment", [["user", "userAccount"]], "role");
  await include("idempotencyRecord", [["user", "userAccount"]], "operation");
  await include("accountStatusEvent", [["account", "userAccount"]]);
  await include("auditEvent", [["actor", "userAccount"]]);

  // A reference alone never makes a row a sample. Check every incoming schema relation
  // for surviving rows, including new FK fields added after this script was written.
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
    if (staffIds.length) preflight.push({ table: "department", where: `{ headStaffId: { in: ${list(staffIds)} } }`, select: "id" });
  if (sampleAccountIds.length) preflight.push({ table: "roleAssignment", where: `{ user: ${idIn(sampleAccountIds)}, ${SUPER_ROLE_WHERE} }`, select: "role" });
  const blocked = new Set<string>();
  // SQL Connect limits the number of fields in a single operation.
  for (let start = 0; start < preflight.length; start += 12) {
    const batch = preflight.slice(start, start + 12);
    const fields = batch.map(({ table, where, select }, index) => `check${index}: ${plural(table)}(where: ${where}, limit: 1) { ${select} }`);
    const conflicts = await query<Record<string, unknown[]>>(`query { ${fields.join("\n")} }`);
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

  return { owned, deletes };
}

export { idIn, plural };
