import { describe, expect, it } from "vitest";
import type { Contract } from "@/modules/contracts/types";
import type { Payment } from "@/modules/finance/types";
import { clawbackOffsetEligible, collectedPercent, commissionRateProblem, commissionStageAmounts, defaultVipRateSettings, MAX_COMMISSION_RATE_BP, meetsPayoutRelease, parseCommissionRate, payoutReleaseDate, payoutReleaseDateFor, payoutThresholdDate, planClawbackOffsets } from "./rules";
import type { CommissionClawback } from "./types";

const contract = { priceCentavos: 7_200_000 } as Pick<Contract, "priceCentavos">;

describe("new seller default VIP rates", () => {
  const positionRates = [
    { designation: "OST" as const, role: "DSC" as const, rateBp: 500, approvalReference: "ADM-1" },
    { designation: "OST" as const, role: "DRI" as const, rateBp: 200, approvalReference: "ADM-1" },
  ];

  it("copies the approved position standard for both roles", () => {
    expect(defaultVipRateSettings("m1", "OST", positionRates)).toEqual([
      { memberId: "m1", product: "VIP", role: "DSC", rateBp: 500, standardRateBp: 500 },
      { memberId: "m1", product: "VIP", role: "DRI", rateBp: 200, standardRateBp: 200 },
    ]);
  });

  it("leaves a rate unset when the position has no approved standard", () => {
    expect(defaultVipRateSettings("m2", "SVD", positionRates)).toEqual([]);
  });
});

describe("commission rate ceiling", () => {
  it("accepts 0 and 100% and rejects negative, fractional or above-100% values", () => {
    expect(commissionRateProblem(0)).toBeNull();
    expect(commissionRateProblem(MAX_COMMISSION_RATE_BP)).toBeNull();
    expect(commissionRateProblem(-1)).toMatch(/0% to 100%/);
    expect(commissionRateProblem(10_000.5)).toMatch(/0% to 100%/);
    expect(commissionRateProblem(10_001)).toMatch(/0% to 100%/);
    expect(commissionRateProblem(20_000)).toMatch(/0% to 100%/);
  });

  it("parseCommissionRate refuses a typed value above 100%", () => {
    expect(parseCommissionRate("5.00")).toBe(500);
    expect(parseCommissionRate("100")).toBe(10_000);
    expect(parseCommissionRate("100.01")).toBeNull();
    expect(parseCommissionRate("200")).toBeNull();
  });
});

const payment = (id: string, amountCentavos: number, verifiedDate: string | null, over: Partial<Payment> = {}): Payment => ({
  id,
  contractId: "c1",
  customerId: "cu1",
  saleId: null,
  purpose: "installment",
  amountCentavos,
  method: "Cash",
  paidDate: verifiedDate ?? "2026-11-01",
  referenceNo: id,
  evidenceFileName: null,
  submittedBy: "u1",
  submittedAt: "2026-11-01T01:00:00.000Z",
  status: "verified",
  verifiedBy: "u2",
  verifiedAt: verifiedDate ? `${verifiedDate}T02:00:00.000Z` : null,
  verifiedDate,
  decisionReason: null,
  adjustments: [],
  history: [],
  ...over,
});

describe("40% payout release", () => {
  it("compares in integers at the exact threshold (B1: 2,880,000 centavos)", () => {
    expect(meetsPayoutRelease(contract, [payment("a", 2_879_999, "2026-11-02")])).toBe(false);
    expect(meetsPayoutRelease(contract, [payment("a", 2_880_000, "2026-11-02")])).toBe(true);
  });

  it("dates the threshold at the payment that reached it and opens payout on the first day of the next month (R8)", () => {
    const payments = [payment("a", 1_000_000, "2026-11-02"), payment("b", 1_550_000, "2026-11-10"), payment("c", 1_550_000, "2026-11-20")];
    expect(payoutThresholdDate(contract, payments)).toBe("2026-11-20");
    expect(payoutReleaseDate(contract, payments)).toBe("2026-12-01");
  });

  it("has no waiting period: a threshold on the last day of the month opens payout the next day", () => {
    expect(payoutReleaseDate(contract, [payment("a", 2_880_000, "2026-11-30")])).toBe("2026-12-01");
    expect(payoutReleaseDate(contract, [payment("a", 2_880_000, "2026-12-31")])).toBe("2027-01-01");
    expect(payoutReleaseDateFor(null)).toBeNull();
  });

  it("uses the receipt posting date for the release month, including late admission", () => {
    const backdated = payment("a", 2_880_000, "2026-11-05", { paidDate: "2026-10-31" });
    expect(payoutReleaseDate(contract, [backdated])).toBe("2026-11-01");
    expect(payoutReleaseDate(contract, [{ ...backdated, countedDate: "2026-11-01" }])).toBe("2026-12-01");
  });

  it("returns null while below the threshold", () => {
    expect(payoutThresholdDate(contract, [payment("a", 1_000_000, "2026-11-02")])).toBeNull();
    expect(payoutReleaseDate(contract, [])).toBeNull();
  });

  it("recalculates after a reversal drops net money below 40%", () => {
    const reversed = payment("a", 3_000_000, "2026-11-02", { adjustments: [{ id: "x", kind: "reversal", amountCentavos: 1_000_000, date: "2026-11-05", reason: "r", actorId: "u2" }] });
    expect(payoutThresholdDate(contract, [reversed])).toBeNull();
  });

  // A verified payment with no verifiedDate counts toward the total but cannot date the threshold.
  it("returns no date when the qualifying payment has no verification date", () => {
    expect(payoutThresholdDate(contract, [payment("a", 3_000_000, null)])).toBeNull();
  });
});

describe("collectedPercent", () => {
  it("rounds down and guards a zero price", () => {
    expect(collectedPercent(contract, [payment("a", 2_879_999, "2026-11-02")])).toBe(39);
    expect(collectedPercent({ priceCentavos: 0 }, [payment("a", 1, "2026-11-02")])).toBe(0);
  });
});

describe("commission stage amounts", () => {
  it("releases all VIP commission at Stage 1 and 40% of IGP with the rest at full payment", () => {
    expect(commissionStageAmounts(1_000_000, 500, "VIP")).toEqual([{ stage: "stage1", amountCentavos: 50_000 }]);
    expect(commissionStageAmounts(1_000_000, 500, "IGP")).toEqual([
      { stage: "stage1", amountCentavos: 20_000 },
      { stage: "full", amountCentavos: 30_000 },
    ]);
    expect(commissionStageAmounts(1_000_000, 0, "VIP")).toEqual([{ stage: "stage1", amountCentavos: 0 }]);
  });
});

describe("clawback offsets under the signed addendum", () => {
  const clawback = (id: string, raisedDate: string, amountCentavos: number, over: Partial<CommissionClawback> = {}): CommissionClawback => ({
    id, commissionId: `c-${id}`, saleId: "s1", recipientMemberId: "m1", trigger: "cancellation", raisedDate, amountCentavos, recoveries: [], writeOff: null, ...over,
  });

  it("offsets oldest first, never beyond the payable amount, and leaves the rest open", () => {
    const open = [clawback("b", "2026-11-10", 400_000), clawback("a", "2026-11-02", 700_000)];
    expect(planClawbackOffsets(open, "2026-11-01", 1_000_000)).toEqual([
      { clawbackId: "a", amountCentavos: 700_000 },
      { clawbackId: "b", amountCentavos: 300_000 },
    ]);
    expect(planClawbackOffsets(open, "2026-11-01", 0)).toEqual([]);
  });

  it("skips an unsigned seller, an event before signing, a settled balance and a written-off one", () => {
    const early = clawback("e", "2026-10-31", 500_000);
    const settled = clawback("s", "2026-11-05", 500_000, { recoveries: [{ date: "2026-11-06", amountCentavos: 500_000, reference: "r", actorId: "x" }] });
    const off = clawback("w", "2026-11-05", 500_000, { writeOff: { date: "2026-11-07", actorId: "x", reason: "r" } });
    expect(planClawbackOffsets([early, settled, off], "2026-11-01", 9_000_000)).toEqual([]);
    expect(clawbackOffsetEligible(clawback("n", "2026-11-05", 100), null)).toBe(false);
    expect(clawbackOffsetEligible(clawback("n", "2026-11-05", 100), "2026-11-05")).toBe(true);
  });
});
