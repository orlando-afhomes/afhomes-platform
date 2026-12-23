import { describe, expect, it } from "vitest";
import { ratePeriodFor, ratePeriodGaps, ratePeriodProblem, ratePeriodStatus, resolveCommissionRate, resolveIssuanceCommissionRates, adjustedRate } from "./rate-schedule";
import type { CommissionRateSetting } from "./types";

type Period = {
  id: string;
  product: "VIP" | "IGP";
  designation: "SVD" | "SSM" | "SM" | "OST";
  role: "DSC" | "DRI";
  rateBp: number;
  effectiveFrom: string;
  effectiveUntil: string | null;
  version: number;
};

const period = (id: string, over: Partial<Period> = {}): Period => ({
  id,
  product: "VIP",
  designation: "SVD",
  role: "DSC",
  rateBp: 500,
  effectiveFrom: "2026-01-01",
  effectiveUntil: "2026-03-31",
  version: 1,
  ...over,
});

const key = { product: "VIP" as const, designation: "SVD" as const, role: "DSC" as const };

describe("commission rate period lookup", () => {
  const periods = [period("p1")];

  it("includes both effective dates", () => {
    expect(ratePeriodFor(periods, key, "2026-01-01")?.id).toBe("p1");
    expect(ratePeriodFor(periods, key, "2026-03-31")?.id).toBe("p1");
    expect(ratePeriodFor(periods, key, "2025-12-31")).toBeNull();
    expect(ratePeriodFor(periods, key, "2026-04-01")).toBeNull();
  });

  it("returns null in a gap and ignores another product, position or commission type", () => {
    const schedule = [
      period("p1", { effectiveFrom: "2026-01-01", effectiveUntil: "2026-03-31" }),
      period("p2", { effectiveFrom: "2026-05-01", effectiveUntil: "2026-06-30" }),
      period("igp", { product: "IGP", effectiveFrom: "2026-04-01", effectiveUntil: "2026-04-30" }),
      period("ost", { designation: "OST", effectiveFrom: "2026-04-01", effectiveUntil: "2026-04-30" }),
      period("dri", { role: "DRI", effectiveFrom: "2026-04-01", effectiveUntil: "2026-04-30" }),
    ];
    expect(ratePeriodFor(schedule, key, "2026-04-15")).toBeNull();
    expect(ratePeriodFor(schedule, key, "2026-05-01")?.id).toBe("p2");
  });

  it("covers a leap day and starts the next period without a gap", () => {
    const leap = [
      period("feb", { effectiveFrom: "2028-02-01", effectiveUntil: "2028-02-29" }),
      period("mar", { effectiveFrom: "2028-03-01", effectiveUntil: null }),
    ];
    expect(ratePeriodFor(leap, key, "2028-02-29")?.id).toBe("feb");
    expect(ratePeriodFor(leap, key, "2028-03-01")?.id).toBe("mar");
    expect(ratePeriodGaps(leap, key)).toEqual([]);
  });
});

describe("commission rate period status", () => {
  it("is scheduled before the start, active on both boundaries and expired after the end", () => {
    const current = period("p1");
    expect(ratePeriodStatus(current, "2025-12-31")).toBe("scheduled");
    expect(ratePeriodStatus(current, "2026-01-01")).toBe("active");
    expect(ratePeriodStatus(current, "2026-03-31")).toBe("active");
    expect(ratePeriodStatus(current, "2026-04-01")).toBe("expired");
    expect(ratePeriodStatus(period("open", { effectiveUntil: null }), "2030-01-01")).toBe("active");
  });
});

describe("commission rate period validation", () => {
  it("accepts valid boundaries, 0% and 100%", () => {
    expect(ratePeriodProblem(period("p1", { rateBp: 0 }), [])).toBeNull();
    expect(ratePeriodProblem(period("p2", { rateBp: 10_000 }), [])).toBeNull();
    expect(ratePeriodProblem(period("p3", { effectiveFrom: "2026-02-01", effectiveUntil: null }), [])).toBeNull();
    expect(ratePeriodProblem(period("p4", { effectiveFrom: "2026-02-01", effectiveUntil: "2026-02-01" }), [])).toBeNull();
  });

  it("rejects an invalid rate, invalid dates and an end before the start", () => {
    expect(ratePeriodProblem(period("p1", { rateBp: -1 }), [])).toMatch(/0% to 100%/);
    expect(ratePeriodProblem(period("p2", { rateBp: 10_001 }), [])).toMatch(/0% to 100%/);
    expect(ratePeriodProblem(period("p3", { effectiveFrom: "2026-02-30" }), [])).toMatch(/effective-from/);
    expect(ratePeriodProblem(period("p3b", { effectiveFrom: "2026-02-29" }), [])).toMatch(/effective-from/);
    expect(ratePeriodProblem(period("p4", { effectiveUntil: "2026-02-30" }), [])).toMatch(/effective-until/);
    expect(ratePeriodProblem(period("p5", { effectiveUntil: "2025-12-31" }), [])).toMatch(/before/);
  });

  it("rejects an overlap for the same key and allows adjacent or other-key periods", () => {
    const existing = [period("p1", { effectiveFrom: "2026-01-01", effectiveUntil: "2026-03-31" })];
    expect(ratePeriodProblem(period("p2", { effectiveFrom: "2026-03-31", effectiveUntil: "2026-04-30" }), existing)).toMatch(/overlaps/);
    expect(ratePeriodProblem(period("p3", { effectiveFrom: "2026-01-15", effectiveUntil: null }), existing)).toMatch(/overlaps/);
    expect(ratePeriodProblem(period("p4", { effectiveFrom: "2026-04-01", effectiveUntil: "2026-04-30" }), existing)).toBeNull();
    expect(ratePeriodProblem(period("p5", { product: "IGP", effectiveFrom: "2026-02-01" }), existing)).toBeNull();
    expect(ratePeriodProblem(period("p6", { designation: "OST", effectiveFrom: "2026-02-01" }), existing)).toBeNull();
    expect(ratePeriodProblem(period("p7", { role: "DRI", effectiveFrom: "2026-02-01" }), existing)).toBeNull();
  });

  it("does not treat a period as overlapping itself when editing it", () => {
    const existing = [period("p1", { effectiveFrom: "2026-01-01", effectiveUntil: "2026-03-31" })];
    expect(ratePeriodProblem(period("p1", { rateBp: 700 }), existing)).toBeNull();
  });
});

describe("commission rate period gaps", () => {
  it("finds uncovered dates between periods and ignores another key", () => {
    const schedule = [
      period("p1", { effectiveFrom: "2026-01-01", effectiveUntil: "2026-03-31" }),
      period("p2", { effectiveFrom: "2026-05-01", effectiveUntil: "2026-06-30" }),
      period("other", { product: "IGP", effectiveFrom: "2026-04-01", effectiveUntil: "2026-04-30" }),
    ];
    expect(ratePeriodGaps(schedule, key)).toEqual([
      { from: "2026-04-01", to: "2026-04-30" },
      { from: "2026-07-01", to: null },
    ]);
  });

  it("finds a leap-year gap after February 29", () => {
    const schedule = [
      period("feb", { effectiveFrom: "2028-02-01", effectiveUntil: "2028-02-29" }),
      period("mar", { effectiveFrom: "2028-03-02", effectiveUntil: null }),
    ];
    expect(ratePeriodGaps(schedule, key)).toEqual([{ from: "2028-03-01", to: "2028-03-01" }]);
  });

  it("warns that dates after the last finite period are uncovered", () => {
    const schedule = [period("only", { effectiveFrom: "2026-01-01", effectiveUntil: "2026-12-31" })];
    expect(ratePeriodGaps(schedule, key)).toEqual([{ from: "2027-01-01", to: null }]);
    expect(ratePeriodGaps([period("open", { effectiveFrom: "2026-01-01", effectiveUntil: null })], key)).toEqual([]);
  });
});

describe("commission rate resolution at issuance", () => {
  const periods = [
    period("p1", { rateBp: 500, effectiveFrom: "2026-01-01", effectiveUntil: "2026-03-31" }),
    period("p2", { rateBp: 1_000, effectiveFrom: "2026-04-01", effectiveUntil: null }),
  ];

  it("uses an approved seller-specific override first, including an approved zero", () => {
    expect(resolveCommissionRate({ ...key, issueDate: "2026-02-15", periods, overrideRateBp: 1_500 })).toEqual({
      rateBp: 1_500, source: "override", period: null,
    });
    expect(resolveCommissionRate({ ...key, issueDate: "2026-02-15", periods, overrideRateBp: 0 })).toEqual({
      rateBp: 0, source: "override", period: null,
    });
  });

  it("uses the schedule period covering the issuance date when there is no override", () => {
    expect(resolveCommissionRate({ ...key, issueDate: "2026-02-15", periods, overrideRateBp: null })).toEqual({
      rateBp: 500, source: "schedule", period: periods[0],
    });
    expect(resolveCommissionRate({ ...key, issueDate: "2026-04-01", periods })).toEqual({
      rateBp: 1_000, source: "schedule", period: periods[1],
    });
  });

  it("blocks issuance with a clear message when no period covers the date", () => {
    const result = resolveCommissionRate({ ...key, issueDate: "2025-12-15", periods, overrideRateBp: null });
    expect(result).toEqual({
      blocker: "No VIP DSC rate applies to SVD on 2025-12-15. Add a rate period covering that date or record an approved seller-specific rate before issuing the number.",
    });
    expect("blocker" in resolveCommissionRate({ ...key, role: "DRI", issueDate: "2025-12-15", periods: [] })).toBe(true);
  });

  it("uses the covering period on a leap day", () => {
    const leap = [period("leap", { rateBp: 750, effectiveFrom: "2028-02-01", effectiveUntil: "2028-02-29" })];
    expect(resolveCommissionRate({ ...key, issueDate: "2028-02-29", periods: leap })).toEqual({
      rateBp: 750, source: "schedule", period: leap[0],
    });
  });

  it("blocks an invalid issuance date, an invalid override and an invalid saved period", () => {
    expect(resolveCommissionRate({ ...key, issueDate: "2026-02-30", periods })).toEqual({ blocker: "Enter a valid number issuance date." });
    expect(resolveCommissionRate({ ...key, issueDate: "2026-02-15", periods, overrideRateBp: -1 })).toEqual({
      blocker: "Enter a commission rate from 0% to 100%.",
    });
    const badPeriod = [period("bad", { rateBp: 10_001 })];
    expect(resolveCommissionRate({ ...key, issueDate: "2026-02-15", periods: badPeriod })).toEqual({
      blocker: "The saved VIP DSC rate period for SVD is invalid. Correct it before issuing the number.",
    });
  });
});

describe("issuance commission rates", () => {
  const periods = [
    period("svd-dsc", { designation: "SVD", role: "DSC", rateBp: 500, effectiveFrom: "2026-01-01", effectiveUntil: null }),
    period("ost-dsc", { designation: "OST", role: "DSC", rateBp: 450, effectiveFrom: "2026-01-01", effectiveUntil: "2026-12-31" }),
    period("sm-dri", { designation: "SM", role: "DRI", rateBp: 200, effectiveFrom: "2026-01-01", effectiveUntil: null }),
  ];
  const overrides: CommissionRateSetting[] = [
    { memberId: "ref", product: "VIP", role: "DRI", rateBp: 0 },
  ];

  it("resolves the closing seller and referrer from the schedule and overrides", () => {
    expect(resolveIssuanceCommissionRates({
      product: "VIP", issueDate: "2026-06-15",
      seller: { memberId: "seller", designation: "OST" },
      referrer: { memberId: "ref", designation: "SM" },
      overrides, periods,
    })).toEqual({ rates: [
      { memberId: "seller", role: "DSC", rateBp: 450, effectiveFrom: "2026-01-01", effectiveUntil: "2026-12-31", source: "schedule", issuedOn: "2026-06-15" },
      { memberId: "ref", role: "DRI", rateBp: 0, effectiveFrom: null, source: "override", issuedOn: "2026-06-15" },
    ] });
  });

  it("skips a DRI rate when there is no referrer", () => {
    expect(resolveIssuanceCommissionRates({
      product: "VIP", issueDate: "2026-06-15",
      seller: { memberId: "seller", designation: "SVD" },
      referrer: null, overrides: [], periods,
    })).toEqual({ rates: [{ memberId: "seller", role: "DSC", rateBp: 500, effectiveFrom: "2026-01-01", effectiveUntil: null, source: "schedule", issuedOn: "2026-06-15" }] });
  });

  it("blocks when a party has no position, no covering period and no override", () => {
    expect(resolveIssuanceCommissionRates({
      product: "VIP", issueDate: "2026-06-15",
      seller: { memberId: "seller", designation: undefined }, overrides: [], periods,
    })).toEqual({ blocker: "The closing seller's position is missing. Record the position before issuing the number." });
    expect(resolveIssuanceCommissionRates({
      product: "VIP", issueDate: "2025-06-15",
      seller: { memberId: "seller", designation: "SVD" }, overrides: [], periods,
    })).toMatchObject({ blocker: expect.stringContaining("No VIP DSC rate applies to SVD on 2025-06-15") });
    expect(resolveIssuanceCommissionRates({
      product: "IGP", issueDate: "2026-06-15",
      seller: { memberId: "seller", designation: "SVD" }, overrides: [], periods,
    })).toMatchObject({ blocker: expect.stringContaining("No IGP DSC rate applies") });
  });
});

it("marks a hand-changed frozen rate as adjusted and drops its schedule period", () => {
  const rate = { memberId: "m", role: "DSC" as const, rateBp: 500, source: "schedule" as const, effectiveFrom: "2027-01-01", effectiveUntil: null, issuedOn: "2027-02-01" };
  expect(adjustedRate(rate, undefined)).toBe(rate);
  expect(adjustedRate(rate, 500)).toBe(rate);
  expect(adjustedRate(rate, 600)).toEqual({ memberId: "m", role: "DSC", rateBp: 600, source: "adjusted", effectiveFrom: null, issuedOn: "2027-02-01" });
});
