import { describe, expect, it } from "vitest";
import { batchTotals, duplicateNumbers, historyRowErrors, type HistoryRow } from "./approval";

const sale: HistoryRow = { kind: "sale", officialNumber: "26070300001G1C01S", customerName: "Ana Cruz", date: "2025-03-01", priceCentavos: 480_000_000, totalPaidCentavos: 240_000_000, productCode: "G1", paymentScheme: "C" };
const accreditation: HistoryRow = { kind: "accreditation", officialNumber: "AAI25030001", customerName: "Ben Reyes", date: "2025-03-01", priceCentavos: 0, totalPaidCentavos: 0 };
const igp: HistoryRow = { kind: "igp_sale", officialNumber: "IGP-2025-0001", customerName: "Cora Lim", date: "2025-04-10", priceCentavos: 480_000_000, totalPaidCentavos: 0 };

describe("history row validation", () => {
  it("accepts a valid sale, accreditation and IGP row", () => {
    expect(historyRowErrors(sale)).toEqual([]);
    expect(historyRowErrors(accreditation)).toEqual([]);
    expect(historyRowErrors(igp)).toEqual([]);
  });

  it("requires a customer name", () => {
    expect(historyRowErrors({ ...sale, customerName: "  " })).toContain("Enter the customer name.");
  });

  it("rejects a VIP Number that is not 17 characters", () => {
    expect(historyRowErrors({ ...sale, officialNumber: "2607030001G1C01S" }).length).toBeGreaterThan(0);
  });

  it("rejects an accreditation that carries a price or payment", () => {
    expect(historyRowErrors({ ...accreditation, priceCentavos: 100 })).toContain("An accreditation carries no price or payment.");
  });

  it("rejects an accreditation dated before 2025", () => {
    expect(historyRowErrors({ ...accreditation, date: "2024-06-01" }).length).toBeGreaterThan(0);
  });

  it("requires a product and payment scheme on every VIP sale", () => {
    expect(historyRowErrors(sale)).toEqual([]);
    expect(historyRowErrors({ ...sale, productCode: undefined })).toContain("Choose the product for this VIP sale.");
    expect(historyRowErrors({ ...sale, paymentScheme: " " })).toContain("Choose the payment scheme for this VIP sale.");
  });

  it("rejects a sale dated before 2025 through the shared sale rule", () => {
    expect(historyRowErrors({ ...sale, date: "2024-12-31" })).toContain("History starts on 1 January 2025.");
  });
});

describe("duplicate official numbers", () => {
  it("reports a number repeated inside the batch", () => {
    expect(duplicateNumbers([sale, { ...sale, customerName: "Other" }], new Set())).toEqual(["26070300001G1C01S"]);
  });

  it("reports a number that already exists on record, ignoring case", () => {
    expect(duplicateNumbers([{ ...accreditation, officialNumber: "aai25030001" }], new Set(["AAI25030001"]))).toEqual(["AAI25030001"]);
  });

  it("reports nothing when every number is new", () => {
    expect(duplicateNumbers([sale, accreditation, igp], new Set(["OTHER"]))).toEqual([]);
  });
});

describe("batch totals", () => {
  it("adds price and total paid exactly", () => {
    expect(batchTotals([sale, igp])).toEqual({ rows: 2, priceCentavos: 960_000_000, totalPaidCentavos: 240_000_000 });
  });

  it("counts an empty batch as zero", () => {
    expect(batchTotals([])).toEqual({ rows: 0, priceCentavos: 0, totalPaidCentavos: 0 });
  });
});
