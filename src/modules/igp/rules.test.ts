import { describe, expect, it } from "vitest";
import { DEFAULT_IGP_GRANT_TIER_RULES, type IgpSale } from "./types";
import { buildJadNumber, grantTierRulesProblem, igpGrantTier, igpChangedValue, igpRefundedPayments, igpSaleAdjustments, defaultJadPrefix, formatIgpSeriesNumber, igpPriceBand, igpChecklist, igpMilestones, isValidJadNumber, jadNumberProblem } from "./rules";
import type { Payment } from "@/modules/finance/types";

describe("IGP numbering", () => {
  it("uses the reservation date, monthly sequence, ceiling price band, and terms", () => {
    expect(formatIgpSeriesNumber({ date: "2026-11-15", sequence: 1, priceCentavos: 180_000_000, scheme: "T", termMonths: 12, clauses: "S" })).toBe("A26111500012T12S");
    expect(formatIgpSeriesNumber({ date: "2026-11-20", sequence: 2, priceCentavos: 85_000_000, scheme: "C", termMonths: 1, clauses: "S" })).toBe("A26112000021C01S");
  });

  it("uses band 0 above 9,000,000 and keeps the number 16 characters", () => {
    const input = { date: "2026-11-20", sequence: 1, priceCentavos: 900_000_000, scheme: "C", termMonths: 1, clauses: "N" } as const;
    expect(igpPriceBand(input.priceCentavos)).toBe(9);
    expect(igpPriceBand(900_000_001)).toBe(0);
    const above = formatIgpSeriesNumber({ ...input, priceCentavos: 900_000_001 });
    expect(above).toBe("A26112000010C01N");
    expect(above).toHaveLength(16);
  });

  it("rejects an invalid price, impossible dates and overflowing sequences", () => {
    const input = { date: "2026-11-20", sequence: 1, priceCentavos: 900_000_000, scheme: "C", termMonths: 1, clauses: "N" } as const;
    expect(() => igpPriceBand(0)).toThrow(/valid property price/);
    expect(() => formatIgpSeriesNumber({ ...input, date: "2026-02-29" })).toThrow(/date/);
    expect(() => formatIgpSeriesNumber({ ...input, sequence: 10_000 })).toThrow(/sequence/);
  });
});

describe("IGP Formal VIP Grant card level", () => {
  const rules = DEFAULT_IGP_GRANT_TIER_RULES;
  it("picks Bronze from 1M, Silver from 2M and Gold from 4M, and none below 1M", () => {
    expect(igpGrantTier(99_999_999, rules)).toBeNull();
    expect(igpGrantTier(150_000_000, rules)).toBe("B1");
    expect(igpGrantTier(200_000_000, rules)).toBe("S1");
    expect(igpGrantTier(399_999_999, rules)).toBe("S1");
    expect(igpGrantTier(500_000_000, rules)).toBe("G1");
  });

  it("requires unique card levels with rising positive minimums", () => {
    expect(grantTierRulesProblem(rules)).toBeNull();
    expect(grantTierRulesProblem([])).toMatch(/at least one/);
    expect(grantTierRulesProblem([rules[0], rules[0]])).toMatch(/only once/);
    expect(grantTierRulesProblem([{ tier: "B1", minPriceCentavos: 0 }])).toMatch(/above zero/);
    expect(grantTierRulesProblem([rules[1], rules[0]])).toMatch(/higher minimum/);
  });
});

describe("JA&D accreditation number", () => {
  it("builds the number from the type, the approval date and the typed last four digits", () => {
    expect(buildJadNumber({ prefix: "JAI", approvedDate: "2026-11-15", sequence: "0001" })).toBe("JAI26110001");
    expect(buildJadNumber({ prefix: "JAO", approvedDate: "2023-01-01", sequence: "1234" })).toBe("JAO23011234");
    expect(() => buildJadNumber({ prefix: "JAI", approvedDate: "2026-11-15", sequence: "12" })).toThrow(/4 digits/);
    expect(() => buildJadNumber({ prefix: "JAI", approvedDate: "2026-11-15", sequence: "12a4" })).toThrow(/4 digits/);
    expect(() => buildJadNumber({ prefix: "", approvedDate: "2026-11-15", sequence: "0001" })).toThrow(/type/);
    expect(() => buildJadNumber({ prefix: "JAI", approvedDate: "2026-02-30", sequence: "0001" })).toThrow(/date/);
  });

  it("accepts only JAI or JAO plus YYMM that matches the approval date, with a sequence other than 0000", () => {
    expect(isValidJadNumber("JAI26110001", "2026-11-15")).toBe(true);
    expect(isValidJadNumber("JAI26110001", "2026-12-01")).toBe(false);
    expect(jadNumberProblem("JAI26110001", "2026-12-01")).toMatch(/match the approval date/);
    for (const bad of ["JAX26110001", "JAI2611001", "JAI26130001", "JAI26110000", "jai26110001"]) expect(isValidJadNumber(bad, "2026-11-15")).toBe(false);
  });

  it("starts the type from the seller designation", () => {
    expect(["SVD", "SSM", "SM"].map(defaultJadPrefix)).toEqual(["JAI", "JAI", "JAI"]);
    expect(defaultJadPrefix("OST")).toBe("JAO");
    expect(defaultJadPrefix(undefined)).toBe("");
  });
});

describe("IGP lifecycle", () => {
  it("skips documents that do not apply to cash or CTS entry", () => {
    expect(igpChecklist("C", "reservation").map(({ key }) => key)).toEqual(["reservation", "deed", "formal_grant", "lease", "spa"]);
    expect(igpChecklist("T", "cts").map(({ key }) => key)).toEqual(["cts", "goodwill_grant", "deed", "formal_grant", "lease", "spa"]);
  });

  it("counts only approved, net receipts and uses receipt dates in approval order", () => {
    const verified = (id: string, paidDate: string, amountCentavos: number): Payment => ({
      id, paidDate, amountCentavos, status: "verified", verifiedDate: "2026-11-21", adjustments: [],
    } as unknown as Payment);
    const payments = [
      verified("first", "2026-11-18", 10_000),
      { ...verified("pending", "2026-11-19", 100_000), status: "submitted" as const },
      verified("second", "2026-11-15", 30_000),
      { ...verified("third", "2026-11-20", 60_000), adjustments: [{ kind: "refund" as const, amountCentavos: 1 }] } as Payment,
    ];
    expect(igpMilestones(100_000, 1_000, payments)).toEqual({
      closedDealDate: "2026-11-18", stage1Date: "2026-11-18", fullPaymentDate: null,
    });
  });

  const paid = (id: string, purpose: string, amountCentavos: number, countedDate: string) => ({
    id, contractId: "sale", purpose, amountCentavos, status: "verified", paidDate: countedDate, countedDate, verifiedDate: countedDate, adjustments: [],
  }) as unknown as Payment;
  const sale = { id: "sale", status: "approved", priceCentavos: 100_000, thresholdBp: 1_000, adjustments: [] } as Pick<IgpSale, "id" | "status" | "priceCentavos" | "thresholdBp" | "adjustments">;
  const values = (entries: ReturnType<typeof igpSaleAdjustments>) => entries.map(({ date, amountCentavos }) => [date, amountCentavos]);

  it("values a sale at its price on the Closed Deal date and takes it back on the cancellation date", () => {
    const payments = [paid("fee", "reservation", 4_000, "2026-11-02"), paid("down", "down_payment", 6_000, "2026-11-20")];
    expect(igpSaleAdjustments(sale, payments.slice(0, 1), null)).toEqual([]);
    expect(igpSaleAdjustments({ ...sale, status: "pending" }, payments, null)).toEqual([]);
    expect(values(igpSaleAdjustments(sale, payments, null))).toEqual([["2026-11-20", 100_000]]);
    expect(values(igpSaleAdjustments({ ...sale, status: "cancelled" }, payments, "2027-01-05"))).toEqual([["2026-11-20", 100_000], ["2027-01-05", -100_000]]);
    expect(igpSaleAdjustments({ ...sale, status: "cancelled" }, payments.slice(0, 1), "2027-01-05")).toEqual([]);
  });

  it("never adds to a sale that already stores its adjustment, and leaves a replaced number at zero", () => {
    const payments = [paid("down", "down_payment", 50_000, "2026-11-20")];
    const adjustments = [{ id: "seed", date: "2026-11-21", amountCentavos: 100_000, kind: "confirmation" as const, reason: "", actorId: "system" }];
    expect(igpSaleAdjustments({ ...sale, adjustments }, payments, null)).toEqual(adjustments);
    expect(values(igpSaleAdjustments({ ...sale, adjustments, status: "cancelled" }, payments, "2027-01-05"))).toEqual([["2026-11-21", 100_000], ["2027-01-05", -100_000]]);
    expect(igpSaleAdjustments({ ...sale, adjustments, status: "replaced" }, payments, null)).toEqual([]);
  });

  it("takes the value of a Stopped Paying sale back on the day it was marked, and ignores a percent reached afterwards", () => {
    const payments = [paid("down", "down_payment", 50_000, "2026-11-20")];
    expect(values(igpSaleAdjustments({ ...sale, status: "defaulted" }, payments, "2027-03-02"))).toEqual([["2026-11-20", 100_000], ["2027-03-02", -100_000]]);
    expect(igpSaleAdjustments({ ...sale, status: "defaulted" }, [paid("late", "installment", 50_000, "2027-04-01")], "2027-03-02")).toEqual([]);
  });

  it("does not work out the value of an ended sale again once it is saved", () => {
    const late = [paid("late", "installment", 50_000, "2027-04-01")];
    const change = { id: "change", date: "2027-06-01", reason: "Cancelled", actorId: "admin" };
    // Stopped below the percent, paid later, then cancelled: it was never a Closed Deal in any month.
    const stopped = { ...sale, status: "defaulted" as const, valueSettled: true };
    const cancelled = { ...stopped, status: "cancelled" as const };
    expect(igpChangedValue(igpSaleAdjustments(stopped, late, null), cancelled, late, change)).toEqual([]);
    expect(igpSaleAdjustments(cancelled, late, "2027-06-01")).toEqual([]);
    // Stopped before the value was saved: both reported months are kept when it is cancelled.
    const reported = igpSaleAdjustments({ ...sale, status: "defaulted" }, [paid("down", "down_payment", 50_000, "2026-10-20")], "2026-12-05");
    expect(igpChangedValue(reported, { ...sale, status: "cancelled" }, [], change)).toEqual(reported);
  });

  it("keeps a reported month as it was and dates a price, status or number change in the open month", () => {
    const payments = [paid("down", "down_payment", 10_500, "2026-10-20")];
    const change = { id: "change", date: "2026-12-05", reason: "Correction", actorId: "admin" };
    const reported = igpSaleAdjustments(sale, payments, null);
    const after = (next: Partial<typeof sale>) => igpChangedValue(reported, { ...sale, ...next }, payments, change);
    const october = ["2026-10-20", 100_000];
    expect(values(after({ priceCentavos: 104_000 }))).toEqual([october, ["2026-12-05", 4_000]]);
    expect(values(after({ priceCentavos: 106_000 }))).toEqual([october, ["2026-12-05", -100_000]]);
    expect(values(after({ status: "defaulted" }))).toEqual([october, ["2026-12-05", -100_000]]);
    expect(values(after({ status: "replaced" }))).toEqual([october, ["2026-12-05", -100_000]]);
    // Nothing is stored when the value did not change.
    expect(after({})).toEqual([]);
    expect(values(igpChangedValue([], sale, payments, change))).toEqual([["2026-12-05", 100_000]]);

    // The sale below the percent again becomes a Closed Deal with the next receipt, once, and a stored entry is never rewritten.
    const below = { ...sale, priceCentavos: 106_000, adjustments: after({ priceCentavos: 106_000 }) };
    expect(igpSaleAdjustments(below, payments, null)).toEqual(below.adjustments);
    expect(values(igpSaleAdjustments(below, [...payments, paid("next", "installment", 5_000, "2026-12-20")], null))).toEqual([october, ["2026-12-05", -100_000], ["2026-12-20", 106_000]]);
    expect(values(igpSaleAdjustments({ ...sale, status: "replaced", adjustments: after({ status: "replaced" }) }, [], null))).toEqual([october, ["2026-12-05", -100_000]]);
  });

  it("spreads a refund over the receipts, newest first, and never above what was collected", () => {
    const payments = [paid("fee", "reservation", 1_000, "2026-11-02"), paid("one", "installment", 3_000, "2026-11-10"), paid("two", "installment", 2_000, "2026-12-10")];
    const refund = (amountCentavos: number, countedDate?: string) => ({ amountCentavos, date: "2026-12-28", reason: "Withdrew", countedDate });
    const taken = (list: Payment[]) => list.filter((item) => item.adjustments.length > 0).map((item) => [item.id, item.adjustments[0].amountCentavos, item.adjustments[0].date]);
    expect(taken(igpRefundedPayments(payments, refund(2_500)))).toEqual([["one", 500, "2026-12-28"], ["two", 2_000, "2026-12-28"]]);
    expect(taken(igpRefundedPayments([...payments].reverse(), refund(2_500)))).toEqual([["two", 2_000, "2026-12-28"], ["one", 500, "2026-12-28"]]);
    const all = igpRefundedPayments(payments, refund(9_000_000, "2027-01-01"));
    expect(taken(all)).toEqual([["fee-refund", 1_000, "2027-01-01"], ["one", 3_000, "2027-01-01"], ["two", 2_000, "2027-01-01"]]);
    // The reservation fee receipt stays whole: a cancellation does not undo the reservation.
    expect(all.find((item) => item.id === "fee")?.adjustments).toEqual([]);
    expect(all.reduce((sum, item) => sum + item.amountCentavos, 0)).toBe(6_000);
    expect(igpRefundedPayments(payments, null)).toEqual(payments);
    expect(igpRefundedPayments(payments, { amountCentavos: 0, date: null, reason: "Withdrew" })).toEqual(payments);
  });
});
