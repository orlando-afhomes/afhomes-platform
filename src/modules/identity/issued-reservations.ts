import { parseIgpSeriesNumber } from "@/modules/igp/rules";

export type IssuedNumberReservation = {
  numberType: "AA" | "VIP" | "IGP";
  number: string;
  month: string;
  sequence: number;
};

export function buildIssuedNumberReservations(
  aaNumbers: readonly string[],
  vipNumbers: readonly string[],
  igpNumbers: readonly string[] = [],
): IssuedNumberReservation[] {
  const parsed = [
    ...aaNumbers.map(parseAaNumberReservation),
    ...vipNumbers.map(parseVipNumberReservation),
    ...igpNumbers.map(parseIgpNumberReservation),
  ];
  if (parsed.some((reservation) => reservation === null)) throw new Error("An issued number has an unsupported format.");

  const byNumber = new Map<string, IssuedNumberReservation>();
  const bySlot = new Map<string, string>();
  for (const reservation of parsed as IssuedNumberReservation[]) {
    const numberKey = `${reservation.numberType}:${reservation.number}`;
    if (byNumber.has(numberKey)) continue;
    const slotKey = `${reservation.numberType}:${reservation.month}:${reservation.sequence}`;
    const existingNumber = bySlot.get(slotKey);
    if (existingNumber && existingNumber !== reservation.number) throw new Error("Issued numbers share a reserved sequence slot.");
    byNumber.set(numberKey, reservation);
    bySlot.set(slotKey, reservation.number);
  }

  return [...byNumber.values()].sort((left, right) =>
    left.numberType.localeCompare(right.numberType) || left.month.localeCompare(right.month) || left.sequence - right.sequence,
  );
}

export function parseVipNumberReservation(value: string): IssuedNumberReservation | null {
  const number = value.trim().toUpperCase();
  const match = /^(\d{2}(?:0[1-9]|1[0-2]))\d{2}(\d{5})[A-Z][A-Z0-9]*$/.exec(number);
  if (!match) return null;
  const sequence = Number(match[2]);
  return sequence > 0 ? { numberType: "VIP", number, month: match[1], sequence } : null;
}

/** The Series Number carries its YYMMDD date and monthly sequence (doc 14 section 5.1); IGP sequences are per type. */
export function parseIgpNumberReservation(value: string): IssuedNumberReservation | null {
  const number = value.trim().toUpperCase();
  try {
    const parsed = parseIgpSeriesNumber(number);
    return { numberType: "IGP", number, month: `${parsed.datePart.slice(2, 4)}${parsed.datePart.slice(5, 7)}`, sequence: parsed.sequence };
  } catch {
    return null;
  }
}

export function parseAaNumberReservation(value: string): IssuedNumberReservation | null {
  const number = value.trim().toUpperCase();
  const match = /^AA[IO](\d{2}(?:0[1-9]|1[0-2]))(\d{4,})$/.exec(number);
  if (!match) return null;
  const sequence = Number(match[2]);
  return sequence > 0 ? { numberType: "AA", number, month: match[1], sequence } : null;
}
