import { parseManilaDateOnly } from "@/shared/lib/dates";

/** Provisional columns until a real POS export is received (owner, 2026-12-27). */
export const POS_COLUMNS = ["receipt_no", "date", "vip_number", "outlet", "gross_amount", "excluded_amount", "points_amount", "holder"] as const;
const REQUIRED = ["receipt_no", "date", "vip_number", "outlet", "gross_amount"] as const;
export const POS_MAX_ROWS = 500;

export type PosRow = {
  line: number;
  receiptNo: string;
  date: string;
  vipNumber: string;
  outlet: string;
  grossCentavos: number;
  excludedCentavos: number;
  pointsCentavos: number;
  holder: "primary" | "supplementary";
  error: string | null;
};

/** Comma-separated text with optional double quotes; blank lines are dropped. */
export function readCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^﻿/, "");
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (source[index + 1] === '"') { cell += '"'; index += 1; }
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n" || char === "\r") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += char;
  }
  row.push(cell);
  rows.push(row);
  return rows.filter((items) => items.some((item) => item.trim()));
}

/** Pesos with up to two decimals to exact centavos; null when it is not an amount. */
export function pesosToCentavos(value: string): number | null {
  const match = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const centavos = Number(match[1].replaceAll(",", "")) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(centavos) ? centavos : null;
}

/** Reads a POS file and marks what is wrong inside the file itself. Throws when the file cannot be read at all. */
export function parsePosCsv(text: string, today: string): PosRow[] {
  const [header, ...body] = readCsv(text);
  const names = (header ?? []).map((name) => name.trim().toLowerCase());
  const missing = REQUIRED.filter((name) => !names.includes(name));
  if (missing.length) throw new Error(`The file is missing these columns: ${missing.join(", ")}.`);
  if (!body.length) throw new Error("The file has no rows.");
  if (body.length > POS_MAX_ROWS) throw new Error(`Upload ${POS_MAX_ROWS} rows or fewer at a time.`);
  const seen = new Set<string>();
  return body.map((values, index) => {
    const at = (name: (typeof POS_COLUMNS)[number]) => (names.includes(name) ? (values[names.indexOf(name)] ?? "").trim() : "");
    const gross = pesosToCentavos(at("gross_amount"));
    const excluded = pesosToCentavos(at("excluded_amount") || "0");
    const points = pesosToCentavos(at("points_amount") || "0");
    const holder = at("holder").toLowerCase() || "primary";
    const receiptNo = at("receipt_no");
    const date = at("date");
    let error: string | null = null;
    if (!receiptNo || receiptNo.length > 60) error = "No receipt number, or it is too long.";
    else if (seen.has(receiptNo.toLowerCase())) error = "This receipt number is twice in the file.";
    else if (!parseManilaDateOnly(date) || date > today) error = "Date must be YYYY-MM-DD, today or earlier.";
    else if (!at("vip_number")) error = "No VIP Number.";
    else if (!at("outlet")) error = "No outlet.";
    else if (gross === null || gross <= 0 || excluded === null || points === null) error = "An amount is not a valid number.";
    else if (excluded + points >= gross) error = "Nothing is left to count toward the minimum spend.";
    else if (holder !== "primary" && holder !== "supplementary") error = "Holder must be primary or supplementary.";
    seen.add(receiptNo.toLowerCase());
    return {
      line: index + 2, receiptNo, date, vipNumber: at("vip_number").toUpperCase(), outlet: at("outlet"),
      grossCentavos: gross ?? 0, excludedCentavos: excluded ?? 0, pointsCentavos: points ?? 0,
      holder: holder === "supplementary" ? "supplementary" : "primary", error,
    };
  });
}
