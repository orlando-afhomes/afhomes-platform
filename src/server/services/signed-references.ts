import "server-only";
import { dbRead, uniqueViolation } from "@/server/db";

const NUMBER_INDEX = "issued_number_reservation_number_uidx";
const SEQUENCE_INDEX = "issued_number_reservation_numberType_month_sequence_uidx";

/** Added to a transaction so the AM reference is reserved in the same commit as the contract that carries it. */
export const SIGNED_REFERENCE_CLAIM = {
  definitions: "$signedRef: IssuedNumberReservation_Data!",
  fields: "signedRef: issuedNumberReservation_insert(data: $signedRef)",
};

export type SignedReferenceIssue = { reference: string; claim: Record<string, unknown> };

/**
 * The next `AM-YYYY-NNNN` for the Manila year (owner decision, 2026-12-14): the system issues the signed
 * amendment reference, so the form has no manual field. Issued references are never reused; the reservation
 * table's unique (type, year, sequence) is the final guard and a loser of a race retries with the next number.
 */
export async function issueSignedReference(year: string): Promise<SignedReferenceIssue> {
  const { issuedNumberReservations } = await dbRead<{ issuedNumberReservations: Array<{ sequence: number }> }>(
    `query($year: String!) { issuedNumberReservations(where: { numberType: { eq: "AM" }, month: { eq: $year } }, orderBy: [{ sequence: DESC }], limit: 1) { sequence } }`,
    { year },
  );
  const sequence = (issuedNumberReservations[0]?.sequence ?? 0) + 1;
  if (sequence > 9999) throw new Error(`The signed reference sequence for ${year} is exhausted.`);
  const reference = `AM-${year}-${String(sequence).padStart(4, "0")}`;
  return { reference, claim: { numberType: "AM", number: reference, month: year, sequence } };
}

/** True when another contract took the same reference first, so the caller should issue again. */
export function signedReferenceConflict(error: unknown): boolean {
  const index = uniqueViolation(error);
  return index === NUMBER_INDEX || index === SEQUENCE_INDEX;
}
