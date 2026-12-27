import { describe, expect, it } from "vitest";
import { cleanReceiptNumber, RECEIPT_MAX_CENTAVOS, receiptDates, receiptKey, receiptProblem } from "./receipts";

describe("receipt number", () => {
  it("keeps the number as printed, in capitals and with single spaces", () => {
    expect(cleanReceiptNumber("  or  no. \t20177 ")).toBe("OR NO. 20177");
    expect(cleanReceiptNumber("si-2026/07#4")).toBe("SI-2026/07#4");
    expect(cleanReceiptNumber("7")).toBe("7");
    expect(cleanReceiptNumber("1".repeat(40))).toBe("1".repeat(40));
  });

  it("refuses text that cannot be a receipt number", () => {
    for (const text of ["", "   ", "RECEIPT", "-123", "#123", "12_3", "12;3", "<b>1</b>", "\u0661\u0662", "1".repeat(41)]) expect(cleanReceiptNumber(text), text).toBeNull();
  });

  it("sees one receipt in every way of writing its number", () => {
    for (const text of ["20177", "OR 20177", "or-20177", "OR#20177", "O.R. 20177", "OR No. 20177", "SI 20177", "2 0 1 7 7"]) expect(receiptKey(text), text).toBe("20177");
  });

  it("keeps different numbers apart", () => {
    // Zeros in front and letters that belong to the number are part of it.
    for (const text of ["020177", "20178", "A20177", "20177A", "ORD20177", "POS 20177"]) expect(receiptKey(text), text).not.toBe("20177");
    expect(receiptKey("SIN5")).toBe("SIN5");
  });
});

describe("receiptDates", () => {
  it("runs from the activation of the card to today", () => {
    expect(receiptDates({ activationDate: "2024-03-10" }, "2026-06-01")).toEqual({ from: "2024-03-10", to: "2026-06-01" });
    expect(receiptDates({ activationDate: "2024-03-10", transferDate: null }, "2026-06-01")).toEqual({ from: "2024-03-10", to: "2026-06-01" });
    expect(receiptDates({ activationDate: null }, "2026-06-01")).toEqual({ from: null, to: "2026-06-01" });
  });

  it("starts the day after a transfer, because that day still belongs to the former holder", () => {
    expect(receiptDates({ activationDate: "2024-03-10", transferDate: "2026-02-28" }, "2026-06-01")).toEqual({ from: "2026-03-01", to: "2026-06-01" });
  });
});

describe("receiptProblem", () => {
  const dates = { from: "2024-03-10", to: "2026-06-01" };
  const receipt = { date: "2026-05-05", grossCentavos: 120_000, receiptNumber: "OR 20177" };
  const problem = (change: Partial<typeof receipt>) => receiptProblem({ ...receipt, ...change }, dates);

  it("accepts a good receipt, also on the first and the last day", () => {
    expect(problem({})).toBeNull();
    expect(problem({ date: dates.from })).toBeNull();
    expect(problem({ date: dates.to })).toBeNull();
    expect(receiptProblem({ ...receipt, date: "2020-01-01" }, { from: null, to: dates.to })).toBeNull();
  });

  it("refuses a day outside the dates, or that does not exist", () => {
    for (const date of ["2024-03-09", "2026-06-02", "2026-02-30", "2026-13-01", "05/05/2026", ""]) expect(problem({ date }), date).toBe("date");
  });

  it("refuses an amount that is not whole centavos above zero, or that is too large", () => {
    for (const grossCentavos of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, RECEIPT_MAX_CENTAVOS + 1]) expect(problem({ grossCentavos }), String(grossCentavos)).toBe("amount");
    expect(problem({ grossCentavos: 1 })).toBeNull();
    expect(problem({ grossCentavos: RECEIPT_MAX_CENTAVOS })).toBeNull();
  });

  it("refuses a number that is not one", () => {
    expect(problem({ receiptNumber: "none" })).toBe("number");
  });
});
