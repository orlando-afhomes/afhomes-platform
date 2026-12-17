import "server-only";
import { listAll, uniqueViolation } from "@/server/db";

const NUMBER_INDEX = "issued_number_reservation_number_uidx";
const SEQUENCE_INDEX = "issued_number_reservation_numberType_month_sequence_uidx";
const SURROGATE_START = 10_000;
const SURROGATE_SPAN = 90_000;

export const PAPER_CLAIM_DEFINITION = "$claim: IssuedNumberReservation_Data!";
export const PAPER_CLAIM_FIELD = "claim: issuedNumberReservation_insert(data: $claim)";

export type PaperNumberClaim = { data: { numberType: string; number: string; month: string; sequence: number } };

/** FNV-1a, so two distinct typed numbers almost never share a surrogate sequence. */
function surrogateSequence(number: string): number {
  let hash = 0x811c9dc5;
  for (const char of number) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return SURROGATE_START + (hash % SURROGATE_SPAN);
}

/**
 * A claim on one paper number, written inside the same transaction as the receipt that carries it.
 * The reservation table's unique `number` is the guard shared by VIP payments and IGP receipts (doc 07 §9.2),
 * so two stores can never both record the same OR or bank reference number.
 */
export function paperNumberClaim(number: string, paidDate: string, attempt = 0): PaperNumberClaim {
  const value = number.trim().toUpperCase();
  const generated = /^(PAY|OR|RES|DWN|INS|FUL|SPB)-(\d{8})-(\d{4})$/.exec(value);
  if (generated && generated[2] === paidDate.replaceAll("-", "")) {
    return { data: { numberType: generated[1], number: value, month: paidDate, sequence: Number(generated[3]) } };
  }
  // A typed number has no sequence of its own; a retry moves to the next surrogate when another claim took it.
  const sequence = SURROGATE_START + ((surrogateSequence(value) - SURROGATE_START + attempt) % SURROGATE_SPAN);
  return { data: { numberType: "PAYMENT", number: value, month: paidDate, sequence } };
}

/** True when the database refused a claim because another receipt already holds this number. */
export function paperNumberConflict(error: unknown): boolean {
  return uniqueViolation(error) === NUMBER_INDEX;
}

/** True when only the surrogate sequence collided, so the same number can be claimed again. */
export function paperNumberSequenceConflict(error: unknown): boolean {
  return uniqueViolation(error) === SEQUENCE_INDEX;
}

/** Numbers already claimed by an in-flight or stored receipt, so a generated Cash OR skips them. */
export async function loadReservedPaperNumbers(prefix: string): Promise<string[]> {
  const rows = await listAll<{ number: string }>("issuedNumberReservations", "number", {
    where: "{ number: { startsWith: $prefix } }", variableDefinitions: "$prefix: String!", variables: { prefix: prefix.toUpperCase() },
  });
  return rows.map((row) => row.number);
}
