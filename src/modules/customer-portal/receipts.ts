import { addDaysToDate, parseManilaDateOnly } from "@/shared/lib/dates";

export const RECEIPT_DECLINE_REASONS = ["not_found", "duplicate", "not_eligible"] as const;
export type ReceiptDeclineReason = (typeof RECEIPT_DECLINE_REASONS)[number];

/** At most this many receipts of one member may wait for staff at a time. */
export const RECEIPT_MAX_WAITING = 10;
export const RECEIPT_MAX_CENTAVOS = 1_000_000_000;
/** How long the member still sees a receipt that staff could not accept. */
export const RECEIPT_DECLINED_DAYS = 90;

/** The number as printed, in capitals and with single spaces; null when it cannot be a receipt number. */
export function cleanReceiptNumber(typed: string): string | null {
  const value = typed.trim().replace(/\s+/g, " ").toUpperCase();
  return value.length <= 40 && /^[A-Z0-9][A-Z0-9 ./#-]*$/.test(value) && /\d/.test(value) ? value : null;
}

/** "OR 20177", "or-20177" and "20177" are one receipt. */
export function receiptKey(number: string): string {
  return number.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(?:OR|NO|SI)+(?=\d)/, "");
}

/** The first and last date a receipt may carry. Bills before the card, or before a transfer to this holder, are not this member's. */
export function receiptDates(membership: { activationDate: string | null; transferDate?: string | null }, today: string): { from: string | null; to: string } {
  return { from: membership.transferDate ? addDaysToDate(membership.transferDate, 1) : membership.activationDate, to: today };
}

export type ReceiptProblem = "date" | "amount" | "number";

export function receiptProblem(input: { date: string; grossCentavos: number; receiptNumber: string }, dates: { from: string | null; to: string }): ReceiptProblem | null {
  if (!parseManilaDateOnly(input.date) || input.date > dates.to || (dates.from && input.date < dates.from)) return "date";
  if (!Number.isSafeInteger(input.grossCentavos) || input.grossCentavos <= 0 || input.grossCentavos > RECEIPT_MAX_CENTAVOS) return "amount";
  return cleanReceiptNumber(input.receiptNumber) ? null : "number";
}
