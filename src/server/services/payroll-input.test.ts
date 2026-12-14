import { describe, expect, it } from "vitest";
import { PayrollCommandBody, PayrollMonth } from "./payroll-input";

describe("leader payroll request validation", () => {
  it("rejects a month outside the calendar", () => {
    expect(PayrollMonth.safeParse("2026-13").success).toBe(false);
    expect(PayrollMonth.safeParse("2026-12").success).toBe(true);
  });

  it("does not accept payroll totals from the browser", () => {
    expect(PayrollCommandBody.safeParse({ action: "prepare", month: "2026-12", gross: 1 }).success).toBe(false);
  });

  it("rejects payments without proof or a positive whole-centavo amount", () => {
    const request = { action: "record-payment", month: "2026-12", memberId: "a".repeat(32), amountCentavos: 150_000, paidOn: "2026-12-15", method: "cash", reference: "voucher 1", proof: "voucher 1" };
    expect(PayrollCommandBody.safeParse(request).success).toBe(true);
    expect(PayrollCommandBody.safeParse({ ...request, proof: " " }).success).toBe(false);
    expect(PayrollCommandBody.safeParse({ ...request, amountCentavos: 1.5 }).success).toBe(false);
    expect(PayrollCommandBody.safeParse({ ...request, paidOn: "2026-02-30" }).success).toBe(false);
  });
});
