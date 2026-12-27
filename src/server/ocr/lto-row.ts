/**
 * Platform addition, outside the parity-tested Python rules: the LTO driver's licence prints its
 * values row under "Nationality Sex Date of Birth Weight Height" as one line, e.g. "PHL M 1993/05/11 60 1.65".
 * The generic reader only knows "PHL" on a line by itself, so on a licence it misses both values.
 * Adds them as review suggestions, never over a value the reader already found. On a card named a driver's
 * licence it also reads a row whose "PHL" landed on another line, offers a licence number with its zeros read
 * as the letter O, and drops a birth date that no licence holder can have.
 */
import { today } from "./text";
import type { Fields, Line } from "./types";
import { review } from "./validate";

// "PHL", allowing the usual misreads of its last letter (I, 1, |) and stray marks before it, then the sex and the
// birth date. "PHILIPPINES" or a word ending in PHL does not match.
const VALUES_ROW = /(?:^|[^A-Z0-9])PH[LI1|][.,:]?\s+([MF])[.,]?\s+\d{4}\s*[/-]\s*\d{1,2}\s*[/-]\s*\d{1,2}\b/i;

/** The same row without PHL: the sex, then the birth date. */
const SEX_ROW = /^[^A-Z0-9]*([MF])[.,]?\s+\d{4}\s*[/-]\s*\d{1,2}\s*[/-]\s*\d{1,2}\b/;
/** A licence number, A00-00-000000, with any zero read as the letter O. */
const NUMBER_WITH_O = /(?<![A-Z0-9])([A-Z])([0-9O]{2})\s*[-:]\s*([0-9O]{2})[\s:-]{1,4}([0-9O]{6})(?![A-Z0-9])/g;
/** A student permit, the first licence, needs an age of 16. */
const MIN_AGE = 16;

const single = (hits: readonly string[]) => (new Set(hits).size === 1 ? hits[0]! : null);

export function addLtoRow(fields: Fields, lines: readonly Pick<Line, "text">[]): void {
  const row = lines.map((line) => VALUES_ROW.exec(line.text)).find(Boolean);
  if (row) {
    if (!fields.nationality?.value) fields.nationality = review("FILIPINO", "generic_read");
    if (!fields.sex?.value) fields.sex = review(row[1]!.toUpperCase(), "generic_read");
  }
  if (!/driver/i.test(fields.id_type?.value ?? "")) return;
  if (!fields.sex?.value) {
    const sex = single(lines.flatMap((line) => SEX_ROW.exec(line.text)?.[1] ?? []));
    if (sex) fields.sex = review(sex, "generic_read");
  }
  const now = today();
  // Younger than any holder: this is the issue or expiry date.
  if ((fields.birth_date?.value ?? "") > `${Number(now.slice(0, 4)) - MIN_AGE}${now.slice(4)}`) fields.birth_date = review(null, "not_found");
  if (!fields.id_number?.value) {
    const number = single(lines.flatMap((line) => [...line.text.matchAll(NUMBER_WITH_O)].map((m) => m[1] + m.slice(2, 5).join("-").replace(/O/g, "0"))));
    if (number) fields.id_number = review(number, "number_misread");
  }
}
