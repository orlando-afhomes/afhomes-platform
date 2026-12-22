import { describe, expect, it } from "vitest";
import {
  appliedEffectiveDate, canDeletePeriod, canEditPeriod, periodForMonth, periodStatus, startMonthProblem,
} from "./allowance-rates";

const baseline = { startMonth: null };
const april = { startMonth: "2027-04" };
const nextYear = { startMonth: "2028-01" };
const periods = [nextYear, baseline, april];

describe("allowance rate periods", () => {
  it("picks the period covering a month, across month and year boundaries", () => {
    expect(periodForMonth(periods, "2027-03")).toBe(baseline);
    expect(periodForMonth(periods, "2027-04")).toBe(april);
    expect(periodForMonth(periods, "2027-12")).toBe(april);
    expect(periodForMonth(periods, "2028-01")).toBe(nextYear);
    expect(periodForMonth([april], "2027-03")).toBeUndefined();
  });

  it("locks ended periods, keeps current and future ones editable and never deletes the baseline", () => {
    expect(periods.map((period) => periodStatus(periods, period, "2027-05"))).toEqual(["scheduled", "expired", "active"]);
    expect(periods.map((period) => canEditPeriod(periods, period, "2027-05"))).toEqual([true, false, true]);
    expect(periods.map((period) => canDeletePeriod(periods, period, "2027-05"))).toEqual([true, false, true]);
    expect(canEditPeriod(periods, baseline, "2026-12")).toBe(true);
    expect(canDeletePeriod(periods, baseline, "2026-12")).toBe(false);
  });

  it("allows a new start only from the current month and once per month", () => {
    expect(startMonthProblem(periods, "2027-05", "2027-05")).toBeNull();
    expect(startMonthProblem(periods, "2027-04", "2027-05")).toMatch(/before the current month/);
    expect(startMonthProblem(periods, "2028-01", "2027-05")).toMatch(/already starts/);
    expect(startMonthProblem(periods, "2027-13", "2027-05")).toMatch(/valid/);
  });

  it("dates a month by the later of the position and leader periods", () => {
    expect(appliedEffectiveDate(baseline, undefined, "2026-12")).toBeNull();
    expect(appliedEffectiveDate(baseline, undefined, "2027-02")).toBe("2027-01-01");
    expect(appliedEffectiveDate(baseline, { startMonth: "2026-12" }, "2026-12")).toBe("2026-12-01");
    expect(appliedEffectiveDate(april, { startMonth: "2027-02" }, "2027-05")).toBe("2027-04-01");
    expect(appliedEffectiveDate(april, { startMonth: "2027-06" }, "2027-06")).toBe("2027-06-01");
  });
});
