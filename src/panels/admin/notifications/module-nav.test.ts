import { describe, expect, it } from "vitest";
import { AUDIT_MODULES } from "@/modules/audit/types";
import { CREATION_ACTIONS } from "@/modules/notifications/creation-actions";
import { MODULE_PRIMARY_NAV, MODULE_PRIMARY_TAB, isAreaNavKey, modulesForNavKey, notificationDestination, notificationRowDestination } from "./module-nav";
import { loadActionableIds } from "./actionable-rows";
import type { Repositories } from "@/data/contracts/repositories";
import { ADMIN_AREA_TABS, adminNavigation, type AdminNavItem, type AdminNavKey } from "@/panels/admin/navigation";

function collectItems(items: AdminNavItem[], into = new Map<AdminNavKey, AdminNavItem>()): Map<AdminNavKey, AdminNavItem> {
  for (const item of items) {
    into.set(item.id, item);
    if (item.children) collectItems(item.children, into);
  }
  return into;
}

const ALL_ITEMS = collectItems(adminNavigation);
const HIDDEN = new Set([...ALL_ITEMS.values()].filter((item) => item.hideFromNav).map((item) => item.id));

describe("MODULE_PRIMARY_NAV", () => {
  it("maps every audit module to exactly one nav key", () => {
    expect(Object.keys(MODULE_PRIMARY_NAV).sort()).toEqual([...AUDIT_MODULES].sort());
  });

  it("points only at rendered leaf items, never at hideFromNav entries", () => {
    for (const auditModule of AUDIT_MODULES) {
      const key = MODULE_PRIMARY_NAV[auditModule];
      const item = ALL_ITEMS.get(key);
      expect(item, auditModule).toBeDefined();
      expect(HIDDEN.has(key), `${auditModule} -> ${key}`).toBe(false);
      expect(item?.children?.length ?? 0, `${auditModule} -> ${key} is a leaf`).toBe(0);
    }
  });

  it("opens each module on an existing tab of its area", () => {
    for (const auditModule of AUDIT_MODULES) {
      const key = MODULE_PRIMARY_NAV[auditModule];
      expect(isAreaNavKey(key), auditModule).toBe(true);
      if (!isAreaNavKey(key)) continue;
      const values: readonly string[] = ADMIN_AREA_TABS[key].map((tab) => tab.value);
      expect(values, auditModule).toContain(MODULE_PRIMARY_TAB[auditModule]);
    }
  });
});

describe("notificationDestination", () => {
  it("opens Data Cleanup and closed-month events on their own tabs", () => {
    expect(notificationDestination({ module: "vip-products", action: "DATA_CLEANUP_PURGED" })).toEqual({ area: "vip-products", tab: "data-cleanup" });
    expect(notificationDestination({ module: "vip-products", action: "DATA_CLEANUP_TESTING_MODE_CHANGED" })).toEqual({ area: "vip-products", tab: "data-cleanup" });
    expect(notificationDestination({ module: "finance", action: "CLOSED_MONTH_CHANGED_AFTER_CLOSE" })).toEqual({ area: "finance", tab: "month-end-close" });
  });

  it("opens commission rate-period events on the Rates tab", () => {
    for (const action of ["COMMISSION_RATE_PERIOD_CREATED", "COMMISSION_RATE_PERIOD_UPDATED", "COMMISSION_RATE_PERIOD_REMOVED"]) {
      expect(notificationDestination({ module: "commissions", action })).toEqual({ area: "commissions", tab: "rates" });
    }
  });

  it("points every badge-producing event to an existing tab", () => {
    for (const auditModule of AUDIT_MODULES) {
      for (const action of CREATION_ACTIONS[auditModule]) {
        const { area, tab } = notificationDestination({ module: auditModule, action });
        expect((ADMIN_AREA_TABS[area] as readonly { value: string }[]).map(({ value }) => value)).toContain(tab);
      }
    }
  });

  it("falls back to Organization for an unknown stored module instead of crashing", () => {
    expect(notificationDestination({ module: "roles" as never, action: "ROLE_UPDATED" })).toEqual({ area: "organization", tab: "staff" });
  });

  it("sends moved setup events to Settings and financial holds to Collections", () => {
    expect(notificationDestination({ module: "organization", action: "OUTLET_CREATED" })).toEqual({ area: "vip-products", tab: "lists" });
    expect(notificationDestination({ module: "sales", action: "IGP_PROJECT_CREATED" })).toEqual({ area: "vip-products", tab: "igp-projects" });
    // The redemption prototype is retired (2026-11-26); its events fall back to the Stay Points area.
    expect(notificationDestination({ module: "stay-points", action: "REDEMPTION_HOLIDAY_ADDED" })).toEqual({ area: "stay-points", tab: "welcome-gift" });
    expect(notificationDestination({ module: "finance", action: "FINANCIAL_HOLD_APPLIED" })).toEqual({ area: "finance", tab: "collections" });
    expect(notificationDestination({ module: "customers", action: "CUSTOMERS_EXPORTED" })).toEqual({ area: "reports", tab: "customers" });
  });

  it("sends Experiences content events to the Experiences tab in Settings", () => {
    expect(notificationDestination({ module: "experiences", action: "EXPERIENCE_CREATED" })).toEqual({ area: "vip-products", tab: "experiences" });
  });

  it("separates bills and waivers in Stay Points and retires the promo ledger", () => {
    expect(notificationDestination({ module: "stay-points", action: "RESORT_BILL_ENTERED" })).toEqual({ area: "stay-points", tab: "resort-bills" });
    expect(notificationDestination({ module: "stay-points", action: "COMPASSIONATE_WAIVER_REQUESTED" })).toEqual({ area: "stay-points", tab: "waivers" });
    // Owner decision 2026-11-26: promo points are retired; a stored promo event falls back to the main Stay Points view.
    expect(notificationDestination({ module: "stay-points", action: "PROMO_POINTS_EARNED" })).toEqual({ area: "stay-points", tab: "welcome-gift" });
  });
});

describe("bookings", () => {
  it("open on their own tabs", () => {
    const opens = { STAY_REQUESTED: ["redemption-booking", "stays"], TABLE_REQUESTED: ["restaurant-reservation", "tables"], ROOM_WAIT_JOINED: ["stay-wait", "waiting"] } as const;
    for (const [action, [entityType, tab]] of Object.entries(opens)) {
      expect(notificationDestination({ module: "stay-points", action })).toEqual({ area: "bookings", tab });
      expect(notificationRowDestination({ module: "stay-points", action, entityType, entityId: "row" })).toEqual({ area: "bookings", tab });
    }
    expect(notificationDestination({ module: "stay-points", action: "BOOKING_ROOM_CHANGED" })).toEqual({ area: "bookings", tab: "setup" });
  });

  it("counts only rows the tables can show", async () => {
    const repositories = { bookings: { list: async () => ({ stays: [{ id: "stay" }], tables: [{ id: "table" }], waits: [{ id: "wait" }] }) } } as unknown as Repositories;
    const signal = new AbortController().signal;
    expect(await loadActionableIds("redemption-booking", ["stay", "gone"], repositories, signal)).toEqual(["stay"]);
    expect(await loadActionableIds("restaurant-reservation", ["table", "gone"], repositories, signal)).toEqual(["table"]);
    expect(await loadActionableIds("stay-wait", ["wait", "gone"], repositories, signal)).toEqual(["wait"]);
  });
});

describe("member receipts and declined bills", () => {
  it("open on their own tabs", () => {
    for (const action of ["MEMBER_RECEIPT_SENT", "MEMBER_RECEIPT_SAVED", "MEMBER_RECEIPT_DECLINED"]) {
      expect(notificationDestination({ module: "stay-points", action })).toEqual({ area: "stay-points", tab: "member-receipts" });
      expect(notificationRowDestination({ module: "stay-points", action, entityType: "member-receipt", entityId: "receipt" })).toEqual({ area: "stay-points", tab: "member-receipts" });
    }
    expect(notificationDestination({ module: "stay-points", action: "RESORT_BILL_DECLINED" })).toEqual({ area: "stay-points", tab: "resort-bills" });
    expect(ADMIN_AREA_TABS["stay-points"].map(({ value }) => value)).toEqual(["welcome-gift", "resort-bills", "member-receipts", "waivers", "late-payments", "stays"]);
  });

  it("counts only receipts the table can show", async () => {
    const repositories = { stayPoints: { memberReceipts: async () => [{ id: "receipt" }] } } as unknown as Repositories;
    expect(await loadActionableIds("member-receipt", ["receipt", "gone"], repositories, new AbortController().signal)).toEqual(["receipt"]);
  });
});

describe("modulesForNavKey", () => {
  it("reverse-maps each primary key to its module", () => {
    for (const auditModule of AUDIT_MODULES) {
      expect(modulesForNavKey(MODULE_PRIMARY_NAV[auditModule])).toContain(auditModule);
    }
  });

  it("returns an empty list for keys no module claims", () => {
    expect(modulesForNavKey("dashboard")).toEqual([]);
    expect(modulesForNavKey("reports")).toEqual([]);
  });
});

