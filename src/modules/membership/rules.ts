import type { Contract } from "@/modules/contracts/types";
import type { Payment } from "@/modules/finance/types";
import { isFullySettled } from "@/modules/finance/rules";
import { isValidTierCode } from "@/modules/vip/types";
import { addDaysToDate, addYearsToDate, parseManilaDateOnly } from "@/shared/lib/dates";
import { EMPTY } from "@/shared/lib/empty-value";
import { formatDate } from "@/shared/lib/format-date";

/** Last valid day: the day before the anniversary of the Card Claim Date that ends the contract years (doc 06, 2026-12-27). The card is usable on that day. */
export function computeValidityEnd(claimDate: string, validityYears: number): string | null {
  const anniversary = addYearsToDate(claimDate, validityYears);
  return anniversary ? addDaysToDate(anniversary, -1) : null;
}

export const extraYearsOf = (state: { extensions?: { years: number }[] } | null | undefined): number =>
  (state?.extensions ?? []).reduce((sum, item) => sum + item.years, 0);

/** An unclaimed card counts as claimed on the first anniversary of full settlement (doc 06 §4.3). */
export function deemedClaimDate(fullSettlementDate: string): string | null {
  return addYearsToDate(fullSettlementDate, 1);
}

/** An active card whose validity ends from today through `days` days from now, both included. */
export function endsWithin(membership: { status: string; validityEndDate: string | null }, today: string, days: number): boolean {
  const last = addDaysToDate(today, days);
  return membership.status === "active" && Boolean(membership.validityEndDate && last && membership.validityEndDate >= today && membership.validityEndDate <= last);
}

export const VALIDITY_NOT_STARTED = "Starts when the card is claimed";

/** What staff read as "Valid Until". A card that is not yet claimed has no end date. */
export function validUntilText(membership: { cardClaimDate?: string | null; validityEndDate: string | null; status: string }): string {
  if (membership.validityEndDate && membership.cardClaimDate) return formatDate(membership.validityEndDate);
  return membership.status === "active" || membership.status === "pending" ? VALIDITY_NOT_STARTED : EMPTY;
}

export function buildVipNumber(date: string, sequence: number, tierCode: string, paymentCode: string | null, classification: "S" | "N"): string {
  if (!parseManilaDateOnly(date) || !Number.isInteger(sequence) || sequence < 1 || sequence > 99_999) throw new Error("A VIP Number cannot be issued for this date and sequence.");
  if (!isValidTierCode(tierCode) || !paymentCode || !/^(C01|T(0[1-9]|[12][0-9]|3[0-6]))$/.test(paymentCode)) {
    throw new Error("The contract needs an approved card level and payment code before issuing a VIP Number.");
  }
  return `${date.slice(2).replaceAll("-", "")}${String(sequence).padStart(5, "0")}${tierCode}${paymentCode}${classification}`;
}

/** The YYMM part every VIP Number issued in the Manila calendar month of `date` starts with. */
export function vipMonthPrefix(date: string): string {
  return `${date.slice(2, 4)}${date.slice(5, 7)}`;
}

/** The issuance date encoded as YYMMDD in a valid VIP Number, if any. */
export function vipNumberIssueDate(vipNumber: string | null | undefined): string | null {
  if (!vipNumber || !/^\d{11}[A-Z0-9]{2}[CT]\d{2}[SN]$/.test(vipNumber)) return null;
  const date = `20${vipNumber.slice(0, 2)}-${vipNumber.slice(2, 4)}-${vipNumber.slice(4, 6)}`;
  return parseManilaDateOnly(date) ? date : null;
}

/**
 * Next NNNNN for a number issued on `date` (doc 06 section 6.1): one running sequence per Manila calendar
 * month, continuing across days and restarting at 00001 only when a new month starts.
 */
export function nextVipSequence(issuedNumbers: readonly string[], date: string): number {
  const month = vipMonthPrefix(date);
  return issuedNumbers.reduce((max, number) => (number.startsWith(month) ? Math.max(max, Number(number.slice(6, 11)) || 0) : max), 0) + 1;
}

export type ActivationCheck ={ eligible: boolean; reasons: string[] };

/** Activation needs a finalized contract, full verified settlement, and a valid RA (06 sections 4.1 and 7.1). */
export function checkActivationEligibility(contract: Contract, payments: readonly Payment[]): ActivationCheck {
  const reasons: string[] = [];
  if (contract.status !== "finalized") reasons.push("The contract is not finalized.");
  if (!isFullySettled(contract, payments)) reasons.push("Full payment has not been Finance-verified.");
  if (!contract.vipNumber) reasons.push("The VIP Number must be issued before activation.");
  if (!contract.paymentCode) reasons.push("The payment plan has no documented payment code (part of the VIP Number).");
  return { eligible: reasons.length === 0, reasons };
}
