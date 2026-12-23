/**
 * Platform addition for the Postal ID, outside the parity-tested Python rules. The card prints:
 * - "First Name, Middle Name, Surname, Suffix" on one line, right above the address and in line with its left edge;
 * - the birth date as "14 Aug 88" above the nationality, and a validity date in the same form below it;
 * - the PRN under the portrait, where the page reader usually takes it for part of the picture. It is 12
 *   characters, the first a letter on newer cards, then a lone letter. The newer typeface draws 6 like a "b",
 *   which is read as L, and G like a 6. The number has no check digit.
 * The name crosses the edge of a dark band in the background, which the page read takes for part of its first
 * letters. The name, the address and the number are therefore read again on their own, on evened-out paper. The
 * name and the number are filled only when separate reads agree, the address only when its strip and the page read
 * agree; otherwise they are offered. Every value is a review value.
 */
import { burntSpot, flatPaper } from "./flat-paper";
import { autocontrast, type Gray } from "./image";
import { isoDate, stripAccents, today, validDate } from "./text";
import type { Box, Fields, Line } from "./types";
import { review } from "./validate";

type TextLine = Pick<Line, "text"> & { box?: Box | null };
type Placed = { text: string; box: Box };

/** Reads the text lines of a small strip; `lang` picks the language data. */
export type StripReader = (image: Gray, lang: "eng" | "spa") => Promise<TextLine[]>;

const plain = (text: string) => stripAccents(text).toUpperCase();
const placed = (lines: readonly TextLine[]): Placed[] =>
  lines.flatMap((line) => (line.box ? [{ text: plain(line.text), box: line.box }] : []));

const BIRTH = /\bBIRTH\b|\bDATE\s+OF\b/;
const NATIONALITY = /^\W*NATION[A-Z]*\b|^\W*(?:PHL|FILIPINO)\W*$/;
const OFFICE = /\bISSUING\b|\bPOST\s+OFF/;
const VALID = /\bVALID\b|\bUNTIL\b/;

/** Letters this card's digits are misread as. Case matters: "l" is a 1, while "L" and "b" are the card's 6. */
const DIGIT: Record<string, string> = {
  O: "0", o: "0", D: "0", Q: "0", l: "1", I: "1", i: "1", "|": "1", "!": "1", Z: "2", z: "2",
  S: "5", s: "5", L: "6", b: "6", B: "8", q: "9",
};
const digits = (text: string) => [...text].map((c) => DIGIT[c] ?? c).join("");

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const PRINTED_DATE = /(?<![A-Za-z0-9])([0-9A-Za-z|!]{2})\s+([A-Za-z]{3})\s+([0-9A-Za-z|!]{2}|\d{4})(?![A-Za-z0-9])/;

/** "02 Jan 9l" as an ISO date; a two-digit year that would lie ahead is in the last century. */
function printedDate(text: string): string | null {
  const m = PRINTED_DATE.exec(text);
  const month = m ? MONTHS.indexOf(m[2]!.toUpperCase()) + 1 : 0;
  if (!m || !month) return null;
  const [day, year] = [digits(m[1]!), digits(m[3]!)];
  if (!/^\d+$/.test(day + year)) return null;
  const now = Number(today().slice(0, 4));
  const y = year.length === 4 ? Number(year) : Number(year) + (Number(year) > now % 100 ? 1900 : 2000);
  return validDate(y, month, Number(day)) ? isoDate(y, month, Number(day)) : null;
}

/** The date printed above the nationality and under the birth label. It replaces one taken from the validity date. */
export function addPostalBirth(fields: Fields, lines: readonly TextLine[]): void {
  const items = lines.flatMap((line) => (line.box ? [{ raw: line.text, text: plain(line.text), box: line.box }] : []));
  const above = items.find((item) => BIRTH.test(item.text))?.box;
  // "Filipino" beside the date, or a "NATIONAL" road in the address, is not the label under it.
  const under = (pattern: RegExp) => items.find((item) => pattern.test(item.text) && (!above || item.box.y0 >= above.y1))?.box;
  const below = under(NATIONALITY) ?? under(OFFICE) ?? under(VALID);
  // One label shows on which side of it the date is; without either, the date may be the validity date.
  if (!above && !below) return;
  const dates = items.flatMap((item) => {
    const iso = printedDate(item.raw);
    if (!iso || iso > today()) return [];
    if (below && item.box.y0 >= below.y0) return [];
    if (above && (item.box.y1 <= above.y0 || item.box.y0 > above.y1 + 3 * above.height)) return [];
    return [iso];
  });
  if (new Set(dates).size === 1 && fields.birth_date?.value !== dates[0]) fields.birth_date = review(dates[0]!, "generic_read");
}

const NOT_NAME = /\d|\b(?:BRGY|BGY|BARANGAY|SITIO|PUROK|STREET|ST|AVE|BLK|LOT|CITY|SUBD|SUBDIVISION|VILLAGE|PHASE|ROAD|HIGHWAY|ZONE|COMPOUND|MUNICIPALITY)\b/;
const PRINT = /\b(?:NAME|SURNAME|SUFFIX|ADDRESS|POSTAL|PHLPOST|IDENTITY|REPUBLIC|PHILIPPINES?|CORPORATION)\b/;
const letters = (text: string) => text.replace(/[^\p{L}]/gu, "");
/** Letters shaped alike in both cases, read as small beside a capital ("REYEs", "sT"), as the capitals the card prints. */
const capitals = (text: string) => text.replace(/(?<=\p{Lu})[cosuvwxz]|[cosuvwxz](?=\p{Lu})/gu, (c) => c.toUpperCase());
const middle = (box: Box) => (box.y0 + box.y1) / 2;

/**
 * The capital rows between the header and the birth date that start at the text's left edge: the name, then the
 * address. The labels between them are in small letters, and what the portrait gives starts further left.
 */
function textRows(lines: readonly TextLine[]): Placed[] {
  const all = placed(lines);
  const end = [BIRTH, NATIONALITY, OFFICE].map((pattern) => all.find((item) => pattern.test(item.text))?.box).find(Boolean);
  if (!end) return [];
  const header = Math.max(0, ...all.filter((item) => PRINT.test(item.text) && /POSTAL|PHILIPPINES|CORPORATION/.test(item.text)).map((item) => item.box.y1));
  const rows = lines.flatMap((line) => {
    const { box } = line;
    const text = capitals(line.text);
    if (!box || middle(box) <= header || box.y1 > end.y0 + 0.3 * end.height || box.x0 >= end.x0) return [];
    const printed = letters(text);
    if (printed.length < 5 || printed !== printed.toUpperCase() || PRINT.test(plain(text))) return [];
    return [{ text: text.trim(), box }];
  }).sort((x, y) => middle(x.box) - middle(y.box));
  // The edge most rows share; a row that starts further right has lost its first word to glare.
  const near = (x: Placed, y: Placed) => Math.abs(x.box.x0 - y.box.x0) <= 0.8 * Math.min(x.box.height, y.box.height);
  const sets = rows.map((row) => rows.filter((other) => near(row, other)));
  return sets.sort((x, y) => y.length - x.length)[0] ?? [];
}

/**
 * A mark or digit right against the row's first or last letter, or a lone digit or bar after the last word: a letter
 * or a suffix that was not read ("CRU2", "|SABEL", "SANTOS 1!"). A quotation mark or a dash there is only a speck.
 */
const LOST_LETTER = /^[^\p{L}]*[^\p{L}\s.'’‘"“”_—–-]\p{L}|\p{L}[^\p{L}\s.'’‘"“”,_—–-]+\s*$|\s[\d|!]+\s*$/u;

/** The words of a name row, or null when the row cannot be a whole name. */
function nameWords(text: string): string | null {
  if (LOST_LETTER.test(text)) return null;
  // A comma belongs only before a suffix; any other mark inside the row stands where a letter was not read.
  const row = text.replace(/^[^\p{L}]+|[^\p{L}.]+$/gu, "").replace(/(\p{L})[,;:)]+(?=\s)/gu, "$1");
  if (NOT_NAME.test(plain(row)) || /[^\p{L}\s.'’-]/u.test(row)) return null;
  // A period inside the row is a speck, except in "MA."; at its end it belongs only to a suffix.
  const words = row.replace(/(?<!(?<!\p{L})MA)(?<=\p{L}{2})\.(?=\s)/gu, "").split(/\s+/);
  if (!/^(?:JR|SR)\.$/.test(words.at(-1)!)) words.push(words.pop()!.replace(/\.$/, ""));
  return words.length >= 2 && words.every((word) => letters(word).length >= 2) ? words.join(" ") : null;
}

/** The word lists of generic.ts, which is kept as ported and does not export them. */
const NAME_PARTICLES = new Set(["DE", "DEL", "DELA", "DELOS", "DELAS", "LA", "LOS", "LAS", "SAN", "SANTA", "STA", "STO", "SANTO", "VAN", "VON", "DI", "DA", "DOS", "MC", "MAC"]);
const SUFFIXES = new Set(["JR", "SR", "II", "III", "IV"]);

/** "GIVEN MIDDLE SURNAME SUFFIX" as fields; the middle name is split off the given names later (fixPostal). */
function setName(fields: Fields, name: string): void {
  const words = name.split(" ");
  const isSuffix = (word: string) => SUFFIXES.has(plain(word).replace(/\.$/, ""));
  const suffix = words.length > 2 && isSuffix(words.at(-1)!) ? words.splice(-1) : [];
  let start = words.length - 1;
  while (start > 1 && NAME_PARTICLES.has(plain(words[start - 1]!))) start--;
  delete fields.middle_name;
  fields.surname = review(words.slice(start).join(" "), "generic_read");
  fields.given_names = review([...words.slice(0, start), ...suffix].join(" "), "ambiguous_split");
}

/** Whether the fields hold this name in the card's order: given names first, the surname last. */
function holds(fields: Fields, name: string): boolean {
  const [surname, given] = [fields.surname?.value, fields.given_names?.value].map((value) => plain(value ?? ""));
  const row = plain(name).replace(/\s+(?:JR|SR|II|III|IV)\.?$/, "");
  return !!surname && !!given && row.endsWith(` ${surname}`) && `${row} `.startsWith(`${given.split(" ")[0]!} `)
    && given.split(" ").every((word) => ` ${plain(name)} `.replace(/\./g, "").includes(` ${word.replace(/\.$/, "")} `));
}

/** The name and the address by their place on the card, where the reader found neither or took something else for them. */
export function addPostalRows(fields: Fields, lines: readonly TextLine[]): void {
  // The reader takes the name's label for the start of the address when the name itself was not read.
  const address = fields.address?.value ?? "";
  const label = lines.find(({ text }) => PRINT.test(plain(text)) && address.startsWith(`${text.trim()} `));
  if (label) fields.address = review(address.slice(label.text.trim().length).trim(), "generic_read");
  const rows = textRows(lines);
  if (rows.length < 3) return;
  const at = rows.map((row) => middle(row.box));
  // The address label sits between the name and the address, so that gap is the wide one.
  const own = rows[0]!.box;
  const wide = at[1]! - at[0]! >= 1.2 * (at[2]! - at[1]!);
  // Glare over one word leaves the name in two lines; half a name is not one.
  const split = placed(lines).some(({ text, box }) => box.x0 > own.x1 && Math.abs(middle(box) - at[0]!) < 0.5 * own.height && letters(text).length >= 2);
  const name = wide && !split ? nameWords(rows[0]!.text) : null;
  if (!name) return;
  if (!holds(fields, name)) setName(fields, name);
  // A row between these was not read when the step to the next is too long: the address would miss its street or barangay.
  const tall = Math.min(...rows.map((row) => row.box.height));
  if (rows.length > 5 || at.some((y, i) => i > 0 && y - at[i - 1]! > (i === 1 ? 4.4 : 2.7) * tall)) return;
  const parts = rows.slice(1).flatMap((row) => addressRow(row.text) ?? []);
  const known = plain(fields.address?.value ?? "");
  if (!parts.every((part) => known.includes(plain(part)))) fields.address = review(parts.join(" "), "generic_read");
}

/** The lone letter after the number; a mark beside it can be read as a second letter ("BP", "PC"). */
const lastLetter = (text: string) => (text.length === 2 ? (text.includes("P") ? "P" : "") : text);

/** The PRN in one read of the strip, or null when no 12 characters in a row can be it. */
export function printedNumber(texts: readonly string[]): string | null {
  const hits = texts.flatMap((text) => {
    const m = /(?<![A-Za-z0-9])([A-Za-z0-9])([A-Za-z0-9|!]{11})(?:(P)|\s+([A-Z]{1,2}))?(?![A-Za-z0-9])/.exec(text);
    if (!m) return [];
    const tail = digits(m[2]!);
    if (!/^\d{11}$/.test(tail) || (m[2]!.match(/\d/g) ?? []).length < 6) return [];
    const lead = /[Oo]/.test(m[1]!) ? "0" : /[lI]/.test(m[1]!) ? "1" : m[1]!.toUpperCase();
    return [{ number: lead + tail, letter: lastLetter(m[3] ?? m[4] ?? "") }];
  });
  return hits.length === 1 ? hits[0]!.number + hits[0]!.letter : null;
}

/** One read of the number, and which cut of the photo it came from ("page" is the page read). */
export type NumberRead = { number: string; cut: string };

const counted = (values: readonly string[]) => {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((x, y) => y[1] - x[1]);
};

/**
 * First characters that may be a misread letter (G as 6 or C, O and D as 0, Z as 2, S as 5, B as 8, I and T as 1).
 * Older numbers do start with a 1, always followed by two zeros.
 */
const DOUBTFUL_LEAD = /^(?:[C60258]|1(?!00))/;
/**
 * Misreads every read of a card shares, so agreement does not rule them out. Older cards, whose numbers start with
 * a digit, print a zero with a stroke through it, which is read as an 8 or a 6. A blurred P is read as an F.
 */
const SHARED_MISREAD = /^\d+[68]|F$/;

/**
 * The number most reads agree on, or null for a tie. `sure`: every read has the same digits, reads of two different
 * cuts among them, since two sizes of one cut can share a misread; its last letter was read twice and never as
 * another; its first character was read alike, or as a G by most and as the C or 6 it is misread as by the rest;
 * and nothing in it is a misread that all reads of the card would share.
 */
export function agree(reads: readonly NumberRead[]): { number: string; sure: boolean } | null {
  const ranked = counted(reads.map((read) => read.number.slice(1, 12)));
  if (!ranked.length || ranked[1]?.[1] === ranked[0]![1]) return null;
  const best = reads.filter((read) => read.number.slice(1, 12) === ranked[0]![0]);
  const leads = counted(best.map((read) => read.number[0]!));
  const last = counted(best.map((read) => read.number.slice(12)).filter(Boolean));
  const share = (leads.find(([lead]) => lead === "G")?.[1] ?? 0) / best.length;
  const isG = share > 0 && leads.every(([lead]) => /[GC6]/.test(lead));
  const lead = isG ? "G" : leads[0]![0];
  const sure = ranked.length === 1 && new Set(best.map((read) => read.cut)).size >= 2 && last.length === 1 && last[0]![1] >= 2
    && (isG ? share > 0.5 : leads.length === 1) && !DOUBTFUL_LEAD.test(lead + ranked[0]![0]);
  const number = lead + ranked[0]![0] + (last[0]?.[0] ?? "");
  return { number, sure: sure && !SHARED_MISREAD.test(number) };
}

/**
 * The column down the right side of the card: four labels one step apart (birth, nationality, issuing office,
 * validity), each with its value under it. The labels are tiny and blur first; the values read when they do not.
 * Each entry's place in steps from the birth label, measured on photos of the newer card.
 */
const LONE_DATE = /^\W*[0-9A-Z|!]{2}\s+[A-Z][a-z]{2}\s+[0-9A-Z|!l]{2}\W*$/;
function columnEntries(lines: readonly TextLine[]): { at: number; box: Box }[] {
  const items = lines.flatMap((line) => (line.box ? [{ raw: line.text, text: plain(line.text), box: line.box }] : []));
  const labels: [RegExp, number][] = [[BIRTH, 0], [/^\W*NATION/, 1], [OFFICE, 2], [VALID, 3]];
  const found = labels.flatMap(([pattern, at]) => items.filter(({ text }) => pattern.test(text)).map(({ box }) => ({ at, box })));
  const dates = items.filter(({ raw }) => LONE_DATE.test(raw) && printedDate(raw)).sort((x, y) => x.box.y0 - y.box.y0);
  const nations = items.filter(({ text }) => /^\W*PHL\W*$/.test(text));
  const nation = nations.length === 1 ? nations[0]! : null;
  if (nation) found.push({ at: 1.62, box: nation.box });
  const [first, last] = dates;
  if (dates.length === 2) found.push({ at: 0.56, box: first!.box }, { at: 3.7, box: last!.box });
  else if (dates.length === 1 && nation) found.push(first!.box.y1 <= nation.box.y0 ? { at: 0.56, box: first!.box } : { at: 3.7, box: first!.box });
  return found.sort((x, y) => x.at - y.at);
}

const inLine = (x: Box, y: Box) => Math.abs(x.x0 - y.x0) <= 1.5 * Math.min(x.height, y.height);

/** Whether the lines hold the newer card's column of values: a date, "PHL" and a later date, at their own distances. */
export function hasPostalColumn(lines: readonly TextLine[]): boolean {
  const entry = (at: number) => columnEntries(lines).find((one) => one.at === at)?.box;
  const [birth, nation, valid] = [entry(0.56), entry(1.62), entry(3.7)];
  if (!birth || !nation || !valid || !inLine(birth, nation) || !inLine(nation, valid)) return false;
  const ratio = (middle(valid) - middle(nation)) / (middle(nation) - middle(birth));
  return ratio > 1.6 && ratio < 2.4;
}

/** Two entries of the column give the card's scale and place: the birth label's height on the photo, its left edge, and the step. */
function labelColumn(image: Gray, lines: readonly TextLine[]): { x: number; birth: number; step: number } | null {
  const seen = columnEntries(lines);
  for (const first of seen) {
    const last = seen.findLast((other) => other.at > first.at + 0.9 && other.box.y0 > first.box.y1 && Math.abs(other.box.x0 - first.box.x0) <= 0.03 * image.width);
    if (!last) continue;
    const step = (middle(last.box) - middle(first.box)) / (last.at - first.at);
    if (step >= 0.02 * image.width) return { x: first.box.x0, birth: middle(first.box) - first.at * step, step };
  }
  return null;
}

/** Edges of a strip of the card, in label steps from the birth label. */
type Cut = { left: number; right: number; top: number; bottom: number };
// The card ends 8.6 to 9 steps to the right of the labels; its edge would read as a bar after the last word.
const NAME_CUT: Cut = { left: -3.9, right: 8.3, top: -3.6, bottom: -2.15 };
const ADDRESS_CUT: Cut = { left: -3.9, right: 8.3, top: -2.2, bottom: -0.8 };
const NEAR_CUT: Cut = { left: -8.7, right: -3.75, top: 1.65, bottom: 2.85 };
const DEEP_CUT: Cut = { left: -8.7, right: -3.75, top: 1.25, bottom: 3.5 };

/** A strip on the photo; `radius` is about the print's stroke, for evening out the paper. */
type Strip = { x0: number; y0: number; x1: number; y1: number; radius: number };

function labelStrip(image: Gray, lines: readonly TextLine[], cut: Cut): Strip | null {
  const column = labelColumn(image, lines);
  if (!column) return null;
  const { x, birth, step } = column;
  return { x0: x + cut.left * step, x1: Math.min(image.width, x + cut.right * step), y0: birth + cut.top * step, y1: birth + cut.bottom * step, radius: 0.2 * step };
}

/** The strip around a row the page read found, for cards whose labels were not read or stand in two columns. */
const rowStrip = (box: Box, margin: number, x1: number): Strip =>
  ({ x0: box.x0 - 1.5 * box.height, x1, y0: box.y0 - margin * box.height, y1: box.y1 + margin * box.height, radius: 0.35 * box.height });

/** Reads one strip at a given width on evened-out paper, or null when the photo does not hold such a strip. */
function stripReader(image: Gray, strip: Strip | null, read: StripReader) {
  if (!strip) return null;
  const cut = image.crop(strip.x0, strip.y0, strip.x1, strip.y1);
  if (cut.height < 12 || cut.width <= 1.5 * cut.height) return null;
  const paper = flatPaper(cut, strip.radius);
  return async (width: number, lang: "eng" | "spa"): Promise<TextLine[]> =>
    read(autocontrast(await paper.resize(width, Math.round((paper.height * width) / paper.width), "lanczos3")), lang);
}

/** Whether glare wiped out part of the strip: a spot about as wide as a letter's stroke and nothing printed in it. */
const glareOn = (image: Gray, strip: Strip | null): boolean =>
  !!strip && burntSpot(image.crop(strip.x0, strip.y0, strip.x1, strip.y1), strip.radius / 3);

/** The number reads, in order: they stop as soon as they agree. */
const NUMBER_READS = [["near", 450], ["deep", 650], ["near", 900], ["deep", 450], ["near", 650], ["deep", 900]] as const;

/**
 * Reads the PRN strip on its own and fills the number only when the reads agree; a number they do not settle is
 * offered. On a live frame (`probe`) the reads stop once they differ, since the next frame is a better chance.
 */
export async function readPostalNumber(fields: Fields, image: Gray, lines: readonly TextLine[], read: StripReader, probe: boolean): Promise<void> {
  const current = fields.id_number?.value;
  const row = current ? lines.find(({ text, box }) => box && digits(text).replace(/[^A-Za-z0-9]/g, "").includes(current.slice(1, 12)))?.box : null;
  const strip = (cut: Cut, margin: number) => labelStrip(image, lines, cut) ?? (row ? rowStrip(row, margin, row.x1 + 1.5 * row.height) : null);
  const cuts = { near: stripReader(image, strip(NEAR_CUT, 0.4), read), deep: stripReader(image, strip(DEEP_CUT, 1), read) };
  const reads: NumberRead[] = current && /^[A-Z0-9]\d{11}[A-Z]?$/.test(current) ? [{ number: current, cut: "page" }] : [];
  let result = null;
  for (const [cut, width] of NUMBER_READS) {
    const look = cuts[cut];
    if (!look) continue;
    const number = printedNumber((await look(width, "eng")).map(({ text }) => text));
    if (number) reads.push({ number, cut });
    // Neither cut shows a number: a live frame does not wait for the other reads, which are slow on a strip without one.
    if (probe && !reads.length && cut === "deep") break;
    result = agree(reads);
    if (result?.sure || (probe && new Set(reads.map((one) => one.number.slice(1, 12))).size > 1)) break;
  }
  if (result?.sure) fields.id_number = review(result.number, "generic_read");
  else if (result ?? current) fields.id_number = review(result?.number ?? current!, "number_misread");
}

/** The name in one read of its strip: the only row of capitals that can be a whole name. One that starts after `latest` has lost its first letters. */
export function printedName(lines: readonly TextLine[], latest = Infinity): string | null {
  const names = lines.flatMap((line) => {
    const text = capitals(line.text);
    const printed = letters(text);
    const name = printed.length >= 5 && printed === printed.toUpperCase() && !PRINT.test(plain(text)) ? nameWords(text) : null;
    return name ? [{ name, line }] : [];
  });
  if (names.length !== 1) return null;
  const { name, line } = names[0]!;
  if (line.box && line.box.x0 > latest) return null;
  // Another piece in capitals on the name's own row: letters between the two were not read, so neither is the whole name.
  const split = lines.some((other) => other !== line && other.box && line.box && (other.text.match(/\p{Lu}/gu) ?? []).length >= 2
    && Math.abs(middle(other.box) - middle(line.box)) < 0.5 * line.box.height);
  return split ? null : name;
}

const bare = (name: string) => plain(name).replace(/[^A-Z ]/g, "");
const sameName = (a: string | null, b: string | null) => !!a && !!b && bare(a) === bare(b);
/** Whether the fields hold exactly the words of this name, in the card's order. */
function holdsAll(fields: Fields, name: string): boolean {
  const words = (text: string) => bare(text).split(" ").sort().join(" ");
  return holds(fields, name) && words(name) === words(["given_names", "middle_name", "surname"].flatMap((key) => fields[key]?.value ?? []).join(" "));
}

/**
 * Reads the name line on its own with both language data and fills it when they agree (the Spanish one can read an
 * Ñ), or when a third read or the page read backs one of them. A name nothing backs, or with glare on it, is offered.
 */
export async function readPostalName(fields: Fields, image: Gray, lines: readonly TextLine[], read: StripReader): Promise<void> {
  const row = lines.find(({ text, box }) => box && holds(fields, nameWords(text) ?? ""))?.box;
  const byLabels = labelStrip(image, lines, NAME_CUT);
  const strip = byLabels ?? (row ? rowStrip(row, 0.4, image.width) : null);
  const look = stripReader(image, strip, read);
  // The labels tell where the name starts: 5% into the strip.
  const name = async (width: number, lang: "eng" | "spa") => printedName((await look?.(width, lang)) ?? [], byLabels ? 0.09 * width : Infinity);
  const [eng, spa] = await Promise.all([name(700, "eng"), name(700, "spa")]);
  let settled = sameName(eng, spa) ? spa : null;
  if (!settled) {
    const third = await name(1000, "eng");
    settled = sameName(third, spa) ? spa : [spa, eng, third].find((one) => !!one && holdsAll(fields, one)) ?? null;
  }
  if (settled && !glareOn(image, strip)) {
    // The page's own spelling stays when only an accent differs: it is the read that has the Ñ then.
    if (!holdsAll(fields, settled) || /Ñ/i.test(settled)) setName(fields, settled);
    return;
  }
  const guess = settled ?? eng ?? spa;
  if (!fields.surname?.value && guess) setName(fields, guess);
  doubtName(fields);
}

/** A printed address row: capitals and digits only, without the marks at its ends. */
function addressRow(text: string): string | null {
  const row = capitals(text).replace(/(?<=\d)l|l(?=\d)/g, "1").replace(/^[^\p{L}\d]+|[^\p{L}\d.)]+$/gu, "").replace(/\s+/g, " ");
  return letters(row).length >= 4 && row === row.toUpperCase() && !PRINT.test(plain(row)) ? row : null;
}

/** The post office code at the end of the barangay's row ("LG40021"), some characters maybe misread. The form has no use for it. */
const POST_CODE = /\s(?:[A-Z][A-Z6]|16)[0-9ODQILSBZ]{4,7}$/;

/**
 * Reads the address rows on their own: the page read takes the label or the dark band's edge for part of them. A row
 * missed between two others would leave the street where the barangay was, so an address that may miss one, or with
 * glare on it, is only offered. One read of a strip can also misread a house number, and no list shows that: the
 * street is filled only when the page read has the same rows.
 */
export async function readPostalAddress(fields: Fields, image: Gray, lines: readonly TextLine[], read: StripReader): Promise<void> {
  const column = labelColumn(image, lines);
  if (!column) return;
  const { x, birth, step } = column;
  const steps = (y: number) => (y - birth) / step;
  const onPage = lines.filter(({ text, box }) => box && box.x0 < x && addressRow(text) && steps(middle(box)) > ADDRESS_CUT.top + 0.2 && steps(middle(box)) < -0.3);
  // The strip ends below the lowest row found, or below the second one: the small print under them reads as noise.
  const bottom = Math.max(ADDRESS_CUT.bottom, ...onPage.map(({ box }) => steps(box!.y1) + 0.1));
  const top = Math.min(ADDRESS_CUT.top, ...onPage.map(({ box }) => steps(box!.y0) - 0.1));
  const strip = labelStrip(image, lines, { ...ADDRESS_CUT, top, bottom });
  const pieces = ((await stripReader(image, strip, read)?.(600, "spa")) ?? []).map(({ text, box }) => ({ text, box, row: addressRow(text) }));
  const rows = pieces.flatMap(({ row }) => row ?? []);
  // Fewer rows than the page read found: one was missed here, and an address without it could name another barangay.
  if (rows.length < 2 || rows.length < onPage.length) return;
  const key = (row: string) => plain(row).replace(POST_CODE, "").replace(/[^A-Z0-9]/g, "");
  const same = rows.length === onPage.length && rows.every((row, i) => key(row) === key(addressRow(onPage[i]!.text)!));
  // A row neither read got: text between two rows that is not a row, or too long a step from one row to the next.
  const [first, last] = [pieces.findIndex(({ row }) => row), pieces.findLastIndex(({ row }) => row)];
  const unread = pieces.slice(first, last).some(({ text, row }) => !row && (text.match(/[\p{L}\d]/gu) ?? []).length >= 2);
  const boxes = pieces.flatMap(({ row, box }) => (row && box ? [box] : []));
  const tall = Math.min(...boxes.map((box) => box.height));
  const far = boxes.some((box, i) => i > 0 && middle(box) - middle(boxes[i - 1]!) > 2.7 * tall);
  const reason = unread || far || glareOn(image, strip) ? "conflict" : same ? "generic_read" : "street_misread";
  fields.address = review(rows.join(" "), reason);
}

function doubtName(fields: Fields): void {
  for (const key of ["surname", "given_names", "middle_name"]) if (fields[key]?.value) fields[key] = review(fields[key]!.value!, "name_misread");
}

/** Marks the name and number of a card whose strips could not be read, so they are offered and not filled. */
export function doubtPostal(fields: Fields): void {
  doubtName(fields);
  if (fields.id_number?.value) fields.id_number = review(fields.id_number.value, "number_misread");
}
