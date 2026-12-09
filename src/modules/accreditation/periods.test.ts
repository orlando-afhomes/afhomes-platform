import { describe, expect, it } from "vitest";
import type { AccreditationHistoryEntry, AccreditationRecord } from "@/modules/accreditation/types";
import { findOpenSuspension, getSuspensionPeriods, isDateInSuspension } from "./periods";

const entry = (overrides: Partial<AccreditationHistoryEntry>): AccreditationHistoryEntry => ({
  operation: "suspended",
  newValue: "2026-08-15",
  reason: "Policy review",
  actorId: "dev-admin",
  changedAt: "2026-08-15T01:00:00.000Z",
  ...overrides,
});

const record = (history: AccreditationHistoryEntry[], overrides: Partial<AccreditationRecord> = {}): AccreditationRecord => ({
  id: "acc-1",
  memberId: "mem-1",
  classification: "OST",
  adminStatus: "active",
  originalAccreditationDate: "2026-02-10",
  effectiveDate: "2026-02-10",
  expiryDate: "2027-02-10",
  aaNumber: "AAO26020001",
  history,
  ...overrides,
});

describe("suspension periods (doc 03 section 9, owner amendment 2026-12-08)", () => {
  it("reads an open suspension from history", () => {
    const periods = getSuspensionPeriods(record([entry({})]));
    expect(periods).toEqual([
      { startDate: "2026-08-15", endDate: null, reason: "Policy review", actorId: "dev-admin", changedAt: "2026-08-15T01:00:00.000Z" },
    ]);
    expect(findOpenSuspension(periods)?.startDate).toBe("2026-08-15");
  });

  it("blocks the whole closed period and lets the seller sell again on the lift date", () => {
    const periods = getSuspensionPeriods(
      record([entry({}), entry({ operation: "suspension_lifted", newValue: "2026-10-01", changedAt: "2026-10-01T01:00:00.000Z" })]),
    );
    expect(isDateInSuspension(periods, "2026-08-14")).toBe(false);
    expect(isDateInSuspension(periods, "2026-08-15")).toBe(true);
    expect(isDateInSuspension(periods, "2026-09-30")).toBe(true);
    expect(isDateInSuspension(periods, "2026-10-01")).toBe(false);
  });

  it("keeps every period, so a sale backdated into an earlier suspension is still blocked", () => {
    const periods = getSuspensionPeriods(
      record([
        entry({ newValue: "2026-03-01", changedAt: "2026-03-01T01:00:00.000Z" }),
        entry({ operation: "suspension_lifted", newValue: "2026-03-31", changedAt: "2026-03-31T01:00:00.000Z" }),
        entry({ newValue: "2026-08-15", changedAt: "2026-08-15T01:00:00.000Z" }),
        entry({ operation: "suspension_lifted", newValue: "2026-09-15", changedAt: "2026-09-15T01:00:00.000Z" }),
      ]),
    );
    expect(periods).toHaveLength(2);
    expect(isDateInSuspension(periods, "2026-03-15")).toBe(true);
    expect(isDateInSuspension(periods, "2026-04-01")).toBe(false);
    expect(isDateInSuspension(periods, "2026-08-20")).toBe(true);
    expect(isDateInSuspension(periods, "2026-09-15")).toBe(false);
  });

  it("closes an open suspension at the end date when the seller is ended", () => {
    const periods = getSuspensionPeriods(
      record([
        entry({}),
        entry({ operation: "revoked", newValue: "2026-09-30", reason: "Resigned", changedAt: "2026-09-30T01:00:00.000Z" }),
      ]),
    );
    expect(periods).toEqual([
      { startDate: "2026-08-15", endDate: "2026-09-30", reason: "Policy review", actorId: "dev-admin", changedAt: "2026-08-15T01:00:00.000Z" },
    ]);
  });

  it("falls back to the legacy single date on an old suspended record", () => {
    const periods = getSuspensionPeriods({ history: [], suspensionEffectiveDate: "2026-08-15", adminStatus: "suspended" });
    expect(periods).toEqual([{ startDate: "2026-08-15", endDate: null, reason: null, actorId: "", changedAt: "" }]);
  });

  it("treats a reactivated entry as a lift for older records", () => {
    const periods = getSuspensionPeriods(
      record([entry({}), entry({ operation: "reactivated", newValue: "2026-10-01", changedAt: "2026-10-01T01:00:00.000Z" })]),
    );
    expect(periods[0]?.endDate).toBe("2026-10-01");
  });
});
