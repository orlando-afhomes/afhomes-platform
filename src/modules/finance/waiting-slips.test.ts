import { expect, it } from "vitest";
import { slipWaits, waitingCustomers } from "./waiting-slips";

it("counts a slip as waiting until a receipt is entered after it", () => {
  expect(slipWaits("2026-12-10T02:00:00Z", null)).toBe(true);
  expect(slipWaits("2026-12-10T02:00:00Z", "2026-12-10T01:59:59Z")).toBe(true);
  expect(slipWaits("2026-12-10T02:00:00Z", "2026-12-10T02:00:00Z")).toBe(false);
  // The same moment written with another time zone.
  expect(slipWaits("2026-12-10T02:00:00Z", "2026-12-10T10:00:00+08:00")).toBe(false);
});

it("looks at the newest receipt of each customer, whatever it was for", () => {
  const slips = [{ customerId: "a", at: "2026-12-10T00:00:00Z" }, { customerId: "b", at: "2026-12-10T00:00:00Z" }, { customerId: "b", at: "2026-12-12T00:00:00Z" }, { customerId: "c", at: "2026-12-10T00:00:00Z" }];
  const receipts = [{ customerId: "a", at: "2026-12-11T00:00:00Z" }, { customerId: "a", at: "2026-12-01T00:00:00Z" }, { customerId: "b", at: "2026-12-11T00:00:00Z" }];
  expect([...waitingCustomers(slips, receipts)].sort()).toEqual(["b", "c"]);
});
