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
  it("selects a sample member's app access, sign-ins and receipts, children after parents", async () => {
    const { owned, deletes, read } = await select(localSchema);
    expect(read).toEqual(expect.arrayContaining(["portalAccesses", "portalSessions", "portalReceipts"]));
    expect(owned.get("portalAccess")).toEqual(["portalAccesses-1"]);
    const order = [...deletes.keys()];
    expect(order.indexOf("portalAccess")).toBeGreaterThan(order.indexOf("membership"));
    expect(order.indexOf("portalSession")).toBeGreaterThan(order.indexOf("portalAccess"));
    expect(owned.get("portalReceipt")).toEqual(["portalReceipts-1"]);
    expect(order.indexOf("portalReceipt")).toBeGreaterThan(order.indexOf("membership"));
  });

  it("works on a database that has the app access but not the receipts yet", async () => {
    const { deletes, read, queries } = await select(localSchema.replace(/^type PortalReceipt [\s\S]*?^\}\r?\n/m, ""));
    expect(read).toContain("portalAccesses");
    expect([...read, ...deletes.keys(), queries].join(" ")).not.toMatch(/portalReceipt/i);
  });

  it("selects the bookings of a sample card, stays before their points", async () => {
    const { deletes, read } = await select(localSchema);
    expect(read).toEqual(expect.arrayContaining(["stayBookings", "stayPointsMovements", "stayNightClaims", "stayWaits", "tableBookings"]));
    const order = [...deletes.keys()];
    expect(order.indexOf("stayPointsMovement")).toBeGreaterThan(order.indexOf("stayBooking"));
    expect(order.indexOf("stayBooking")).toBeGreaterThan(order.indexOf("membership"));
    const without = await select(localSchema.replace(/^type (StayBooking|StayNightClaim|StayPointsMovement|StayWait|TableBooking) [\s\S]*?^\}\r?\n/gm, ""));
    expect([...without.read, ...without.deletes.keys(), without.queries].join(" ")).not.toMatch(/stayBooking|stayWait|tableBooking|stayNight/i);
  });

  it("never asks for those tables on a database that does not have them yet", async () => {
    expect(withoutPortal).not.toContain("PortalAccess @table");
    const { deletes, read, queries } = await select(withoutPortal);
    expect(read).toContain("memberships");
    expect([...read, ...deletes.keys(), queries].join(" ")).not.toMatch(/portal/i);
  });
});
