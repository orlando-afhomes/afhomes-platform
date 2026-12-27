import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { selectSample } from "./sample-graph";

const localSchema = readFileSync("dataconnect/schema/schema.gql", "utf8");
/** The same database before its member app migration. */
const withoutPortal = localSchema.replace(/^type Portal\w+ [\s\S]*?^\}\r?\n/gm, "");

async function select(schema: string) {
  const read: string[] = [];
  const queries: string[] = [];
  const result = await selectSample({
    schema, staffIds: [], sampleAccountIds: [], roots: [["userAccount", []], ["member", []], ["customer", ["c1"]]],
    listAll: async <T,>(field: string) => { read.push(field); return [{ id: `${field}-1` }] as T[]; },
    query: async <T,>(document: string) => {
      queries.push(document);
      return Object.fromEntries([...document.matchAll(/(check\d+):/g)].map(([, name]) => [name, []])) as T;
    },
  });
  return { ...result, read, queries: queries.join("\n") };
}

describe("selectSample and the member app", () => {
  it("selects a sample member's app access and sign-ins, children after parents", async () => {
    const { owned, deletes, read } = await select(localSchema);
    expect(read).toEqual(expect.arrayContaining(["portalAccesses", "portalSessions"]));
    expect(owned.get("portalAccess")).toEqual(["portalAccesses-1"]);
    const order = [...deletes.keys()];
    expect(order.indexOf("portalAccess")).toBeGreaterThan(order.indexOf("membership"));
    expect(order.indexOf("portalSession")).toBeGreaterThan(order.indexOf("portalAccess"));
  });

  it("never asks for those tables on a database that does not have them yet", async () => {
    expect(withoutPortal).not.toContain("PortalAccess @table");
    const { deletes, read, queries } = await select(withoutPortal);
    expect(read).toContain("memberships");
    expect([...read, ...deletes.keys(), queries].join(" ")).not.toMatch(/portal/i);
  });
});
