// @vitest-environment node
import { describe, expect, it } from "vitest";
import { paperNumberClaim, paperNumberConflict } from "./paper-numbers";

describe("paper number claims", () => {
  it("claims a legacy generated Cash OR number in its own family", () => {
    expect(paperNumberClaim(" OR-20261214-0007 ", "2026-12-14").data).toEqual({
      numberType: "OR", number: "OR-20261214-0007", month: "2026-12-14", sequence: 7,
    });
  });

  it.each(["RES", "DWN", "INS", "FUL", "SPB"])("claims a generated %s cash receipt number in its own family", (prefix) => {
    expect(paperNumberClaim(` ${prefix}-20261214-0007 `, "2026-12-14").data).toEqual({
      numberType: prefix, number: `${prefix}-20261214-0007`, month: "2026-12-14", sequence: 7,
    });
  });

  it("claims a typed receipt number under PAYMENT and moves the surrogate sequence on retry", () => {
    const first = paperNumberClaim("bank-ref 001", "2026-12-14").data;
    const retry = paperNumberClaim("bank-ref 001", "2026-12-14", 1).data;
    expect(first).toMatchObject({ numberType: "PAYMENT", number: "BANK-REF 001", month: "2026-12-14" });
    expect(first.sequence).toBeGreaterThanOrEqual(10_000);
    expect(retry.sequence).toBe(first.sequence + 1);
  });

  it("keeps two distinct typed numbers apart without a retry", () => {
    expect(paperNumberClaim("A-1", "2026-12-14").data.sequence).not.toBe(paperNumberClaim("A-2", "2026-12-14").data.sequence);
  });

  it("recognises only the shared number index as a duplicate", () => {
    expect(paperNumberConflict(new Error("violates SQL unique constraint: issued_number_reservation_number_uidx"))).toBe(true);
    expect(paperNumberConflict(new Error("violates SQL unique constraint: issued_number_reservation_numberType_month_sequence_uidx"))).toBe(false);
    expect(paperNumberConflict(new Error("violates SQL unique constraint: payment_documentNo_uidx"))).toBe(false);
  });
});
