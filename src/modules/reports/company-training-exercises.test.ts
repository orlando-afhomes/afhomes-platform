// Reconciliation with the company's own worked answers: "AFhomes Commission System - Training Exercises" (v1.2, 2026-10-25),
// Exercises 2 to 4 (September 2026). The expected figures below are the workbook's "EXPECTED" and "Expected result" cells, not output of this code.
// Setup in the workbook: SVD Vera Santos > SSM Sam Reyes > SM Mia Cruz > OSTs Omar Lim (salesperson) and Olga Tan (referrer).
// Sales: Ana Dela Cruz VIP 500,000 (Omar, referrer Olga, paid 200,000); Ben Garcia VIP 800,000 (Omar, paid 100,000);
// Carla Mendoza IGP 2,000,000 (Mia, paid 800,000). Every IST has a 1 September contract start, so September is the Qualifying Period.
import { describe, expect, it } from "vitest";
import { SHIPPED_ALLOWANCE_TERMS, calculateAllowances, type AllowanceStretch } from "@/modules/commissions/allowances";
import { commissionStageAmounts, meetsPayoutRelease } from "@/modules/commissions/rules";
import { approvedCollectionMilestone, outstandingBalanceCentavos } from "@/modules/finance/rules";
import type { Payment } from "@/modules/finance/types";
import { pesos } from "@/shared/lib/money";

const receipt = (id: string, amount: number, paidDate: string): Payment => ({
  id, contractId: "c", customerId: "cus", saleId: "s", purpose: "installment", amountCentavos: pesos(amount), method: "cash", paidDate,
  referenceNo: id, evidenceFileName: null, submittedBy: "clerk", submittedAt: `${paidDate}T01:00:00Z`, status: "verified", verifiedBy: "sup",
  verifiedAt: `${paidDate}T02:00:00Z`, verifiedDate: paidDate, decisionReason: null, adjustments: [], history: [],
}) as unknown as Payment;

describe("company training exercise 3: receipts", () => {
  it("VIP 500,000 with 200,000 paid is 40%: Closed Deal and Stage 1 reached", () => {
    const paid = [receipt("ana", 200_000, "2026-09-15")];
    expect(approvedCollectionMilestone(pesos(500_000), paid, 2_500)?.countedDate).toBe("2026-09-15"); // Closed Deal at 25%
    expect(meetsPayoutRelease({ priceCentavos: pesos(500_000) }, paid)).toBe(true); // Stage 1 at 40%
    expect(outstandingBalanceCentavos({ priceCentavos: pesos(500_000) }, paid)).toBe(pesos(300_000));
  });

  it("VIP 800,000 with 100,000 paid is 12.5%: no Closed Deal yet (VIP needs 25%) and nothing releases", () => {
    const paid = [receipt("ben", 100_000, "2026-09-18")];
    expect(approvedCollectionMilestone(pesos(800_000), paid, 2_500)).toBeNull();
    expect(meetsPayoutRelease({ priceCentavos: pesos(800_000) }, paid)).toBe(false);
    expect(outstandingBalanceCentavos({ priceCentavos: pesos(800_000) }, paid)).toBe(pesos(700_000)); // "balance 700,000.00"
  });

  it("IGP 2,000,000 with 800,000 paid is 40%: Stage 1 reached", () => {
    expect(meetsPayoutRelease({ priceCentavos: pesos(2_000_000) }, [receipt("carla", 800_000, "2026-09-22")])).toBe(true);
  });
});

describe("company training exercise 4: September payout list", () => {
  it("Mia Cruz DSC 64,000 = IGP 8% x 2,000,000 x 40% at stage 1 (the rest, 96,000, waits for the full-payment stage)", () => {
    expect(commissionStageAmounts(pesos(2_000_000), 800, "IGP")).toEqual([
      { stage: "stage1", amountCentavos: pesos(64_000) },
      { stage: "full", amountCentavos: pesos(96_000) },
    ]);
  });

  it("Omar Lim DSC 50,000 = VIP 10% x 500,000 all at 40%, and Olga Tan DRI 25,000 = 5% x 500,000", () => {
    expect(commissionStageAmounts(pesos(500_000), 1_000, "VIP")).toEqual([{ stage: "stage1", amountCentavos: pesos(50_000) }]);
    expect(commissionStageAmounts(pesos(500_000), 500, "VIP")).toEqual([{ stage: "stage1", amountCentavos: pesos(25_000) }]);
  });
});

describe("company training exercise 4: September payroll (BA 90,000, PA 40,000, PB 25,000)", () => {
  // Team closed TCP = Ana 500,000 + Carla 2,000,000 (Ben is not closed). Collections = 200,000 + 100,000 + 800,000.
  const stretch = (days: number, teamTcp: number, collections: number): AllowanceStretch =>
    ({ days, teamTcpCentavos: pesos(teamTcp), collectionsCentavos: pesos(collections), assumedCreditCentavos: 0 });
  const none = stretch(0, 0, 0);
  const september = (position: keyof typeof SHIPPED_ALLOWANCE_TERMS) =>
    calculateAllowances({ daysInMonth: 30, terms: SHIPPED_ALLOWANCE_TERMS[position], qualifying: stretch(30, 2_500_000, 1_100_000), extended: none });

  it("Vera Santos (SVD): BA 50,000 only", () => {
    expect(september("SVD")).toEqual({ baCentavos: pesos(50_000), paCentavos: 0, pbCentavos: 0 });
  });

  it("Sam Reyes (SSM): BA 25,000 + PA 25,000 = 50,000", () => {
    expect(september("SSM")).toEqual({ baCentavos: pesos(25_000), paCentavos: pesos(25_000), pbCentavos: 0 });
  });

  it("Mia Cruz (SM): BA 15,000 + PA 15,000 + PB 25,000 = 55,000", () => {
    expect(september("SM")).toEqual({ baCentavos: pesos(15_000), paCentavos: pesos(15_000), pbCentavos: pesos(25_000) });
  });

  it("the three together are BA 90,000, PA 40,000 and PB 25,000", () => {
    const all = (["SVD", "SSM", "SM"] as const).map(september);
    expect(all.reduce((sum, row) => sum + row.baCentavos, 0)).toBe(pesos(90_000));
    expect(all.reduce((sum, row) => sum + row.paCentavos, 0)).toBe(pesos(40_000));
    expect(all.reduce((sum, row) => sum + row.pbCentavos, 0)).toBe(pesos(25_000));
  });
});
