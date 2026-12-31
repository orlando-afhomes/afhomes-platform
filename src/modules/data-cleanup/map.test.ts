// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PURGE_JSON_REFERENCES, PURGE_KEEP_TABLES, PURGE_TABLE_ORDER } from "./map";

type Field = { type: string; name: string };
type Table = { name: string; fields: Field[] };

function schemaTables(): Table[] {
  const text = readFileSync(resolve(process.cwd(), "dataconnect/schema/schema.gql"), "utf8");
  const tables: Table[] = [];
  const block = /type\s+(\w+)\s+@table[^{]*\{([\s\S]*?)\n\}/g;
  for (const match of text.matchAll(block)) {
    const fields: Field[] = [];
    for (const line of match[2].split("\n")) {
      const field = /^\s*(\w+):\s*([\w![\]]+)/.exec(line);
      if (field) fields.push({ name: field[1], type: field[2].replace(/[![\]?]/g, "") });
    }
    tables.push({ name: match[1], fields });
  }
  return tables;
}

/** The customer map must include every table that points at a customer-owned record. */
const CUSTOMER_OWNED = new Set([
  "Customer", "Contract", "Sale", "Payment", "Membership", "Commission", "CommissionClawback",
  "PaymentAdjustment", "SaleAdjustment", "StayPointsLedgerEntry", "ResortSpend", "StayPointsWaiver",
  "UnmatchedReceipt", "VipServiceRequest", "IgpSale", "IgpBuyerMembership", "PortalAccess",
]);

describe("Data Cleanup delete map (2026-12-09)", () => {
  it("covers every table that points at a customer-owned record", () => {
    const map = new Set(PURGE_TABLE_ORDER.customer);
    const missing = schemaTables()
      .filter((table) => !PURGE_KEEP_TABLES.has(table.name) && table.name !== "Customer")
      .filter((table) => table.fields.some((field) => CUSTOMER_OWNED.has(field.type)))
      .filter((table) => !map.has(table.name))
      .map((table) => table.name);
    expect(missing).toEqual([]);
  });

  it("covers every table that points at a membership when a sale is deleted", () => {
    const missing = schemaTables()
      .filter((table) => table.fields.some((field) => field.type === "Membership" || field.type === "PortalAccess"))
      .map((table) => table.name)
      .filter((name) => !PURGE_TABLE_ORDER.sale.includes(name));
    expect(missing).toEqual([]);
  });

  it("deletes member sessions, then member access, before the membership", () => {
    for (const type of ["customer", "sale"] as const) {
      expect(PURGE_TABLE_ORDER[type].filter((table) => ["PortalSession", "PortalAccess", "Membership"].includes(table))).toEqual(["PortalSession", "PortalAccess", "Membership"]);
    }
  });

  it("deletes the receipts a member sent before the membership", () => {
    for (const type of ["customer", "sale"] as const) {
      const order = PURGE_TABLE_ORDER[type];
      expect(order).toContain("PortalReceipt");
      expect(order.indexOf("PortalReceipt")).toBeLessThan(order.indexOf("Membership"));
    }
    expect(PURGE_TABLE_ORDER.customer.indexOf("PortalReceipt")).toBeLessThan(PURGE_TABLE_ORDER.customer.indexOf("Customer"));
  });

  it("deletes a card's bookings before the card", () => {
    for (const type of ["customer", "sale"] as const) {
      const order = PURGE_TABLE_ORDER[type];
      for (const table of ["StayPointsMovement", "StayNightClaim", "StayBooking", "StayWait", "TableBooking"]) {
        expect(order).toContain(table);
        expect(order.indexOf(table)).toBeLessThan(order.indexOf("Membership"));
      }
      expect(order.indexOf("StayPointsMovement")).toBeLessThan(order.indexOf("StayBooking"));
    }
  });

  it("has no duplicate table in one delete order", () => {
    for (const [type, tables] of Object.entries(PURGE_TABLE_ORDER)) {
      expect(new Set(tables).size, type).toBe(tables.length);
    }
  });

  it("lists the JSON references the database cannot link", () => {
    expect(PURGE_JSON_REFERENCES.map((entry) => `${entry.table}.${entry.field}`)).toEqual(
      expect.arrayContaining([
        "CommissionPayoutList.entries",
        "CommissionPayoutList.approvedCommissionIds",
        "CommissionPayoutList.offsets",
        "AllowanceReview.inputs",
        "Sale.details",
        "Contract.details",
        "AuditEvent.details",
      ]),
    );
  });
});
