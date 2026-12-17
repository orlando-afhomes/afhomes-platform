import { describe, expect, it } from "vitest";
import { cashReceiptPrefixForPurpose, nextCashReceiptNo, nextPaymentReference } from "./payment-reference";

describe("nextPaymentReference", () => {
  it("builds PAY-YYYYMMDD-NNNN and skips references already used", () => {
    expect(nextPaymentReference([], "2026-11-20")).toBe("PAY-20261120-0001");
    expect(
      nextPaymentReference([{ referenceNo: "PAY-20261120-0001" }, { referenceNo: "PAY-20261120-0002" }], "2026-11-20"),
    ).toBe("PAY-20261120-0003");
  });

  it("scopes the sequence to the payment date and ignores foreign references", () => {
    const existing = [{ referenceNo: "GC123456789012" }, { referenceNo: "PAY-20261119-0001" }];
    expect(nextPaymentReference(existing, "2026-11-20")).toBe("PAY-20261120-0001");
  });

  it("skips a candidate reserved by an imported or historical receipt", () => {
    expect(nextPaymentReference([], "2026-11-20", (reference) => reference === "PAY-20261120-0001")).toBe("PAY-20261120-0002");
  });
});

describe("cash receipt numbers", () => {
  it("maps each chosen purpose to its three-letter prefix", () => {
    expect(cashReceiptPrefixForPurpose("reservation")).toBe("RES");
    expect(cashReceiptPrefixForPurpose("down_payment")).toBe("DWN");
    expect(cashReceiptPrefixForPurpose("installment")).toBe("INS");
    expect(cashReceiptPrefixForPurpose("full")).toBe("FUL");
    expect(cashReceiptPrefixForPurpose("credit_transfer")).toBeNull();
  });

  it.each([
    ["RES", "RES-20261120-0001"],
    ["DWN", "DWN-20261120-0001"],
    ["INS", "INS-20261120-0001"],
    ["FUL", "FUL-20261120-0001"],
    ["SPB", "SPB-20261120-0001"],
  ] as const)("builds %s-YYYYMMDD-NNNN from the numbers already recorded", (prefix, expected) => {
    expect(nextCashReceiptNo(prefix, [], "2026-11-20")).toBe(expected);
  });

  it("counts each prefix and date separately and leaves legacy OR numbers unchanged", () => {
    const existing = [
      { documentNo: "INS-20261120-0001" },
      { documentNo: "OR-20261120-0001" },
      { documentNo: "RES-20261120-0001" },
      { documentNo: null },
      { documentNo: "INS-20261119-0001" },
    ];
    expect(nextCashReceiptNo("INS", existing, "2026-11-20")).toBe("INS-20261120-0002");
    expect(nextCashReceiptNo("DWN", existing, "2026-11-20")).toBe("DWN-20261120-0001");
    expect(existing[1].documentNo).toBe("OR-20261120-0001");
  });

  it("skips a reserved candidate for the chosen prefix", () => {
    expect(nextCashReceiptNo("FUL", [], "2026-11-20", (candidate) => candidate === "FUL-20261120-0001")).toBe("FUL-20261120-0002");
    expect(nextCashReceiptNo("SPB", [{ documentNo: "SPB-20261120-0001" }], "2026-11-20")).toBe("SPB-20261120-0002");
  });
});
