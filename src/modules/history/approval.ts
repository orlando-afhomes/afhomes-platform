/**
 * Approval rules for a staff history batch (owner decision 2026-12-13: history only). Approval stores
 * each row as a finished historical record. It never creates commissions, payouts, memberships,
 * Stay Points, receipts or VIP Numbers. Pure rules only.
 */
import { historySaleErrors, sumCentavos } from "./batch";

export type HistoryRowKind = "sale" | "accreditation" | "igp_sale";

export type HistoryRow = {
  kind: HistoryRowKind;
  officialNumber: string;
  customerName: string;
  date: string;
  priceCentavos: number;
  totalPaidCentavos: number;
  /** Entrant-chosen product and payment scheme (owner decision 2026-12-13). Required for VIP sales only. */
  productCode?: string;
  paymentScheme?: string;
};

const OFFICIAL_NUMBER: Record<HistoryRowKind, RegExp> = {
  // VIP Number YYMMDDNNNNNVTPMMS (doc 06): 17 characters.
  sale: /^\d{11}[A-Z0-9]{6}$/,
  // AA number: AAI/AAO + YYMM + 4-digit sequence (doc 03).
  accreditation: /^AA[IO]\d{8}$/,
  // IGP Series Number (doc 14).
  igp_sale: /^[A-Z0-9-]{4,40}$/,
};

/** Every problem in one row, so the screen can show them all at once. */
export function historyRowErrors(row: HistoryRow): string[] {
  const errors: string[] = [];
  if (!row.customerName.trim()) errors.push("Enter the customer name.");
  if (!OFFICIAL_NUMBER[row.kind].test(row.officialNumber.trim().toUpperCase())) {
    errors.push(`The official number "${row.officialNumber}" is not in the correct format for ${row.kind === "sale" ? "a VIP Number" : row.kind === "accreditation" ? "an AA number" : "an IGP Series Number"}.`);
  }
  if (row.kind === "accreditation") {
    // An accreditation has no price or payment; the price fields must stay zero.
    if (row.priceCentavos !== 0 || row.totalPaidCentavos !== 0) errors.push("An accreditation carries no price or payment.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date) || row.date < "2025-01-01") errors.push("The accreditation date must be a valid date on or after 1 January 2025.");
    return errors;
  }
  errors.push(...historySaleErrors(row));
  if (row.kind === "sale") {
    if (!row.productCode?.trim()) errors.push("Choose the product for this VIP sale.");
    if (!row.paymentScheme?.trim()) errors.push("Choose the payment scheme for this VIP sale.");
  }
  return errors;
}

/** Duplicate official numbers inside one batch, and numbers that already exist on record. */
export function duplicateNumbers(rows: readonly HistoryRow[], existing: ReadonlySet<string>): string[] {
  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const row of rows) {
    const key = row.officialNumber.trim().toUpperCase();
    if (seen.has(key) || existing.has(key)) duplicates.push(key);
    seen.add(key);
  }
  return [...new Set(duplicates)];
}

/** Batch totals for the approval screen: rows, total price and total paid, in whole centavos. */
export function batchTotals(rows: readonly HistoryRow[]): { rows: number; priceCentavos: number; totalPaidCentavos: number } {
  return {
    rows: rows.length,
    priceCentavos: sumCentavos(rows.map((row) => row.priceCentavos)),
    totalPaidCentavos: sumCentavos(rows.map((row) => row.totalPaidCentavos)),
  };
}
