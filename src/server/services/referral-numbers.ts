import "server-only";
import { dbRead, uniqueViolation } from "@/server/db";
import { formatReferralNumber, referralDateError, referralNumberOf, referralReferenceText } from "@/modules/customers/referral-number";
import { invalid } from "@/server/services/common";
import { manilaToday } from "@/shared/lib/dates";

const NUMBER_INDEX = "issued_number_reservation_number_uidx";
const SEQUENCE_INDEX = "issued_number_reservation_numberType_month_sequence_uidx";

/** Added to a transaction so the RF number is reserved in the same commit as the record that carries it. */
export const REFERRAL_CLAIM = {
  definitions: "$referral: IssuedNumberReservation_Data!",
  fields: "referral: issuedNumberReservation_insert(data: $referral)",
};

export type ReferralIssue = { reference: string; number: string; claim: Record<string, unknown> };

/**
 * The next `RF-YYYY-NNNN` for the Manila year and its dated reference line. Issued numbers are never reused, even
 * when the record that took one later drops it, so the next number follows the highest ever reserved. The
 * reservation table's unique (type, year, sequence) is the final guard; a loser of a race retries.
 */
export async function issueReferral(year: string, date: string): Promise<ReferralIssue> {
  const { issuedNumberReservations } = await dbRead<{ issuedNumberReservations: Array<{ sequence: number }> }>(
    `query($year: String!) { issuedNumberReservations(where: { numberType: { eq: "RF" }, month: { eq: $year } }, orderBy: [{ sequence: DESC }], limit: 1) { sequence } }`,
    { year },
  );
  const sequence = (issuedNumberReservations[0]?.sequence ?? 0) + 1;
  if (sequence > 9999) throw new Error(`The referral number sequence for ${year} is exhausted.`);
  const number = formatReferralNumber(year, sequence);
  return { reference: referralReferenceText(number, date), number, claim: { numberType: "RF", number, month: year, sequence } };
}

/**
 * The reference a record should hold. Not the same person: an issued RF reference is dropped (the number stays
 * reserved, never reused). Same person: an issued number is kept and only its date may change; a legacy typed
 * reference is kept until a date is entered; otherwise a new number is issued. Throws a field error on a bad date.
 */
export async function settleReferralReference(input: { same: boolean; current?: string | null; date?: string | null; field: string }): Promise<{ reference: string | null; issue: ReferralIssue | null }> {
  const current = input.current?.trim() || null;
  const number = referralNumberOf(current);
  if (!input.same) return { reference: number ? null : current, issue: null };
  const today = manilaToday();
  const problem = referralDateError(input.date, today, current);
  if (problem) throw invalid(problem, { [input.field]: problem });
  const date = input.date?.trim();
  if (!date) return { reference: current, issue: null };
  if (number) return { reference: referralReferenceText(number, date), issue: null };
  const issue = await issueReferral(today.slice(0, 4), date);
  return { reference: issue.reference, issue };
}

/** True when another record took the same RF number first, so the caller should issue again. */
export function referralConflict(error: unknown): boolean {
  const index = uniqueViolation(error);
  return index === NUMBER_INDEX || index === SEQUENCE_INDEX;
}
