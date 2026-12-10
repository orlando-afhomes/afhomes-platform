import { describe, expect, it } from "vitest";
import { cashPayoutReference } from "./commission-shared";

describe("cashPayoutReference", () => {
  it("stamps the Manila business date and time for a cash payout", () => {
    expect(cashPayoutReference(new Date("2026-12-10T11:59:58Z"))).toBe("CASH-20261210-195958");
  });

  it("changes when the time changes, so two cash payouts do not share a reference", () => {
    const first = cashPayoutReference(new Date("2026-12-10T11:59:58Z"));
    const second = cashPayoutReference(new Date("2026-12-10T11:59:59Z"));
    expect(first).not.toBe(second);
  });
});
