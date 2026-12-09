import { describe, expect, it } from "vitest";
import type { AccreditationRecord } from "@/modules/accreditation/types";
import { manilaToday } from "@/modules/accreditation/dates";
import { resolveAccreditationDisplay } from "./display";

const record = (overrides: Partial<AccreditationRecord> = {}): AccreditationRecord => ({
  id: "acc-1",
  memberId: "mem-1",
  classification: "OST",
  adminStatus: "active",
  originalAccreditationDate: "2026-01-01",
  effectiveDate: "2026-01-01",
  expiryDate: "2027-01-01",
  aaNumber: "AAO26010001",
  history: [],
  ...overrides,
});

describe("accreditation display with an end date", () => {
  it("shows a future end date even when the record is still active", () => {
    const state = resolveAccreditationDisplay([record({ endDate: "2099-01-01" })]);
    expect(state.kind).toBe("static");
    expect(state.kind === "static" ? state.label : "").toMatch(/^Ending on /);
  });

  it("shows Ended for a past end date", () => {
    const state = resolveAccreditationDisplay([record({ endDate: "2026-01-01" })]);
    expect(state).toMatchObject({ kind: "static", label: "Ended" });
  });

  it("keeps Cancelled before the end-date label", () => {
    const today = manilaToday();
    expect(resolveAccreditationDisplay([record({ adminStatus: "cancelled", endDate: today })])).toMatchObject({ kind: "static", label: "Cancelled" });
  });
});
