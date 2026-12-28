import { describe, expect, it } from "vitest";
import { computePointsLedger, createStayPointsState } from "@/modules/stay-points/engine";
import { addDaysToDate } from "@/shared/lib/dates";
import { exceedsLateLimit, lateSummary } from "./rules";
import type { Payment } from "./types";

type Line = Parameters<typeof lateSummary>[0]["schedule"][number];

const line = (seq: number, dueDate: string | null, purpose: Line["purpose"] = "installment"): Line => ({ seq, label: `Payment ${seq}`, purpose, amountCentavos: 100, dueDate });
const paid = (date: string, amountCentavos = 100, purpose: Payment["purpose"] = "installment") => ({ id: date, status: "verified", purpose, paidDate: date, amountCentavos, adjustments: [], verifiedAt: date }) as unknown as Payment;
const AS_OF = "2026-12-31";

describe("late payment count (doc 07, 2026-12-27)", () => {
  const months = ["2026-01-10", "2026-02-10", "2026-03-10", "2026-04-10"];
  const schedule = months.map((date, index) => line(index + 1, date));
  const dayLate = months.map((date) => paid(addDaysToDate(date, 1)!));

  it("passes the limit on the fourth late payment, not the third", () => {
    const three = lateSummary({ schedule: schedule.slice(0, 3) }, dayLate.slice(0, 3), AS_OF);
    expect([three.count, three.days, exceedsLateLimit(three)]).toEqual([3, 3, false]);
    expect(exceedsLateLimit(lateSummary({ schedule }, dayLate, AS_OF))).toBe(true);
  });

  it("passes the limit on the ninety-first day, not the ninetieth", () => {
    const at = (days: number) => lateSummary({ schedule: [line(1, "2026-01-10")] }, [paid(addDaysToDate("2026-01-10", days)!)], AS_OF);
    expect(exceedsLateLimit(at(90))).toBe(false);
    expect(exceedsLateLimit(at(91))).toBe(true);
  });

  it("counts an unpaid installment up to today and skips the reservation fee and undated lines", () => {
    const summary = lateSummary({ schedule: [line(1, "2026-01-01", "reservation"), line(2, "2026-12-30"), line(3, null)] }, [paid("2026-02-01", 100, "reservation")], AS_OF);
    expect(summary).toMatchObject({ count: 1, days: 1, noDueDate: ["Payment 3"] });
  });

  it("keeps the lateness of a replaced schedule and applies the new one to later lines only", () => {
    const summary = lateSummary({ schedule: [line(1, "2026-01-10"), line(2, "2026-08-10")], lateCarry: { count: 2, days: 40, through: "2026-06-30" } }, [paid("2026-03-01"), paid("2026-08-15")], AS_OF);
    expect(summary).toMatchObject({ count: 3, days: 45 });
  });

  it("holds the yearly gift while the hold lasts and shows it lost once confirmed", () => {
    const terms = {
      membershipId: "m", vipNumber: "V", fullSettlementDate: "2023-01-01", claimDate: "2023-01-01", validityEndDate: "2029-12-31", financialHold: false, mayRelease: true,
      benefits: { earningCycles: 1, minSpendPerCycleCentavos: 0, weekdayPointsPerCycle: 10, weekendPointsPerCycle: 5 },
    };
    const held = computePointsLedger({ ...terms, lateHold: "held" }, [], createStayPointsState(), AS_OF);
    expect([held.tranches[0].status, held.balances.released]).toEqual(["late_held", 0]);
    expect(computePointsLedger({ ...terms, lateHold: "lost" }, [], createStayPointsState(), AS_OF).tranches[0].status).toBe("forfeited");
    expect(computePointsLedger(terms, [], createStayPointsState(), AS_OF).balances.released).toBe(15);
  });
});
