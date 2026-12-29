import { describe, expect, it } from "vitest";
import { exampleFor, receiptNumberExample } from "./example-text";

describe("receipt number example", () => {
  it.each([
    ["Cash", "Assigned Automatically"],
    ["Bank Transfer", "Bank reference, e.g. FT26121301234"],
    ["GCash", "GCash reference, e.g. 1023456789123"],
    ["Maya", "Maya reference, e.g. 8F2A1B3C4D5E"],
    ["Card", "Card slip approval no., e.g. 123456"],
    ["Cheque", "Cheque number, e.g. 0001234567"],
  ])("follows the %s payment method", (method, example) => {
    expect(receiptNumberExample(method)).toBe(example);
  });

  it("falls back to an official receipt number", () => {
    expect(receiptNumberExample("Other")).toBe("OR-2026-001234");
  });
});

describe("example placeholders", () => {
  it.each([
    ["Email", "juan.delacruz@example.com"],
    ["First name (Extra cardholder)", "Juan"],
    ["Mobile number", "0917 123 4567"],
    ["Facebook", "Juan Dela Cruz"],
    ["Total Bill Amount", "25,000.00"],
    ["Points to use", "500"],
    ["VIP discount (%)", "5"],
    ["Down payment (% of price)", "40"],
    ["Term in months", "12"],
    ["Number of installments", "4"],
    ["Invoice / Receipt number", "OR-2026-001234"],
    ["Dated referral reference", "RF-2026-0001 · dated 2026-12-01"],
  ])("gives %s an example", (label, example) => {
    expect(exampleFor(label)).toBe(example);
  });

  it("leaves Reason and Note boxes to their screen", () => {
    expect(exampleFor("Reason for withholding")).toBeUndefined();
    expect(exampleFor("Note")).toBeUndefined();
  });

  it("gives nothing for an empty or unknown label", () => {
    expect(exampleFor("")).toBeUndefined();
    expect(exampleFor(undefined)).toBeUndefined();
    expect(exampleFor("Zzz")).toBeUndefined();
  });
});
