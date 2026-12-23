/**
 * Platform addition, outside the parity-tested Python rules: per-card layout facts the generic reader misses.
 * Layouts come from issuer specimens and guides (researched and cross-checked 2026-12-17):
 * - ID numbers printed with spaces or a blurred separator instead of hyphens (PhilHealth 2-9-1 or 4-4-4,
 *   UMID and GSIS CRN 4-7-1, SSS 2-7-1, TIN 3-3-3 with an optional 3- or 5-digit branch code, Pag-IBIG MID 4-4-4).
 *   The form's TIN is the 9-digit number, so a printed branch code is left out.
 * - Numbers known only by their label: Postal ID "PRN" (10-16 characters: digits, maybe a last letter),
 *   PRC "REGISTRATION NO." (7 digits), and the COMELEC VIN.
 * - Sex printed without a label: PhilHealth "Mar. 07, 1985 - Female", UMID a lone M or F after "SEX".
 * - UMID, and the SSS and GSIS cards built on it, print each name part alone on the line under its label.
 * - The PRC card no longer prints a birth date, so any date read from it is another date on the card.
 * - The reader has no GSIS type, and misses other types by one misread letter: nameCard fills an empty type.
 * - What each layout prints where: see the comments on the card steps below (specimens checked 2026-12-22).
 * Every value is a review value. A value the reader found is kept, unless the card's layout shows it cannot be
 * that field: a name taken from a header, a profession, a place or a chip, a phone number taken for the ID number,
 * or a date that is not a birth date.
 */
import { birthDate, givenFirst, name as commaName } from "./generic";
import { addPostalBirth, addPostalRows, hasPostalColumn } from "./postal-card";
import { isoDate, stripAccents, today, validDate } from "./text";
import type { Box, Fields, Line } from "./types";
import { review, splitName } from "./validate";

type TextLine = Pick<Line, "text"> & { box?: Box | null };

/** Every dash OCR prints (U+2010 to U+2015, and the minus sign), read as a hyphen. */
const DASHES = /[\u2010-\u2015\u2212]/g;
const SEPARATOR = "[\\s\\-~.]";

/**
 * Digit groups printed with a separator between every two groups ("34 - 1234567 - 8"), or run together. A number
 * broken anywhere else ("02 89206401") is another number, and a longer one (a 16-digit card number) is not cut short.
 */
function grouped(...groups: number[]): RegExp {
  const digits = groups.map((n) => `(\\d{${n}})`);
  return new RegExp(`(?<!\\d${SEPARATOR}{0,3})(?:${digits.join(`${SEPARATOR}{1,3}`)}|${digits.join("")})(?!${SEPARATOR}{0,3}\\d)`, "g");
}

const SPACED: Record<string, readonly RegExp[]> = {
  "PhilHealth ID": [grouped(2, 9, 1), grouped(4, 4, 4)],
  UMID: [grouped(4, 7, 1)],
  "SSS ID": [grouped(2, 7, 1)],
  "GSIS ID": [grouped(4, 7, 1)],
  "TIN ID": [grouped(3, 3, 3, 3), grouped(3, 3, 3, 5), grouped(3, 3, 3)],
  "Pag-IBIG ID": [grouped(4, 4, 4)],
  "PhilSys ID": [grouped(4, 4, 4, 4)],
  "PhilSys National ID": [grouped(4, 4, 4, 4)],
};
/** Groups the form keeps: the TIN without its branch code. */
const KEEP: Record<string, number> = { "TIN ID": 3 };

/**
 * A group of a longer number next to the match, across up to 3 separators: 3-4 characters with a digit, maybe
 * with a letter misread for one (O for 0, I 1, S 5, B 8, Z 2). "1234 5678 9012 O456" is a 16-digit card number.
 */
const NEXT_RUN = /^[\s\-~.|]{0,3}([A-Z0-9]+)/;
const PREVIOUS_RUN = /([A-Z0-9]+)[\s\-~.|]{0,3}$/;
const MISREAD_GROUP = /^(?=.*\d)[0-9OISBZ]{3,4}$/;

function partOfLonger(text: string, start: number, end: number): boolean {
  return [NEXT_RUN.exec(text.slice(end)), PREVIOUS_RUN.exec(text.slice(0, start))].some((m) => !!m && MISREAD_GROUP.test(m[1]!));
}

/** Words that say the number after them is a phone number. */
const PHONE_WORD = /\b(?:TEL|TELEPHONE|CALL|HOTLINE|PHONE|MOBILE|CELL|CELLPHONE|FAX)\b/;
/** A Philippine mobile number, digits only. */
const MOBILE = /^(?:09|639)\d{9}$/;

/** The reader's shape for any hyphenated number; a phone number has it too. */
const HYPHENATED = /^[A-Z]?\d+(?:-\d+)+$/;
/** The hyphenated numbers each card prints as its own; the PRC, Postal and Voter's IDs print none made of digits only. */
const OWN_NUMBER: Record<string, RegExp> = {
  "PhilHealth ID": /^(?:\d{2}-\d{9}-\d|\d{4}-\d{4}-\d{4})$/,
  UMID: /^\d{4}-\d{7}-\d$/,
  "GSIS ID": /^\d{4}-\d{7}-\d$/,
  // An SS number, or the CRN of an SSS card built on the UMID.
  "SSS ID": /^(?:\d{2}|\d{4})-\d{7}-\d$/,
  "TIN ID": /^\d{3}-\d{3}-\d{3}(?:-\d{3,5})?$/,
  "Pag-IBIG ID": /^\d{4}-\d{4}-\d{4}$/,
  // The 16-digit card number, or the 12-digit PSN some printed samples show.
  "PhilSys ID": /^\d{4}-(?:\d{4}-\d{4}-\d{4}|\d{7}-\d)$/,
  "PhilSys National ID": /^\d{4}-(?:\d{4}-\d{4}-\d{4}|\d{7}-\d)$/,
  "PRC ID": /(?!)/,
  "Postal ID": /(?!)/,
  "Voter's ID": /(?!)/,
};

/** Drops 12 digits of a 16-digit card number that the reader took for the ID number. They would also name the wrong card. */
function dropCutNumber(fields: Fields, texts: readonly string[]): void {
  const number = fields.id_number?.value;
  if (!number || !MID_NUMBER.test(number)) return;
  const at = texts.map((t) => [t, t.indexOf(number)] as const).filter(([, i]) => i >= 0);
  if (at.length > 0 && at.every(([t, i]) => partOfLonger(t, i, i + number.length))) delete fields.id_number;
}

/** Drops a phone number, or another card's number, that the reader took for the ID number. */
function dropOtherNumber(fields: Fields, kind: string): void {
  const number = fields.id_number?.value;
  const own = OWN_NUMBER[kind];
  if (number && own && HYPHENATED.test(number) && !own.test(number)) delete fields.id_number;
}

/** The PRN label, also when OCR ran the number into it ("PRN100141234567P"). */
const PRN_LABEL = /\bPRN(?![A-Z])[\s:.#-]*/;
/** The PRN: digit groups, then at most one lone letter that does not start a word ("1001 4123 4567 P BASIC"). */
const PRN_VALUE = /^(\d{12}(?!\d)|\d+(?:[\s-]?\d+)*)(?:[\s-]?([A-Z])(?![A-Z0-9]))?/;
/** A date printed after the PRN on its line: "08 OCT 2026", "12/2026", "2026-10-08". */
const DATE_AFTER = /[\s-]+(?:\d{1,2}\s*(?:[/.]\s*\d|(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC))|\d{4}[-/.]\d{1,2}[-/.]\d).*$/;
/** Without a readable PRN label, only the number's own shape: 12 digits and a letter, as one token. */
const PRN_SHAPE = /(?<![A-Z0-9])\d{12}[A-Z](?![A-Z0-9])/g;
/** The label with its middle letter misread ("PAN"), then exactly 12 digits and maybe the lone letter. */
const PRN_LOOSE = /\bP[A-Z0-9]N[\s:.#-]*(\d{4}[\s-]?\d{4}[\s-]?\d{4})(?![\s-]{0,2}\d)(?:[\s-]?([A-Z])(?![A-Z0-9]))?(?![A-Z0-9])/;
const PRC_LABEL = /REGISTRATION\s*N[O0]\b\.?[\s:.#]*/;
const PRC_NUMBER = /(?<!\d)(\d{7})(?!\d)/;
/** The PRC card prints an arrow before each value; only its number is 7 digits. */
const PRC_ARROW_NUMBER = /[>»]\s*(\d{7})$/;
/**
 * The COMELEC number: precinct code (four digits, or four letters for an overseas post), precinct, then birth
 * details and initials, on newer cards with five more digits. A letter O in a digit's place is a misread 0.
 */
const VOTER_VIN = /(?<![A-Z0-9])(\d{4}|[A-Z]{4})\s*-?\s*([\dO]{4})([A-Z])\s*-?\s*([A-L])([\dO]{4})([A-Z]{2,3})(?:\s?([\dO]{5}))?(?![A-Z0-9]|\s?[\dO]{2})/;
/** The GSIS digital ID prints a 10-digit member number, alone on its line, instead of a CRN. */
const GSIS_MEMBER = /^\d{10}$/;
const PHILHEALTH_SEX = /\d{4}\s*[-~]\s*(MALE|FEMALE)\b/;
const UMID_SEX = /\bSEX\b[\s:./-]*([MF])\b/;
const SEX_LABEL = /\bSEX\b/;
const LONE_SEX = /(?<![A-Z0-9])[MF](?![A-Z0-9])/g;

function only(hits: readonly string[]): string | null {
  const set = new Set(hits);
  return set.size === 1 ? [...set][0]! : null;
}

/** The PRN at the start of the text, ending where a word or the line ends; null for anything else. */
function prnValue(printed: string): string | null {
  const text = printed.replace(DATE_AFTER, "");
  const m = PRN_VALUE.exec(text);
  if (!m || /^[A-Z0-9]/.test(text.slice(m[0].length))) return null;
  const value = m[1]!.replace(/[\s-]/g, "") + (m[2] ?? "");
  if (MOBILE.test(value)) return null;
  return value.length >= 10 && value.replace(/\D/g, "").length <= 16 ? value : null;
}

function readPrn(texts: readonly string[]): string | null {
  let labelled = false;
  const hits = texts.flatMap((t, i) => {
    const label = PRN_LABEL.exec(t);
    if (!label) return [];
    labelled = true;
    const tail = t.slice(label.index + label[0].length);
    // No number after the label: the PRN is printed on the line under it.
    const value = /^\d/.test(tail) ? prnValue(tail) : prnValue((texts[i + 1] ?? "").replace(/^[\s:.#|-]+/, ""));
    return value ? [value] : [];
  });
  if (labelled) return only(hits);
  return only(texts.flatMap((t) => {
    const loose = PRN_LOOSE.exec(t);
    return [...[...t.matchAll(PRN_SHAPE)].map((m) => m[0]), ...(loose ? [loose[1]!.replace(/\D/g, "") + (loose[2] ?? "")] : [])];
  }));
}

function readVin(text: string): string[] {
  const m = VOTER_VIN.exec(text);
  if (!m) return [];
  const zero = (digits = "") => digits.replace(/O/g, "0");
  return [`${m[1]}-${zero(m[2])}${m[3]}-${m[4]}${zero(m[5])}${m[6]}${zero(m[7])}`];
}

function readNumber(kind: string, texts: readonly string[]): string | null {
  const spaced = SPACED[kind];
  if (spaced) {
    for (const pattern of spaced) {
      const hit = only(texts.flatMap((t) => [...t.matchAll(pattern)]
        .filter((m) => !partOfLonger(t, m.index, m.index + m[0].length) && !MOBILE.test(m[0]) && !PHONE_WORD.test(t.slice(0, m.index)))
        .map((m) => m.slice(1).filter(Boolean).slice(0, KEEP[kind]).join("-"))));
      if (hit) return hit;
    }
    return kind === "GSIS ID" ? only(texts.map((t) => t.trim()).filter((t) => GSIS_MEMBER.test(t))) : null;
  }
  if (kind === "Postal ID") return readPrn(texts);
  if (kind === "PRC ID") {
    return only(texts.flatMap((t, i) => {
      const label = PRC_LABEL.exec(t);
      if (!label) return [];
      const m = PRC_NUMBER.exec(t.slice(label.index + label[0].length)) ?? PRC_NUMBER.exec(texts[i + 1] ?? "");
      return m ? [m[1]!] : [];
    })) ?? only(texts.flatMap((t) => PRC_ARROW_NUMBER.exec(t.trim())?.[1] ?? []));
  }
  if (kind === "Voter's ID") return only(texts.flatMap(readVin));
  return null;
}

function readSex(kind: string, texts: readonly string[]): string | null {
  if (kind === "PhilHealth ID") {
    return only(texts.flatMap((t) => { const m = PHILHEALTH_SEX.exec(t); return m ? [m[1]![0]!] : []; }));
  }
  if (!STACKED.has(kind)) return null;
  return only(texts.flatMap((t, i) => {
    const m = UMID_SEX.exec(t);
    if (m) return [m[1]!];
    if (!SEX_LABEL.test(t)) return [];
    // A header row ("SEX DATE OF BIRTH"): the sex is the one lone M or F on the values row under it.
    const lone = [...(texts[i + 1] ?? "").matchAll(LONE_SEX)].map((x) => x[0]);
    return lone.length === 1 ? lone : [];
  }));
}

/** Cards that print each name part alone on the line under its own label: UMID, and the SSS and GSIS cards built on it. */
const STACKED = new Set(["UMID", "SSS ID", "GSIS ID"]);
/** Cards that print names in capitals only: a lowercase word in a name is background print or a chip. */
const CAPITALS = new Set([...STACKED, "LTO Driver's License", "Driver's License"]);
const NAME_KEYS = ["surname", "given_names", "middle_name"] as const;
/** A label alone on its line, maybe with a few stray characters before it ("5 b ——SURNAME") or M read for N. */
const NAME_LABELS: ReadonlyArray<readonly [(typeof NAME_KEYS)[number], RegExp]> = [
  ["surname", /^(?:.{0,6}[^\p{L}])?(?:SUR[NM]AME|LAST\W*NAME)$/u],
  ["given_names", /^(?:.{0,6}[^\p{L}])?(?:GIVEN\W*NAMES?|FIRST\W*NAME)$/u],
  ["middle_name", /^(?:.{0,6}[^\p{L}])?MIDDLE\W*NAME$/u],
];
/** Marks around a label ("——SURNAME", "GIVEN NAME:"), never letters. */
const LABEL_EDGES = /^[^\p{L}]+|[^\p{L}]+$/gu;
/** A name as these cards print it: capitals (Ñ included), spaces, hyphens, apostrophes and periods; no digits. */
const NAME_VALUE = /^\p{Lu}[\p{Lu} .'’-]*$/u;
const LABEL_WORD = /\b(?:NAMES?|SURNAME|GIVEN|MIDDLE|LAST|FIRST|SEX|DATE|BIRTH|ADDRESS|SIGNATURE|CRN|(?:MY)?SSS|GSIS|UMID|REPUBLIC|PHILIPPINES|REGISTRATION|VALID|CARD)\b/;
const LOWERCASE_WORD = /(?:^|\s)\p{Ll}+(?=\s|$)/u;
/** One or two stray letters read in front of a name ("am SANTOS"), never a surname particle ("de LEON"). */
const STRAY_FRAGMENT = /^(?!(?:[Dd][eai]|[Ll]a|[Mm]c|[Ss]t)\s)\p{L}?\p{Ll}\s+(?=\p{Lu}{4})/u;

const labelText = (text: string) => stripAccents(text).toUpperCase().replace(LABEL_EDGES, "");

function plausibleName(text: string): string | null {
  const value = text.trim();
  const letters = value.replace(/[^\p{L}]/gu, "").length;
  if (value.length < 2 || value.length > 40 || letters < 2 || !NAME_VALUE.test(value) || LABEL_WORD.test(value)) return null;
  return value;
}

/** Whether two boxes share a column, within one label height. */
const sameColumn = (label: Box, other: Box) => other.x0 <= label.x1 + label.height && other.x1 >= label.x0 - label.height;

/** The lines under a label, nearest first: by position when the lines carry boxes, else in reading order. */
function linesUnder(lines: readonly TextLine[], i: number): string[] {
  const label = lines[i]!.box;
  if (!label) return lines.slice(i + 1).map((line) => line.text);
  return lines.filter((line, j) => j !== i && line.box && sameColumn(label, line.box) && line.box.y0 >= label.y0 + 0.5 * label.height
    && line.box.y0 - label.y1 <= 4 * label.height)
    .sort((a, b) => a.box!.y0 - b.box!.y0).map((line) => line.text);
}

/** The name under a label, past at most two junk fragments. A longer unreadable line is the value itself: no name. */
function nameUnder(lines: readonly TextLine[], i: number): { value: string; reason: string } | null {
  const under = linesUnder(lines, i);
  let at = 0;
  while (at < 2 && at < under.length && under[at]!.trim().length <= 3 && !plausibleName(under[at]!)) at++;
  const printed = (under[at] ?? "").trim();
  const value = plausibleName(printed.replace(STRAY_FRAGMENT, ""));
  return value ? { value, reason: value === printed ? "generic_read" : "unclear_characters" } : null;
}

/** A name part the label reader missed, or took from beside its label (the chip) instead of under it. */
function addStackedNames(fields: Fields, lines: readonly TextLine[]): void {
  for (const [key, label] of NAME_LABELS) {
    const current = fields[key];
    if (current?.state === "absent") continue;
    const at = lines.flatMap((line, i) => (label.test(labelText(line.text)) ? [i] : []));
    if (!at.length) continue;
    if (current?.value) {
      const box = lines[at[0]!]!.box;
      const source = lines.filter((line) => line.box && line.text.includes(current.value!));
      if (at.length > 1 || !box || !source.length || source.some((line) => sameColumn(box, line.box!))) continue;
      delete fields[key];
    }
    const hits = at.map((i) => nameUnder(lines, i));
    if (hits[0] && hits.every((hit) => hit?.value === hits[0]!.value)) fields[key] = review(hits[0].value, hits[0].reason);
  }
}

const dropNames = (fields: Fields) => { for (const key of NAME_KEYS) if (fields[key]?.value) delete fields[key]; };
/** The reader split one line into a given name and a surname, with no label or comma to say so. */
const guessedNames = (fields: Fields) => fields.given_names?.reason === "ambiguous_split";
const assign = (fields: Fields, found: Fields) => { for (const [key, field] of Object.entries(found)) if (field.value) fields[key] = field; };

const MYSSS = /\bMY\s?SSS\b/;
const SS_NUMBER = /^\d{2}-\d{7}-\d$/;

/** The MySSS card: labelled names in the order given, middle, surname, and no address; its bank face prints phone numbers. */
function dropMySssJunk(fields: Fields): void {
  if (fields.id_number?.value && !SS_NUMBER.test(fields.id_number.value)) delete fields.id_number;
  delete fields.address;
  if (guessedNames(fields)) dropNames(fields);
}

/** The MySSS given name whose label was misread: the line above the MIDDLE NAME label, past one junk fragment. */
function addMySssGivenName(fields: Fields, lines: readonly TextLine[]): void {
  if (plausibleName(fields.given_names?.value ?? "")) return;
  const value = only(lines.flatMap((line, i) => {
    if (labelText(line.text) !== "MIDDLE NAME") return [];
    const above = lines.slice(0, i).map((l) => l.text).reverse();
    const hit = plausibleName((above[0] ?? "").trim().length <= 2 && !plausibleName(above[0] ?? "") ? above[1] ?? "" : above[0] ?? "");
    return hit ? [hit] : [];
  }));
  if (value) fields.given_names = review(value, "generic_read");
  else delete fields.given_names;
}

/** The value after a PRC arrow; the first arrow of a line start is sometimes read as a P. */
const PRC_ARROW = /(?:[>»]|^P(?=\s))\s*([^>»]*)$/;

/**
 * The PRC card (2019 on) prints an arrow before each value: last, first and middle name, then the number. The
 * profession under them reads like a full name. Its labels name each part, so a guessed split is never right.
 */
function addPrcNames(fields: Fields, lines: readonly TextLine[]): void {
  const values = lines.flatMap((line) => PRC_ARROW.exec(line.text.trim())?.[1]!.trim() || []);
  const names = values.slice(0, 3).map(plausibleName);
  const column = values.findIndex((value) => /\d/.test(value)) === 3 && names.every(Boolean);
  const isLabel = (key: string) => LABEL_WORD.test((fields[key]?.value ?? "").toUpperCase());
  // Every part of a guessed split comes from one line: a label in one part means the whole line was a label.
  if (column || (guessedNames(fields) && (NAME_KEYS.some(isLabel)
    || lines.some((line) => /\b(?:LAST|FIRST|MIDDLE)\s*NAME\b/.test(stripAccents(line.text).toUpperCase()))))) dropNames(fields);
  for (const key of NAME_KEYS) if (isLabel(key)) delete fields[key];
  if (column) NAME_KEYS.forEach((key, i) => { fields[key] = review(names[i]!, "generic_read"); });
}

/** The Voter's ID: a place (the town or overseas post) under the commission's name, and names under bilingual labels. */
function fixVoter(fields: Fields, lines: readonly TextLine[], texts: readonly string[]): void {
  const place = texts[texts.findIndex((t) => t.includes("COMMISSION ON ELECTIONS")) + 1 || texts.length] ?? "";
  if (place.includes(",")) {
    const [town, region] = [place.slice(0, place.indexOf(",")), place.slice(place.indexOf(",") + 1)].map((part) => ` ${part.trim()} `) as [string, string];
    // Each part on its own: a label may have replaced only one of them. A part that is also printed as a name stays.
    for (const key of NAME_KEYS) {
      const value = fields[key]?.value?.toUpperCase();
      if (!value || !(key === "surname" ? town : region).includes(` ${value} `)) continue;
      const asName = texts.some((t) => t !== place && (t.trim() === value || (t.split(",").length === 2 && t.split(",").some((part) => `${part.trim()} `.startsWith(`${value} `)))));
      if (!asName) delete fields[key];
    }
  }
  const under = (label: RegExp, take: (text: string) => string | null) =>
    only(texts.flatMap((t, i) => (label.test(t.replace(LABEL_EDGES, "")) ? [take(lines[i + 1]?.text ?? "") ?? ""] : [])));
  const surname = under(/LAST\s*NAME$/, plausibleName);
  if (surname && (!fields.surname?.value || fields.surname.reason === "generic_read")) fields.surname = review(surname, "generic_read");
  if (!fields.middle_name?.value) {
    const middle = under(/MIDDLE\s*NAME$/, (text) => plausibleName(text) ?? (/^\p{Lu}$/u.test(text.trim()) ? text.trim() : null));
    if (middle) fields.middle_name = review(middle, "generic_read");
  }
  if (/OVERSEAS|KAPANGANAK|\bNAME\b|\bDATE\b/i.test(fields.address?.value ?? "")) delete fields.address;
}

/** Issuer and card words that are never a person's name. */
const HEADER = /\b(?:REVE[NM]UE|INTER[NM]AL|BUREAU|POSTAL|PHLPOST|IDENTITY|PHILIPPINES?)\b/;
const TIN_LINE = /(?<!\d)\d{3}-\d{3}-\d{3}(?!\d)/;
const NOT_TIN_NAME = /\d|\b(?:SCAN|VALIDATE|INFO|PHOTO|FLIP|RDO|NAME|ISSUE|DATE|DIGITAL|TIN|SIGNATURE)\b/;
const PARTICLE_ONLY = /^(?:DE|DEL|DELA|DELOS|DELAS|LA|LOS|LAS|SAN|SANTA|STA|STO)$/;

/**
 * The TIN card prints the name without a label, right under the TIN (digital card) or right above it (paper card).
 * When both lines read as a name (the paper card's address can), neither is used.
 */
function addTinName(fields: Fields, lines: readonly TextLine[]): void {
  if (fields.surname?.value || fields.given_names?.value) return;
  const sides = [true, false].flatMap((below) => {
    const hits = lines.flatMap((line) => {
      const tin = line.box;
      if (!tin || !TIN_LINE.test(line.text)) return [];
      const gap = (box: Box) => (below ? box.y0 - tin.y1 : tin.y0 - box.y1);
      const near = lines.filter((l) => l !== line && l.box && l.box.x0 < tin.x1 && l.box.x1 > tin.x0 && Math.abs(l.box.x0 - tin.x0) <= 1.5 * tin.height
        && gap(l.box) >= -0.3 * tin.height && gap(l.box) <= 2.5 * tin.height).sort((a, b) => gap(a.box!) - gap(b.box!))[0]?.text.toUpperCase().trim();
      if (!near || NOT_TIN_NAME.test(near)) return [];
      const [comma] = commaName([near]);
      const found = comma.surname ? comma : givenFirst([near]);
      return found.surname?.value && !PARTICLE_ONLY.test(found.surname.value) ? [found] : [];
    });
    return hits.length === 1 ? hits : [];
  });
  if (only(sides.map((side) => `${side.surname?.value}, ${side.given_names?.value}`))) assign(fields, sides[0]!);
}

const NUMERIC_BIRTH = /\b(?:DATE\s*OF\s*BIRTH|BIRTH\s*DATE)\b[\s:.-]*(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/;

const BIRTH_LABEL = /BIRTH|KAPANGANAK|\bDOB\b/;
/** Labels of a card's other dates: issue, registration and validity. "SCAN TO VALIDATE" is not one. */
const OTHER_DATE_LABEL = /ISSU|REGIST|VALID(?!AT)|\bUNTIL\b|EXPIR|OVERSEAS|PETSA NG PAG/;

/** The line right above another, in its own column when the lines carry boxes. */
function lineAbove(lines: readonly TextLine[], i: number): string {
  const box = lines[i]!.box;
  const above = box ? lines.filter((line, j) => j !== i && line.box && sameColumn(box, line.box) && line.box.y1 <= box.y0 + 0.5 * box.height
    && box.y0 - line.box.y1 <= 2 * box.height).sort((a, b) => b.box!.y1 - a.box!.y1)[0]?.text.toUpperCase() ?? "" : "";
  // A value printed beside its label, not under it, comes right after it in reading order.
  return BIRTH_LABEL.test(above) || OTHER_DATE_LABEL.test(above) ? above : (lines[i - 1]?.text.toUpperCase() ?? "");
}

/** Marks a birth date that was read from the line of, or the line under, the label of another date on the card. */
function markOtherDate(fields: Fields, lines: readonly TextLine[]): void {
  const birth = fields.birth_date;
  if (!birth?.value || birth.state === "prefill" || TELLING.has(birth.reason ?? "")) return;
  const labels = lines.flatMap((line, i) => {
    if (birthDate([line.text]) !== birth.value) return [];
    const own = line.text.toUpperCase();
    if (BIRTH_LABEL.test(own) || OTHER_DATE_LABEL.test(own)) return [own];
    // A label line with its own number is complete: the next line is not its value.
    const above = lineAbove(lines, i);
    return [/\d{4}/.test(above) ? "" : above];
  });
  if (!labels.some((label) => BIRTH_LABEL.test(label)) && labels.some((label) => OTHER_DATE_LABEL.test(label))) fields.birth_date = review(birth.value, "other_date");
}

/**
 * A labelled birth date in numbers with both parts 12 or less. Read month first, and only offered unless they are
 * equal. The reader cannot settle such a date and may have taken another one, which this replaces.
 */
function addNumericBirth(fields: Fields, texts: readonly string[]): void {
  const current = fields.birth_date?.value;
  if (current && texts.some((t, i) => birthDate([t]) === current && (BIRTH_LABEL.test(t) || BIRTH_LABEL.test(texts[i - 1] ?? "")))) return;
  const m = texts.map((t) => NUMERIC_BIRTH.exec(t)).find(Boolean);
  if (!m) return;
  const [month, day, year] = [Number(m[1]), Number(m[2]), Number(m[3])] as const;
  if (day > 12 || !validDate(year, month, day) || year < 1900) return;
  const iso = isoDate(year, month, day);
  if (iso <= today()) fields.birth_date = review(iso, month === day ? "generic_read" : "date_order");
}

/** The Postal ID prints "First Name, Middle Name, Surname, Suffix" on one line, and its validity date apart from the label. */
export function fixPostal(fields: Fields): void {
  const birth = fields.birth_date?.value;
  if (birth && Number(birth.slice(0, 4)) > Number(today().slice(0, 4)) - 15) fields.birth_date = review(birth, "other_date");
  const words = fields.given_names?.value?.split(/\s+/) ?? [];
  if (!fields.surname?.value || fields.middle_name?.value || !guessedNames(fields)) return;
  const suffix = /^(?:JR|SR|II|III|IV)\.?$/.test(words[words.length - 1] ?? "") ? words.splice(-1) : [];
  if (words.length < 2) return;
  const split = splitName(`X, ${words.join(" ")}`, 0, { type: "name", upper: true }, Infinity);
  if (!split.given_names?.value || !split.middle_name?.value) return;
  fields.given_names = review([split.given_names.value, ...suffix].join(" "), "ambiguous_split");
  fields.middle_name = split.middle_name;
}

const PHILHEALTH_NUMBER = /^\d{2}-\d{9}-\d$/;
const MID_NUMBER = /^\d{4}-\d{4}-\d{4}$/;
/**
 * A Pag-IBIG MID number as printed on the Loyalty Card, where the glossy header often goes unread: 4-4-4 digits
 * starting with 121, alone at the end of its line. A National ID's longer number has more digits around it.
 */
const PRINTED_MID = /(?<![\d-])(121\d-\d{4}-\d{4})(?![\s-]*\d)\W*$/;

/** PhilHealth prints "SURNAME, GIVEN MIDDLE": a name found without a comma came from another line. */
function dropPhilHealthGuess(fields: Fields, texts: readonly string[]): void {
  const surname = fields.surname?.value?.toUpperCase();
  if (guessedNames(fields) && !fields.middle_name?.value && !(surname && texts.some((t) => t.includes(",") && t.includes(surname)))) dropNames(fields);
}

const LONG_MONTHS = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
const BIRTH_AND_SEX = /(?<![A-Z])([A-Z]{3,9})\.?\s*(\d{1,2})\s*[.,]?\s*(\d{4})\s*-\s*(?:FE)?MALE\b/;

/** PhilHealth prints "JULY 5, 1990 - MALE"; the space after the month is often lost, and the reader needs it. */
function addPhilHealthBirth(fields: Fields, texts: readonly string[]): void {
  if (fields.birth_date?.value) return;
  const m = texts.map((t) => BIRTH_AND_SEX.exec(t)).find(Boolean);
  const month = m ? LONG_MONTHS.findIndex((name) => name === m[1] || name.slice(0, 3) === m[1]) + 1 : 0;
  if (!m || !month || !validDate(Number(m[3]), month, Number(m[2]))) return;
  const iso = isoDate(Number(m[3]), month, Number(m[2]));
  if (iso <= today()) fields.birth_date = review(iso, "generic_read");
}

/** Pag-IBIG prints the cardholder's name, without a label, on the line above the MID number. */
function addPagIbigName(fields: Fields, lines: readonly TextLine[]): void {
  const number = fields.id_number?.value;
  if (fields.surname?.value || !number) return;
  const at = lines.findIndex((line) => line.text.includes(number));
  if (at > 0) assign(fields, givenFirst([lines[at - 1]!.text.replace(/^[^\p{L}]+/u, "")]));
}

const GIVEN_LABEL = /GI[VW]EN\s*N[AO]M|\bPANGALAN/i;
const CAPITAL_RUN = /\p{Lu}[\p{Lu}'’-]+(?:\s+\p{Lu}[\p{Lu}'’-]+)*/gu;

/** The National ID prints long given names on two lines; the layout reader keeps one. Joins them, for checking. */
function joinGivenNames(fields: Fields, lines: readonly TextLine[]): void {
  const label = lines.find((line) => line.box && GIVEN_LABEL.test(line.text))?.box;
  if (!label) return;
  const parts: string[] = [];
  let bottom = label.y1;
  const under = lines.filter((l) => l.box && l.box !== label && l.box.y0 >= label.y0 + 0.5 * label.height && l.box.x0 < label.x1 && l.box.x1 > label.x0)
    .sort((a, b) => a.box!.y0 + a.box!.y1 - b.box!.y0 - b.box!.y1);
  for (const line of under) {
    const run = (line.text.match(CAPITAL_RUN) ?? []).sort((a, b) => b.length - a.length)[0] ?? "";
    // The next label (mixed case, or "A/B"), a gap, or another field's value ends the given names.
    if (parts.length === 2 || line.text.includes("/") || line.box!.y0 - bottom > 1.2 * label.height) break;
    if (run.length < 3) {
      if (line.text.replace(/[^\p{L}]/gu, "").length > 3) break;
      continue;
    }
    if (run === fields.middle_name?.value || run === fields.surname?.value) break;
    parts.push(run);
    bottom = line.box!.y1;
  }
  const joined = parts.join(" ");
  const current = fields.given_names?.value ?? "";
  if (parts.length === 2 && joined !== current && joined.includes(current)) fields.given_names = review(joined, "generic_read");
}

/** A passport code line: surname, "<<", given names, "<<", then filler. */
const CODE_LINE = /^P[A-Z<]PHL(?:[A-Z]+<)*[A-Z]+<<([A-Z]+(?:<[A-Z]+)*)<<([A-Z<]*)$/;

/** The given name of a passport whose filler marks were read as letters, when both reads of the code line agree. */
function addCodeName(fields: Fields, texts: readonly string[]): void {
  if (fields.given_names?.value || fields.given_names?.reason !== "unclear_characters") return;
  const hits = texts.flatMap((t) => {
    const m = CODE_LINE.exec(t.replace(/\s+/g, ""));
    // "<" is misread as E, L, S, K or C; any other run of three letters may be a name.
    return m && (m[2]!.match(/[A-Z]+/g) ?? []).every((run) => run.length <= 2 || /^[ELSKC]+$/.test(run)) ? [m[1]!.replaceAll("<", " ")] : [];
  });
  const value = hits.length >= 2 ? only(hits) : null;
  if (value) fields.given_names = review(value, "mrz_only");
}

/** Card types the reader misses by a misread letter, or does not have (GSIS, which the form lists), by words only that card prints. */
const CARD_WORDS: ReadonlyArray<readonly [string, RegExp]> = [
  // Its post office label (also misread, "SSUING POST"), its name label in that order with commas up to
  // the surname (a licence prints "First Name, Middle Name" too, with the sex after it), or its PRN.
  ["Postal ID", /SU[I1]?NG\s+POST\b|\bPHLPOST\b|\bPOSTAL\s+IDENTITY\b|^\W*FIRST\s+NAM[EO]\s*,\s*MID\w*\s+NAM[EO]\s*[,.]?\s*S[^E]|\bPRN\s+[A-Z0-9]{11,13}\s+P\b/],
  ["GSIS ID", /\bGOVERNMENT\s+SERVICE\s+INSURANCE\b|(?<![A-Z0-9])GSIS(?:\s*ID)?(?![A-Z0-9])/],
  ["PRC ID", /\bPROFESSIONAL\W+(?:REGULATION\W+COMMISSION|IDENTIFICATION\W+CARD)\b/],
  ["SSS ID", MYSSS],
  ["TIN ID", /\bINTER[NM]AL\s+REVE[NMU]{1,3}E?\b/],
  ["PhilSys ID", /\bPCN\b[\s:.-]*\d{4}[\s-]{1,3}\d{4}[\s-]{1,3}\d{4}[\s-]{1,3}\d{4}(?!\d)/],
];
const PAG_IBIG_WORDS = /\bM[I1L]D\s*N[O0]|\bLOYALTY\s+CARD\b|\bPAG\s*[-–]?\s*[I1L]?B[I1L]?[GO]?\b|\bA?G-\s?[I1L]?BIG\b/;

function nameCard(fields: Fields, texts: readonly string[], lines: readonly TextLine[]): string | undefined {
  if (!fields.id_type?.value) {
    const plain = texts.map(stripAccents);
    const mids = texts.flatMap((t) => PRINTED_MID.exec(t)?.[1] ?? []);
    const number = fields.id_number?.value ?? "";
    const kind = CARD_WORDS.find(([, words]) => plain.some((t) => words.test(t)))?.[0]
      ?? (PHILHEALTH_NUMBER.test(number) ? "PhilHealth ID" : (MID_NUMBER.test(number) && plain.some((t) => PAG_IBIG_WORDS.test(t))) || (mids.length === 1 && mids[0] === number) ? "Pag-IBIG ID"
        : hasPostalColumn(lines) ? "Postal ID" : null);
    if (kind) fields.id_type = review(kind, "generic_read");
  }
  return fields.id_type?.value ?? undefined;
}

/** Reasons a second read keeps: each says more than that the characters are unsure. */
const TELLING = new Set(["other_date", "date_order", "number_misread"]);
/** Cards whose front may print no birth date. */
const NO_BIRTH_DATE = new Set(["Pag-IBIG ID", "PRC ID", "SSS ID", "TIN ID"]);

/** Whether a main detail is missing, so that one more read of the photo in another page mode is worth its time. */
export function needsSecondRead(fields: Fields): boolean {
  const has = (key: string) => !!fields[key]?.value;
  return !(has("surname") || has("given_names")) || !has("id_number") || !(has("birth_date") || NO_BIRTH_DATE.has(fields.id_type?.value ?? ""));
}

/**
 * Fills only what the first read left empty, as low confidence: page mode 6 reads some glossy cards the default
 * mode cannot, but misreads more characters. A number counts only in its issuer's own format, and only a read
 * with such a number shows it understood the card: without one its card type and names are not used.
 */
export function fillGaps(fields: Fields, again: Fields): void {
  const kind = again.id_type?.value;
  if (!kind || (fields.id_type?.value && fields.id_type.value !== kind)) return;
  const proven = (SPACED[kind] ?? []).some((format) => (again.id_number?.value ?? "").replace(new RegExp(format.source), "-") === "-");
  // "GIVEN SURNAME" on a noisy line is a guess; the parts count when each was found.
  const named = proven && !!again.surname?.value && !!again.given_names?.value && (!guessedNames(again) || !!again.middle_name?.value);
  if (!fields.id_type?.value && !proven) return;
  const noNames = !NAME_KEYS.some((key) => fields[key]?.value);
  const keys = ["id_type", "birth_date", "sex", ...(proven ? ["id_number"] : []), ...(named && noNames ? NAME_KEYS : [])];
  for (const key of keys) {
    const field = again[key];
    if (!field?.value || fields[key]?.value || fields[key]?.state === "absent") continue;
    fields[key] = review(field.value, TELLING.has(field.reason ?? "") ? field.reason! : "low_confidence");
  }
}

export function addCardNumber(fields: Fields, lines: readonly TextLine[]): void {
  const texts = lines.map((line) => line.text.toUpperCase().replace(DASHES, "-"));
  dropCutNumber(fields, texts);
  const kind = nameCard(fields, texts, lines);
  if (!kind) return;
  const mySss = kind === "SSS ID" && texts.some((t) => MYSSS.test(t));
  // Values that cannot belong to this card go first, so the readers below can still find the real ones.
  if (mySss) dropMySssJunk(fields);
  dropOtherNumber(fields, kind);
  if (kind === "PRC ID") delete fields.address; // neither side prints the holder's address
  if (CAPITALS.has(kind)) for (const key of NAME_KEYS) if (LOWERCASE_WORD.test(fields[key]?.value ?? "")) delete fields[key];
  if ((kind === "TIN ID" || kind === "Postal ID") && NAME_KEYS.some((key) => HEADER.test((fields[key]?.value ?? "").toUpperCase()))) dropNames(fields);
  if (!fields.id_number?.value) {
    const number = readNumber(kind, texts);
    // A PRN whose own label was misread: its digits, which have no check digit, may be misread too.
    const doubt = kind === "Postal ID" && !texts.some((t) => PRN_LABEL.test(t));
    if (number) fields.id_number = review(number, doubt ? "low_confidence" : "generic_read");
  }
  if (!fields.sex?.value) {
    const sex = readSex(kind, texts);
    if (sex) fields.sex = review(sex, "generic_read");
  }
  if (STACKED.has(kind)) addStackedNames(fields, lines);
  if (mySss) addMySssGivenName(fields, lines);
  if (kind === "PRC ID") addPrcNames(fields, lines);
  if (kind === "Voter's ID") fixVoter(fields, lines, texts);
  if (kind === "TIN ID") {
    addTinName(fields, lines);
    addNumericBirth(fields, texts);
  }
  if (kind === "Postal ID") {
    addPostalRows(fields, lines);
    addPostalBirth(fields, lines);
    fixPostal(fields);
  }
  if (kind === "PhilHealth ID") addPhilHealthBirth(fields, texts);
  if (kind === "PhilHealth ID" && PHILHEALTH_NUMBER.test(fields.id_number?.value ?? "")) dropPhilHealthGuess(fields, texts);
  if (kind === "Pag-IBIG ID") addPagIbigName(fields, lines);
  if (kind.startsWith("PhilSys")) joinGivenNames(fields, lines);
  if (/passport/i.test(kind)) addCodeName(fields, texts);
  markOtherDate(fields, lines);
  // The PRC card prints no birth date: a date read from it is the registration or validity date.
  const birth = fields.birth_date;
  if (kind === "PRC ID" && birth?.value) fields.birth_date = review(birth.value, "other_date");
}
