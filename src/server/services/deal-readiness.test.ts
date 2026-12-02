import { describe, expect, it } from "vitest";
import type { CommissionRateSetting } from "@/modules/commissions/types";
import { missingCommissionRatesFor, missingRateMessage } from "@/modules/commissions/readiness";

const rate = (memberId: string, role: "DSC" | "DRI", rateBp = 500): CommissionRateSetting => ({
  memberId, product: "VIP", role, rateBp, standardRateBp: rateBp,
});

describe("deal readiness", () => {
  it("reports the missing closing-seller rate", () => {
    const missing = missingCommissionRatesFor({ status: "submitted" }, { sellerMemberId: "seller", referrerMemberId: null }, null, []);
    expect(missing).toEqual([{ role: "DSC", memberId: "seller", memberName: null }]);
    expect(missingRateMessage(missing[0])).toBe("Record the approved DSC rate for the closing seller before approving the deal.");
  });

  it("accepts an approved zero and ignores a missing referrer", () => {
    const missing = missingCommissionRatesFor(
      { status: "submitted" },
      { sellerMemberId: "seller", referrerMemberId: null },
      null,
      [rate("seller", "DSC", 0)],
      new Map([["seller", "Ana Cruz"]]),
    );
    expect(missing).toEqual([]);
  });

  it("reports the referrer's missing DRI rate by name", () => {
    const missing = missingCommissionRatesFor(
      { status: "submitted" },
      { sellerMemberId: "seller", referrerMemberId: "ref" },
      null,
      [rate("seller", "DSC")],
      new Map([["ref", "Sara Reyes"]]),
    );
    expect(missing).toEqual([{ role: "DRI", memberId: "ref", memberName: "Sara Reyes" }]);
    expect(missingRateMessage(missing[0])).toBe("Record the approved DRI rate for Sara Reyes before approving the deal.");
  });

  it("does not block an issued number or a cancelled contract", () => {
    expect(missingCommissionRatesFor({ status: "finalized", vipNumber: "26120200001B1C01S" }, { sellerMemberId: "seller", referrerMemberId: null }, null, [])).toEqual([]);
    expect(missingCommissionRatesFor({ status: "cancelled" }, { sellerMemberId: "seller", referrerMemberId: null }, null, [])).toEqual([]);
  });
});
