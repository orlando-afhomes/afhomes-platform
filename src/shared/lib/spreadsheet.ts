"use client";

/** Writes text-only sheets to an .xlsx download. Every cell is a string, so nothing is evaluated as a formula. */
export async function downloadXlsx(fileName: string, sheets: Array<{ name: string; rows: string[][] }>): Promise<void> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  await writeXlsxFile(
    sheets.map((sheet) => ({ sheet: sheet.name, data: sheet.rows.map((row, index) => row.map((value) => ({ value, type: String, fontWeight: index === 0 ? ("bold" as const) : undefined }))) })),
  ).toFile(fileName);
}

// Signed values made only of digits and number punctuation (+63 917…, -₱1,500.00) are plain data, not formulas.
const SAFE_SIGNED_VALUE = /^[+-][\d\s().,%₱$-]*$/;

/**
 * A spreadsheet app evaluates a cell that starts with =, +, - or @ as a formula.
 * A leading apostrophe keeps such text (a name typed as "=HYPERLINK(...)") as plain text.
 */
export function neutralizeFormula(value: string): string {
  const startsLikeFormula = /^[=@\t\r]/.test(value) || (/^[+-]/.test(value) && !SAFE_SIGNED_VALUE.test(value));
  return startsLikeFormula ? `'${value}` : value;
}

function csvField(raw: string): string {
  const value = neutralizeFormula(raw);
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** CSV download with a UTF-8 BOM so spreadsheet apps keep accented names. */
export function downloadCsv(fileName: string, rows: string[][]): void {
  const text = `﻿${rows.map((row) => row.map(csvField).join(",")).join("\r\n")}\r\n`;
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
