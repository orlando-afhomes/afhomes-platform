// Hand-worked checks for the money totals behind the reports. Every expected figure below was worked out on paper from the
// examples and tables in the business rules (docs 07, 08, 11 and 13), not copied from the code's own output.
import { describe, expect, it } from "vitest";
import { SHIPPED_ALLOWANCE_TERMS, calculateAllowances, type AllowanceStretch } from "@/modules/commissions/allowances";
import { clawbackBalance, commissionStageAmounts, meetsPayoutRelease, payoutReleaseDate, planClawbackOffsets } from "@/modules/commissions/rules";
import type { CommissionClawback } from "@/modules/commissions/types";
import { approvedCollectionMilestone, collectionPercent, outstandingBalanceCentavos, periodCollections } from "@/modules/finance/rules";
import type { Payment } from "@/modules/finance/types";
import { confirmedValueInPeriod, mySales, teamSales, totalsFor } from "@/modules/sales/rules";
import type { Sale } from "@/modules/sales/types";
import { pesos } from "@/shared/lib/money";

const contract = { priceCentavos: pesos(240_000) };

function receipt(id: string, amount: number, paidDate: string, extra: Partial<Payment> = {}): Payment {
  return {
    id, contractId: "c1", customerId: "cus1", saleId: "s1", purpose: "installment", amountCentavos: pesos(amount), method: "bank_transfer",
    paidDate, referenceNo: `PAY-${id}`, evidenceFileName: null, submittedBy: "clerk", submittedAt: `${paidDate}T01:00:00Z`,
    status: "verified", verifiedBy: "fin", verifiedAt: `${paidDate}T02:00:00Z`, verifiedDate: paidDate, decisionReason: null, adjustments: [], history: [],
    ...extra,
  } as Payment;
}

describe("collections on a PHP 240,000 contract (docs 07 and 11)", () => {
  it("counts the sale at exactly 25%: PHP 60,000 is enough, PHP 59,999 is not", () => {
    // 25% of 240,000 = 60,000. Balance = 240,000 - 60,000 = 180,000.
    const atLimit = [receipt("p1", 60_000, "2026-10-28")];
    expect(approvedCollectionMilestone(contract.priceCentavos, atLimit, 2_500)?.countedDate).toBe("2026-10-28");
    expect(collectionPercent(contract, atLimit)).toBe(25);
    expect(outstandingBalanceCentavos(contract, atLimit)).toBe(pesos(180_000));
    expect(approvedCollectionMilestone(contract.priceCentavos, [receipt("p2", 59_999, "2026-10-28")], 2_500)).toBeNull();
  });

  it("reaches the 25% milestone on the receipt that crosses it, not before", () => {
    // 30,000 + 29,999 = 59,999 (not yet). The third receipt of 1 peso makes 60,000.
    const receipts = [receipt("a", 30_000, "2026-10-05"), receipt("b", 29_999, "2026-10-12"), receipt("c", 1, "2026-10-20")];
    expect(approvedCollectionMilestone(contract.priceCentavos, receipts.slice(0, 2), 2_500)).toBeNull();
    expect(approvedCollectionMilestone(contract.priceCentavos, receipts, 2_500)?.payment.id).toBe("c");
  });

  it("releases the commission at exactly 40% (PHP 96,000) and from the first day of the next month", () => {
    // 40% of 240,000 = 96,000. Reached on 20 Oct, so a payout may be recorded from 1 Nov.
    const reached = [receipt("a", 60_000, "2026-10-05"), receipt("b", 36_000, "2026-10-20")];
    expect(meetsPayoutRelease(contract, reached)).toBe(true);
    expect(payoutReleaseDate(contract, reached)).toBe("2026-11-01");
    const justUnder = [receipt("a", 60_000, "2026-10-05"), receipt("b", 35_999, "2026-10-20")];
    expect(meetsPayoutRelease(contract, justUnder)).toBe(false);
    expect(payoutReleaseDate(contract, justUnder)).toBeNull();
  });

  it("takes a reversal back out: 100,000 less a 10,000 reversal is 90,000, below the 96,000 release line", () => {
    const reversed = receipt("a", 100_000, "2026-10-05", {
      adjustments: [{ id: "adj", kind: "reversal", amountCentavos: pesos(10_000), date: "2026-10-25", reason: "", actorId: "fin" }],
    });
    expect(outstandingBalanceCentavos(contract, [reversed])).toBe(pesos(150_000));
    expect(meetsPayoutRelease(contract, [reversed])).toBe(false);
  });

  it("totals a period's collections by counted date and shows reversals in their own month", () => {
    // October: 100,000 on 5 Oct + 50,000 on 28 Oct = 150,000. A late receipt paid 29 Sep but counted 2 Oct also lands in October.
    // November: a 30,000 reversal of the 5 Oct receipt on 3 Nov.
    const payments = [
      receipt("a", 100_000, "2026-10-05", { adjustments: [{ id: "x", kind: "reversal", amountCentavos: pesos(30_000), date: "2026-11-03", reason: "", actorId: "fin" }] }),
      receipt("b", 50_000, "2026-10-28"),
      receipt("late", 10_000, "2026-09-29", { countedDate: "2026-10-02" }),
    ];
    expect(periodCollections(payments, "2026-10-01", "2026-10-31")).toEqual({ gross: pesos(160_000), adjusted: 0, net: pesos(160_000) });
    expect(periodCollections(payments, "2026-11-01", "2026-11-30")).toEqual({ gross: 0, adjusted: pesos(30_000), net: -pesos(30_000) });
    expect(periodCollections(payments, "2026-10-01", "2026-11-30")).toEqual({ gross: pesos(160_000), adjusted: pesos(30_000), net: pesos(130_000) });
    expect(periodCollections(payments, "2026-09-01", "2026-09-30")).toEqual({ gross: 0, adjusted: 0, net: 0 });
  });

  it("does not count a receipt that is not verified", () => {
    const pending = receipt("p", 240_000, "2026-10-05", { status: "submitted", verifiedDate: null });
    expect(outstandingBalanceCentavos(contract, [pending])).toBe(pesos(240_000));
    expect(periodCollections([pending], "2026-10-01", "2026-10-31").gross).toBe(0);
  });
});

describe("sales totals (doc 13 section 8)", () => {
  const adj = (id: string, date: string, amount: number, kind: "confirmation" | "reversal" | "reconfirmation" | "amendment") =>
    ({ id, date, amountCentavos: pesos(amount), kind, reason: "", actorId: "fin" });
  const sale = (id: string, value: number, sellerMemberId: string, team: string[], status: Sale["status"] = "confirmed", referrerMemberId: string | null = null) =>
    ({ id, contractId: `c-${id}`, customerId: "cus1", productCode: "S1", branchId: "b", valueCentavos: pesos(value), recordedDate: "2026-10-01", sellerMemberId, referrerMemberId,
      team: team.map((memberId) => ({ memberId, displayName: memberId, designation: "SM" })), status, confirmedDate: status === "confirmed" ? "2026-10-10" : null, adjustments: [] }) as unknown as Sale;

  it("Team Sales: own 200,000 + downline 800,000 = 1,000,000 with no double counting", () => {
    const sales = [
      sale("own", 200_000, "leader", ["leader"]),
      sale("down1", 300_000, "d1", ["d1", "leader"]),
      sale("down2", 500_000, "d2", ["d2", "d1", "leader"]),
      sale("other", 999_000, "x", ["x"]),
    ];
    expect(totalsFor(teamSales(sales, "leader")).confirmed).toBe(pesos(1_000_000));
    expect(totalsFor(mySales(sales, "leader")).confirmed).toBe(pesos(200_000));
    expect(teamSales(sales, "leader")).toHaveLength(3);
  });

  it("Pending and Confirmed stay separate; Overall = Confirmed + Pending; Cancelled and Rejected are left out", () => {
    const sales = [
      sale("c1", 240_000, "m", ["m"], "confirmed"),
      sale("c2", 220_000, "m", ["m"], "confirmed"),
      sale("p1", 240_000, "m", ["m"], "pending"),
      sale("x1", 240_000, "m", ["m"], "cancelled" as Sale["status"]),
      sale("x2", 240_000, "m", ["m"], "rejected" as Sale["status"]),
    ];
    expect(totalsFor(sales)).toEqual({ confirmed: pesos(460_000), pending: pesos(240_000), overall: pesos(700_000), confirmedCount: 2, pendingCount: 1 });
  });

  it("Reversal and reconfirmation: Oct +240,000, Nov -240,000, Dec +240,000 nets to 240,000", () => {
    const adjustments = [adj("1", "2026-10-20", 240_000, "confirmation"), adj("2", "2026-11-10", -240_000, "reversal"), adj("3", "2026-12-05", 240_000, "reconfirmation")];
    expect(confirmedValueInPeriod([{ adjustments }], "2026-10-01", "2026-10-31")).toBe(pesos(240_000));
    expect(confirmedValueInPeriod([{ adjustments }], "2026-11-01", "2026-11-30")).toBe(-pesos(240_000));
    expect(confirmedValueInPeriod([{ adjustments }], "2026-12-01", "2026-12-31")).toBe(pesos(240_000));
    expect(confirmedValueInPeriod([{ adjustments }], "2026-10-01", "2026-12-31")).toBe(pesos(240_000));
  });

  it("Price amendment: 240,000 amended to 220,000 books -20,000 in the approval month and nets to 220,000", () => {
    const adjustments = [adj("1", "2026-10-20", 240_000, "confirmation"), adj("2", "2026-11-12", -20_000, "amendment")];
    expect(confirmedValueInPeriod([{ adjustments }], "2026-10-01", "2026-10-31")).toBe(pesos(240_000));
    expect(confirmedValueInPeriod([{ adjustments }], "2026-11-01", "2026-11-30")).toBe(-pesos(20_000));
    expect(confirmedValueInPeriod([{ adjustments }], "2026-10-01", "2026-11-30")).toBe(pesos(220_000));
  });
});

describe("commission amounts and clawback set-off (doc 08)", () => {
  const clawback = (id: string, amount: number, raisedDate: string, extra: Partial<CommissionClawback> = {}): CommissionClawback => ({
    id, commissionId: "com", saleId: "s1", recipientMemberId: "m", trigger: "cancellation", raisedDate, amountCentavos: pesos(amount), recoveries: [], writeOff: null, ...extra,
  });

  it("VIP commission is rate x contract value: 5% of 240,000 = 12,000; 2.5% = 6,000", () => {
    expect(commissionStageAmounts(pesos(240_000), 500, "VIP")).toEqual([{ stage: "stage1", amountCentavos: pesos(12_000) }]);
    expect(commissionStageAmounts(pesos(240_000), 250, "VIP")).toEqual([{ stage: "stage1", amountCentavos: pesos(6_000) }]);
  });

  it("takes the owed amount out first: 20,000 payable less 5,000 owed leaves 15,000 paid", () => {
    const plan = planClawbackOffsets([clawback("k1", 5_000, "2026-11-10")], "2026-10-01", pesos(20_000));
    expect(plan).toEqual([{ clawbackId: "k1", amountCentavos: pesos(5_000) }]);
    expect(pesos(20_000) - plan.reduce((sum, item) => sum + item.amountCentavos, 0)).toBe(pesos(15_000));
  });

  it("recovers oldest first and never pays below zero: 8,000 then 12,000 of a 20,000 payout, 3,000 carried forward", () => {
    const owed = [clawback("later", 15_000, "2026-11-20"), clawback("older", 8_000, "2026-11-05")];
    const plan = planClawbackOffsets(owed, "2026-10-01", pesos(20_000));
    expect(plan).toEqual([{ clawbackId: "older", amountCentavos: pesos(8_000) }, { clawbackId: "later", amountCentavos: pesos(12_000) }]);
    expect(clawbackBalance(clawback("later", 15_000, "2026-11-20", { recoveries: [{ date: "2026-12-01", amountCentavos: pesos(12_000), reference: "R", actorId: "a" }] }))).toBe(pesos(3_000));
  });

  it("takes nothing before the person's signing date, without a signing date, or for a written-off clawback", () => {
    expect(planClawbackOffsets([clawback("k", 5_000, "2026-11-05")], "2026-11-10", pesos(20_000))).toEqual([]);
    expect(planClawbackOffsets([clawback("k", 5_000, "2026-11-05")], null, pesos(20_000))).toEqual([]);
    const writtenOff = clawback("k", 5_000, "2026-11-20", { writeOff: { date: "2026-11-25", actorId: "a", reason: "r" } });
    expect(clawbackBalance(writtenOff)).toBe(0);
    expect(planClawbackOffsets([writtenOff], "2026-10-01", pesos(20_000))).toEqual([]);
  });

  it("counts part-recovered clawbacks by what is left: 10,000 less 4,000 recovered owes 6,000", () => {
    const partly = clawback("k", 10_000, "2026-11-05", { recoveries: [{ date: "2026-11-30", amountCentavos: pesos(4_000), reference: "R", actorId: "a" }] });
    expect(clawbackBalance(partly)).toBe(pesos(6_000));
    expect(planClawbackOffsets([partly], "2026-10-01", pesos(20_000))).toEqual([{ clawbackId: "k", amountCentavos: pesos(6_000) }]);
  });
});

describe("leader allowances for a 30-day month, SM terms (doc 08 section 15)", () => {
  const sm = SHIPPED_ALLOWANCE_TERMS.SM; // BA/PA 15,000; PB 1%; targets 200,000 / 1,000,000 / 2,000,000
  const stretch = (days: number, teamTcp: number, collections: number, credit = 0): AllowanceStretch =>
    ({ days, teamTcpCentavos: pesos(teamTcp), collectionsCentavos: pesos(collections), assumedCreditCentavos: pesos(credit) });
  const none = stretch(0, 0, 0);
  const run = (qualifying: AllowanceStretch, extended: AllowanceStretch, withholdBa = false) =>
    calculateAllowances({ daysInMonth: 30, terms: sm, qualifying, extended, withholdBa });

  it("pays all three: KPI 2,500,000 and collections 800,000 = BA 15,000 + PA 15,000 + PB 1% x MIN(2,500,000; 800,000 / 40% = 2,000,000) = 20,000", () => {
    expect(run(none, stretch(30, 2_500_000, 800_000))).toEqual({ baCentavos: pesos(15_000), paCentavos: pesos(15_000), pbCentavos: pesos(20_000) });
  });

  it("loses PB when collections are one peso short of 40% of the PB target (799,999 < 800,000), but keeps BA and PA", () => {
    expect(run(none, stretch(30, 2_500_000, 799_999))).toEqual({ baCentavos: pesos(15_000), paCentavos: pesos(15_000), pbCentavos: 0 });
  });

  it("pays the Qualifying Period BA by days with no production test: 10 of 30 days = 5,000, nothing else", () => {
    expect(run(stretch(10, 0, 0), stretch(20, 0, 0))).toEqual({ baCentavos: pesos(5_000), paCentavos: 0, pbCentavos: 0 });
  });

  it("withholding BA removes the whole BA only; PA and PB stay", () => {
    expect(run(none, stretch(30, 2_500_000, 800_000), true)).toEqual({ baCentavos: 0, paCentavos: pesos(15_000), pbCentavos: pesos(20_000) });
  });

  it("adds assumed credit to both KPI and collections: 150,000 + 50,000 credit passes BA, 29,999 + 50,000 credit (79,999 < 80,000) does not", () => {
    expect(run(none, stretch(30, 150_000, 40_000, 50_000)).baCentavos).toBe(pesos(15_000));
    expect(run(none, stretch(30, 150_000, 29_999, 50_000)).baCentavos).toBe(0);
  });
});
