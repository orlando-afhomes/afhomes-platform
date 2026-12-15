// @vitest-environment node
import { describe, expect, it } from "vitest";
import { vipIssuance } from "./commissions";
import type { Payment } from "@/modules/finance/types";

const contract: Parameters<typeof vipIssuance>[0] = {
  status: "submitted", productCode: "B1", classification: "S", paymentCode: "T04", requiredInitialCentavos: 2_550_000,
  schedule: [{ seq: 1, purpose: "reservation" as const, amountCentavos: 1_000_000, dueDate: null, label: "Reservation" }],
};
const sale = { status: "pending", approval: { approvedBy: "admin", approvedAt: "2026-12-15" }, sellerMemberId: "seller", referrerMemberId: null, valueCentavos: 7_200_000 } as const;
const rates = [{ memberId: "seller", product: "VIP" as const, role: "DSC" as const, rateBp: 0, standardRateBp: 500 }];
const payment = (amountCentavos: number, over: Partial<Payment> = {}) => ({ status: "verified", purpose: "installment", amountCentavos, adjustments: [], ...over }) as Payment;

const readiness = (payments: Payment[], terms = contract, approvedSale: Parameters<typeof vipIssuance>[1] = sale, settings = rates) => vipIssuance(terms, approvedSale, payments, settings, []);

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
    expect(readiness([payment(1_000_000)], contract, sale, [])).toMatchObject({ blocker: expect.stringContaining("DSC") });
  });
});
