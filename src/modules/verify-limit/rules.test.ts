import { describe, expect, it } from "vitest";
import { planQuota, verifyLimitProblem, type QuotaRow } from "./rules";

const HOUR = 3_600_000;
const T0 = Date.parse("2026-12-02T00:00:00.000Z");
const row = (searches: number, startedMs: number): QuotaRow => ({ id: "r", searches, windowStartedAt: new Date(startedMs).toISOString() });
const limit = { maxSearches: 3, resetHours: 24 };

describe("planQuota", () => {
  it("starts a window at the first search and leaves the rest", () => {
    const plan = planQuota(null, null, limit, T0);
    expect(plan).toMatchObject({ allowed: true, remaining: 2, resetAt: new Date(T0 + 24 * HOUR).toISOString() });
  });

  it("counts every search up to the limit, then blocks until the window ends", () => {
    let device: QuotaRow | null = null;
    for (const expected of [2, 1, 0]) {
      const plan = planQuota(device, null, limit, T0 + HOUR);
      expect(plan).toMatchObject({ allowed: true, remaining: expected });
      if (plan.allowed) device = row(plan.device.searches, Date.parse(plan.device.windowStartedAt));
    }
    const blocked = planQuota(device, null, limit, T0 + 2 * HOUR);
    expect(blocked).toEqual({ allowed: false, resetAt: new Date(T0 + HOUR + 24 * HOUR).toISOString() });
  });

  it("gives all tries back at once when the window has passed", () => {
    const plan = planQuota(row(3, T0), null, limit, T0 + 24 * HOUR);
    expect(plan).toMatchObject({ allowed: true, remaining: 2, device: { searches: 1, windowStartedAt: new Date(T0 + 24 * HOUR).toISOString() } });
  });

  it("uses the configured reset time", () => {
    const week = { maxSearches: 3, resetHours: 168 };
    expect(planQuota(row(3, T0), null, week, T0 + 100 * HOUR)).toMatchObject({ allowed: false });
    expect(planQuota(row(3, T0), null, week, T0 + 168 * HOUR)).toMatchObject({ allowed: true });
  });

  it("blocks a shared internet address only at five times the per-device tries", () => {
    expect(planQuota(null, row(14, T0), limit, T0 + HOUR)).toMatchObject({ allowed: true });
    expect(planQuota(null, row(15, T0), limit, T0 + HOUR)).toMatchObject({ allowed: false });
  });
});

describe("verifyLimitProblem", () => {
  it("accepts the allowed values", () => {
    expect(verifyLimitProblem({ maxSearches: 1, resetHours: 24 })).toBeNull();
    expect(verifyLimitProblem({ maxSearches: 20, resetHours: 168 })).toBeNull();
  });

  it("rejects out-of-range tries and unlisted reset times", () => {
    expect(verifyLimitProblem({ maxSearches: 0, resetHours: 24 })).not.toBeNull();
    expect(verifyLimitProblem({ maxSearches: 21, resetHours: 24 })).not.toBeNull();
    expect(verifyLimitProblem({ maxSearches: 2.5, resetHours: 24 })).not.toBeNull();
    expect(verifyLimitProblem({ maxSearches: 3, resetHours: 48 })).not.toBeNull();
  });
});
