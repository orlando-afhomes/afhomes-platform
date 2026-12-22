import { describe, expect, it } from "vitest";
import type { CommissionRatePeriod, CommissionRateSetting } from "@/modules/commissions/types";
import type { Designation } from "@/modules/organization/types";
import { missingCommissionRatesFor, missingRateMessage } from "@/modules/commissions/readiness";

const rate = (memberId: string, role: "DSC" | "DRI", rateBp = 500): CommissionRateSetting => ({
  memberId, product: "VIP", role, rateBp,
});
const period = (designation: Designation, role: "DSC" | "DRI", over: Partial<CommissionRatePeriod> = {}): CommissionRatePeriod => ({
  id: `p-${designation}-${role}`, product: "VIP", designation, role, rateBp: 500,
  effectiveFrom: "2026-01-01", effectiveUntil: null, version: 1, ...over,
});
const check = (input: Partial<Parameters<typeof missingCommissionRatesFor>[0]> = {}) => missingCommissionRatesFor({
  contract: { status: "submitted" },
  sale: { sellerMemberId: "seller", referrerMemberId: null },
  sellerId: null,
  overrides: [],
  periods: [],
  designations: new Map([["seller", "OST"], ["ref", "SM"]]),
  asOfDate: "2026-12-17",
  ...input,
});

describe("deal readiness", () => {
  it("reports the missing closing-seller rate", () => {
    const missing = check({ designations: new Map() });
    expect(missing).toEqual([{ role: "DSC", memberId: "seller", memberName: null }]);
    expect(missingRateMessage(missing[0])).toBe("Add a VIP DSC rate period or record an approved seller-specific rate for the closing seller before approving the deal.");
  });

  it("accepts an approved zero and ignores a missing referrer", () => {
    expect(check({ overrides: [rate("seller", "DSC", 0)], memberNames: new Map([["seller", "Ana Cruz"]]) })).toEqual([]);
  });

  it("accepts a schedule period covering the approval date", () => {
    expect(check({ periods: [period("OST", "DSC")] })).toEqual([]);
    expect(check({ periods: [period("OST", "DSC", { effectiveUntil: "2026-12-16" })] })).toEqual([
      { role: "DSC", memberId: "seller", memberName: null },
    ]);
  });

  it("reports the referrer's missing DRI rate by name", () => {
    const missing = check({
      sale: { sellerMemberId: "seller", referrerMemberId: "ref" },
      overrides: [rate("seller", "DSC")],
      memberNames: new Map([["ref", "Sara Reyes"]]),
    });
    expect(missing).toEqual([{ role: "DRI", memberId: "ref", memberName: "Sara Reyes" }]);
    expect(missingRateMessage(missing[0])).toBe("Add a VIP DRI rate period or record an approved seller-specific rate for Sara Reyes before approving the deal.");
  });

  it("does not block an issued number or a cancelled contract", () => {
    expect(missingCommissionRatesFor({
      contract: { status: "finalized", vipNumber: "26120200001B1C01S" },
      sale: { sellerMemberId: "seller", referrerMemberId: null }, sellerId: null,
      overrides: [], periods: [], designations: new Map(), asOfDate: "2026-12-17",
    })).toEqual([]);
    expect(missingCommissionRatesFor({
      contract: { status: "cancelled" }, sale: { sellerMemberId: "seller", referrerMemberId: null }, sellerId: null,
      overrides: [], periods: [], designations: new Map(), asOfDate: "2026-12-17",
    })).toEqual([]);
  });
});
