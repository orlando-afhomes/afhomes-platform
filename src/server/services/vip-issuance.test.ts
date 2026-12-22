// @vitest-environment node
import { describe, expect, it } from "vitest";
import { vipIssuance, type IssuanceRateContext } from "./commissions";
import type { CommissionRatePeriod, CommissionRateSetting } from "@/modules/commissions/types";
import type { Payment } from "@/modules/finance/types";
import { addDaysToDate, manilaToday } from "@/shared/lib/dates";

const contract: Parameters<typeof vipIssuance>[0] = {
  status: "submitted", productCode: "B1", classification: "S", paymentCode: "T04", requiredInitialCentavos: 2_550_000,
  schedule: [{ seq: 1, purpose: "reservation" as const, amountCentavos: 1_000_000, dueDate: null, label: "Reservation" }],
};
const sale = { status: "pending", approval: { approvedBy: "admin", approvedAt: "2026-12-15" }, sellerMemberId: "seller", referrerMemberId: null, valueCentavos: 7_200_000 } as const;
const rates = [{ memberId: "seller", product: "VIP" as const, role: "DSC" as const, rateBp: 0 }];
const payment = (amountCentavos: number, over: Partial<Payment> = {}) => ({ status: "verified", purpose: "installment", amountCentavos, adjustments: [], ...over }) as Payment;

const readiness = (payments: Payment[], terms = contract, approvedSale: Parameters<typeof vipIssuance>[1] = sale, context = rateContext) => vipIssuance(terms, approvedSale, payments, context, []);

const rateContext: IssuanceRateContext = {
  overrides: rates,
  periods: [],
  designations: new Map([["seller", "OST" as const]]),
};

describe("VIP issuance readiness", () => {
  it("issues before signing as soon as the full reservation is covered by allocated verified money", () => {
    expect(readiness([payment(500_000), payment(500_000)])).toMatchObject({ vipNumber: expect.stringMatching(/^\d{6}00001B1T04S$/), rates: [{ memberId: "seller", role: "DSC", rateBp: 0 }] });
  });

  it("excludes unverified and reversed money from the reservation", () => {
    expect(readiness([payment(1_000_000, { adjustments: [{ id: "adj", kind: "reversal", amountCentavos: 1, date: "2026-12-15", reason: "Correction", actorId: "finance" }] }), payment(1, { status: "submitted" })])).toBeNull();
  });

  it("does not use the reservation shortcut for a plan without a reservation line", () => {
    expect(readiness([payment(1_000_000)], { ...contract, schedule: [] })).toBeNull();
  });

  it("does not attach both commissions to one person without a verified referral", () => {
    expect(readiness([payment(1_000_000)], contract, { ...sale, referrerMemberId: "seller" })).toMatchObject({ blocker: expect.stringContaining("referral reference") });
  });

  it("pauses for an invalid payment code without failing receipt verification", () => {
    expect(readiness([payment(1_000_000)], { ...contract, paymentCode: "invalid" })).toMatchObject({ blocker: expect.stringContaining("payment code") });
  });

  it("still requires approval and a recorded rate before allocating a number", () => {
    expect(readiness([payment(1_000_000)], contract, { ...sale, approval: null })).toBeNull();
    expect(readiness([payment(1_000_000)], contract, sale, { overrides: [], periods: [], designations: rateContext.designations })).toMatchObject({ blocker: expect.stringContaining("DSC") });
  });

  it("uses the schedule period covering today and freezes its DSC and DRI rates", () => {
    const today = manilaToday();
    const periods: CommissionRatePeriod[] = [
      { id: "dsc", product: "VIP", designation: "OST", role: "DSC", rateBp: 800, effectiveFrom: "2020-01-01", effectiveUntil: null, version: 1 },
      { id: "dri", product: "VIP", designation: "SM", role: "DRI", rateBp: 250, effectiveFrom: "2020-01-01", effectiveUntil: null, version: 1 },
    ];
    const context = {
      overrides: [],
      periods,
      designations: new Map([["seller", "OST" as const], ["ref", "SM" as const]]),
    };
    expect(readiness([payment(1_000_000)], contract, { ...sale, referrerMemberId: "ref" }, context)).toMatchObject({
      vipNumber: expect.stringMatching(new RegExp(`^${today.slice(2, 4)}${today.slice(5, 7)}${today.slice(8, 10)}`)),
      rates: [
        { memberId: "seller", role: "DSC", rateBp: 800 },
        { memberId: "ref", role: "DRI", rateBp: 250 },
      ],
    });
  });

  it("gives a seller-specific override precedence over the schedule, including an approved zero", () => {
    const periods: CommissionRatePeriod[] = [
      { id: "dsc", product: "VIP", designation: "OST", role: "DSC", rateBp: 800, effectiveFrom: "2020-01-01", effectiveUntil: null, version: 1 },
      { id: "dri", product: "VIP", designation: "SM", role: "DRI", rateBp: 250, effectiveFrom: "2020-01-01", effectiveUntil: null, version: 1 },
    ];
    const overrides: CommissionRateSetting[] = [{ memberId: "seller", product: "VIP", role: "DSC", rateBp: 0 }];
    const context = {
      overrides,
      periods,
      designations: new Map([["seller", "OST" as const], ["ref", "SM" as const]]),
    };
    expect(readiness([payment(1_000_000)], contract, { ...sale, referrerMemberId: "ref" }, context)).toMatchObject({
      rates: [
        { memberId: "seller", role: "DSC", rateBp: 0 },
        { memberId: "ref", role: "DRI", rateBp: 250 },
      ],
    });
  });

  it("pauses issuance when the schedule period ended before today and no override applies", () => {
    const today = manilaToday();
    const periods: CommissionRatePeriod[] = [
      { id: "dsc", product: "VIP", designation: "OST", role: "DSC", rateBp: 800, effectiveFrom: "2020-01-01", effectiveUntil: addDaysToDate(today, -1), version: 1 },
    ];
    const context = { overrides: [], periods, designations: new Map([["seller", "OST" as const]]) };
    expect(readiness([payment(1_000_000)], contract, sale, context)).toMatchObject({
      blocker: expect.stringContaining(`No VIP DSC rate applies to OST on ${today}`),
    });
  });
});
