import { describe, expect, it } from "vitest";
import { VIP_AREAS, vipAreaFromPath, vipAreaPath } from "@/data/contracts/vip-work";
import { checkPosLines, companionNow, ladderStep, nightBucket, priceStay } from "./rules";

describe("VIP counter and hotel rules", () => {
  it("keeps the word counter out of API addresses, which ad blockers drop", () => {
    expect(VIP_AREAS.map(vipAreaPath).join()).not.toContain("counter");
    expect(VIP_AREAS.map((area) => vipAreaFromPath(vipAreaPath(area)))).toEqual([...VIP_AREAS]);
  });

  it("uses weekday points on Friday and weekend points on Saturday, Sunday and holidays", () => {
    expect(["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28"].map((date) => nightBucket(date, []))).toEqual(["weekday", "weekend", "weekend", "weekday"]);
    expect(nightBucket("2026-12-25", ["2026-12-25"])).toBe("weekend");
  });

  it("mixes points and money without a discount, or gives the discount when no points are used", () => {
    const input = { checkIn: "2026-12-25", nights: 2, priceCentavos: 300_000, holidays: [], available: { weekday: 1_000, weekend: 5_000 }, discountPercent: 10 };
    expect(priceStay({ ...input, usePoints: true })).toMatchObject({ points: { weekday: 1_000, weekend: 3_000 }, cashCentavos: 200_000 });
    expect(priceStay({ ...input, usePoints: false })).toMatchObject({ points: { weekday: 0, weekend: 0 }, cashCentavos: 540_000 });
  });

  it("ends a suspension after its last day and climbs the ladder over three years only", () => {
    expect(companionNow({ status: "suspended", until: "2026-12-27" }, "2026-12-27")).toBe("suspended");
    expect(companionNow({ status: "suspended", until: "2026-12-26" }, "2026-12-27")).toBe("active");
    expect(ladderStep(["2023-12-27"], "2026-12-27").step).toBe(1);
    expect(ladderStep(["2025-01-01"], "2026-12-27")).toMatchObject({ step: 2, status: "suspended" });
    expect(ladderStep(["2025-01-01", "2025-02-01", "2025-03-01", "2025-04-01"], "2026-12-27")).toMatchObject({ step: 4, status: "removed" });
  });

  it("reports the nine lines of the company's VIP check test data", () => {
    const line = (row: number, counter: string, billNo: string, cashier: string, officer: string, type: string, pesos: number, reference: string) =>
      ({ line: row, date: "2026-12-27", time: "10:00", counter, billNo, cashier, officer, type, amountCentavos: pesos * 100, reference, cardNo: "X" });
    const lines = [
      line(2, "Hotel Front Desk", "H-1001", "Cashier A", "Officer V", "Stay Points", 7000, "SLIP-1"),
      line(3, "Hotel Front Desk", "H-1001", "Cashier A", "Officer V", "VIP Discount", 100, ""),
      line(4, "Hotel Front Desk", "H-1002", "Cashier A", "Officer V", "VIP Discount", 2500, "SLIP-2"),
      line(5, "Main Restaurant", "R-2001", "Cashier B", "Officer V", "VIP Discount", 300, ""),
      line(6, "Main Restaurant", "R-2002", "Cashier B", "", "VIP Discount", 300, ""),
      line(7, "Main Restaurant", "R-2003", "Cashier B", "Cashier B", "VIP Discount", 300, ""),
      line(8, "Spa", "S-3001", "Cashier C", "", "VIP Discount", 200, "5001"),
      line(9, "Spa", "S-3002", "Cashier C", "", "VIP Discount", 200, "5001"),
      line(10, "Hotel Front Desk", "H-1003", "Cashier A", "Officer V", "Stay Points", 1000, "SLIP-2"),
      line(11, "Main Restaurant", "R-2004", "Cashier B", "", "VIP Discount", 900, "SLIP-4"),
    ];
    const slip = (number: string, pesos: number, points = false) => ({ number, amountCentavos: pesos * 100, voided: false, points, date: "2026-12-27" });
    const problems = checkPosLines(lines, [slip("SLIP-1", 7000, true), slip("SLIP-2", 2500), slip("SLIP-3", 800), slip("SLIP-4", 1000)], ["Officer V"], [{ first: 5001, last: 5050 }]);
    expect(problems).toHaveLength(9);
    expect(problems.join(" ")).toContain("SLIP-3: not in the POS lines");
  });

  it("checks an optional slip when a line names it, and does not miss it otherwise", () => {
    const line = { line: 2, date: "2026-12-27", time: "10:00", counter: "Hotel Front Desk", billNo: "H-1", cashier: "A", officer: "V", type: "VIP Discount", amountCentavos: 10_000, reference: "HS-1", cardNo: "X" };
    const slip = { number: "HS-1", amountCentavos: 20_000, voided: false, points: false, date: "2026-12-27", optional: true };
    expect(checkPosLines([{ ...line, billNo: "H-2", reference: "HS-2" }], [slip, { ...slip, number: "HS-2", amountCentavos: 10_000 }], [], [])).toEqual([]);
    expect(checkPosLines([line], [slip], [], []).join()).toContain("HS-1");
  });
});
