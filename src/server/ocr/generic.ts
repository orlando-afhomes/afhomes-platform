/**
 * Format reader for any Philippine ID without a tested profile (port of salin/generic.py). Finds
 * values by format and by printed labels. Everything it returns is state "review", reason
 * "generic_read": a value with several candidates is left out.
 */
import { checkAddress, checkName } from "./fields";
import * as places from "./places";
import type { Box, Field, Fields, Line } from "./types";
import { countMatches, countSub, fullmatch, finditer, isAlpha, isLowerChar, isoDate, partition, py, pySplit, ratio, rstripChars, search, today as todayIso, validDate, ymd, countChars } from "./text";
import { review, splitName } from "./validate";

export type Item = Line | string;

const MONTHS: Record<string, number> = Object.fromEntries(
  ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"].map((m, i) => [m, i + 1]));
const MONTH = "(JAN(?:UARY)?|FEB(?:RUARY)?|MAR(?:CH)?|APR(?:IL)?|MAY|JUNE?|JULY?|AUG(?:UST)?|SEPT?(?:EMBER)?|OCT(?:OBER)?|NOV(?:EMBER)?|DEC(?:EMBER)?)";
export const DATE_PATTERNS: ReadonlyArray<[RegExp, readonly string[]]> = [
  [py(MONTH + "\\.?\\s+(\\d{1,2})[,.]?\\s*(\\d{4})"), ["m", "d", "y"]],
  [py("(\\d{1,2})\\s+" + MONTH + "\\.?,?\\s+(\\d{4})"), ["d", "m", "y"]],
  [py("(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})"), ["y", "m", "d"]],
  [py("(?<!\\d)(\\d{1,2})[-/.](\\d{1,2})[-/.](\\d{4})"), ["a", "b", "y"]],
  [py("(?<!\\d)(\\d{1,2})[\\s-]+" + MONTH + "\\.?[\\s-]+(\\d{2})(?![\\d/])"), ["d", "m", "yy"]],
];
const NOT_BIRTH = py("\\b(?:issued?|valid|expir\\w*|until|registered|date of issue|petsa ng pag)", "i");

const NUMBER_FORMATS: ReadonlyArray<[string | null, RegExp]> = ([
  ["PhilHealth ID", "\\d{2}-\\d{9}-\\d"],
  ["UMID", "\\d{4}-\\d{7}-\\d"],
  ["SSS ID", "\\d{2}-\\d{7}-\\d"],
  ["TIN ID", "\\d{3}-\\d{3}-\\d{3}(?:-\\d{3,5})?"],
  ["Pag-IBIG ID", "\\d{4}-\\d{4}-\\d{4}"],
  ["PhilSys ID", "\\d{4}-\\d{4}-\\d{4}-\\d{4}"],
  [null, "[A-Z]?\\d{2,4}(?:-\\d{2,9}){1,3}"],
] as const).map(([name, p]) => [name, py("(?<![\\w-])" + p + "(?![\\w-])", "g")] as [string | null, RegExp]);
const PHONE = /^(?:\+?63|0)9\d{2}/u;
const PREFIX = py("\\b([A-Z]{2,5})\\s*[-:#.]\\s*(?=\\d)", "g");

const ID_TYPES: ReadonlyArray<[string, RegExp]> = ([
  ["PhilSys ID", "philippine identification|philsys|pambansang pagkakakilanlan|ephilid"],
  ["UMID", "unified multi.?purpose|\\bumid\\b"],
  ["PhilHealth ID", "philhealth|philippine health insurance"],
  ["SSS ID", "social security system|\\bsss\\b"],
  ["TIN ID", "bureau of internal revenue|taxpayer identification|\\bbir\\b"],
  ["Pag-IBIG ID", "pag.?ibig|home development mutual fund"],
  ["PRC ID", "professional regulation commission"],
  ["Postal ID", "postal identity|phlpost|philippine postal|\\bpostal id\\b"],
  ["Senior Citizen ID", "senior citizen|\\bosca\\b"],
  ["PWD ID", "persons? with disabilit|\\bpwd\\b"],
  ["Voter's ID", "commission on elections|comelec|voter"],
  ["Driver's License", "land transportation office|driver.?s licen[cs]e"],
  ["Passport", "pasaporte|passport"],
  ["NBI Clearance", "national bureau of investigation"],
  ["OWWA ID", "overseas workers welfare"],
  ["IBP ID", "integrated bar of the philippines"],
] as const).map(([n, p]) => [n, py(p)] as [string, RegExp]);

const ADDRESS_WORDS = py(
  "\\b(?:brgy|barangay|bgy|purok|sitio|st|street|ave|avenue|rd|road|blk|block|lot|phase|subd|subdivision|" +
  "village|vill|city|municipality|province|poblacion|zone|metro manila|compound|homes|heights)\\b\\.?", "i");
const HEADER_WORDS = py("\\b(?:republic|republika|philippines|pilipinas|corporation|insurance|system|" +
  "commission|bureau|office|department|card|signature|member|valid|issued|specimen)\\b", "i");
const NAME_COMMA = py("[A-ZÑÁÉÍÓÚ][A-ZÑÁÉÍÓÚ .'’\\-]*,\\s*[A-ZÑÁÉÍÓÚ][A-ZÑÁÉÍÓÚ .'’\\-]*");
const SEX = py("\\b(FEMALE|MALE|BABAE|LALAKI)\\b", "i");

const greview = (value: string | null, reason = "generic_read"): Field => review(value, reason);

/** Python str.lower() equality check used to spot label print. */
const isAllLower = (s: string) => s === s.toLowerCase();

export function idType(texts: readonly string[]): string | null {
  const joined = texts.join(" ").toLowerCase();
  for (const [name, pattern] of ID_TYPES) if (search(pattern, joined)) return name;
  return null;
}

function dateOf(groups: readonly (string | undefined)[], order: readonly string[], today: string): string | null {
  const vals: Record<string, string> = {};
  order.forEach((k, i) => { vals[k] = groups[i] ?? ""; });
  const now = ymd(today);
  if ("yy" in vals) {
    const yy = Number(vals.yy);
    delete vals.yy;
    if (now.y < 2000 + yy && 2000 + yy <= now.y + 15) return null;
    vals.y = String(2000 + yy <= now.y ? 2000 + yy : 1900 + yy);
  }
  let m: number;
  let d: number;
  if ("a" in vals) {
    const a = Number(vals.a);
    const b = Number(vals.b);
    if (a > 12 && 12 >= b) { d = a; m = b; }
    else if (b > 12 && 12 >= a) { m = a; d = b; }
    else return null;
  } else {
    const mv = vals.m!;
    const mm = /^\p{Nd}+$/u.test(mv) ? Number(mv) : MONTHS[mv.slice(0, 3).toUpperCase()];
    if (mm === undefined) return null;
    m = mm;
    d = Number(vals.d);
  }
  const y = Number(vals.y);
  if (!validDate(y, m, d)) return null;
  const iso = isoDate(y, m, d);
  if (!(now.y - 120 <= y && iso <= today)) return null;
  return iso;
}

/** The earliest past date that is not on an issue / validity line: birth comes first on an ID. */
export function birthDate(texts: readonly string[], today: string = todayIso()): string | null {
  const found = new Set<string>();
  for (const t of texts) {
    if (search(NOT_BIRTH, t)) continue;
    const up = t.toUpperCase();
    for (const [pattern, order] of DATE_PATTERNS) {
      for (const m of finditer(pattern, up)) {
        const value = dateOf(m.slice(1), order, today);
        if (value) found.add(value);
      }
    }
  }
  return found.size ? [...found].sort()[0]! : null;
}

/** One number in an issuer format. The card's own format wins; several candidates give null. */
export function idNumber(texts: readonly string[], kind: string | null = null): string | null {
  const hits = new Map<string, string | null>();
  for (const raw of texts) {
    const t = raw.toUpperCase().replace(PREFIX, "$1 ").toUpperCase();
    for (const [name, pattern] of NUMBER_FORMATS) {
      for (const m of t.matchAll(pattern)) {
        const token = m[0];
        const digits = token.replace(/\P{Nd}/gu, "");
        if (PHONE.test(digits) || !(digits.length >= 8 && digits.length <= 16) || DATE_PATTERNS.some(([p]) => fullmatch(p, token))) continue;
        if (!hits.has(token)) hits.set(token, name);
      }
      if (hits.size) break;
    }
  }
  const own = new Set([...hits].filter(([, name]) => kind && name === kind).map(([t]) => t));
  const pool = own.size ? own : new Set(hits.keys());
  return pool.size === 1 ? [...pool][0]! : null;
}

/** "SURNAME, GIVEN MIDDLE" on one line: the surname is clear, the given/middle split is not. */
export function name(rawTexts: readonly string[]): [Fields, string | null] {
  const texts = rawTexts.map((t) => t.trim());
  let lines = texts.filter((t, i) => fullmatch(NAME_COMMA, t) && !search(HEADER_WORDS, t) && !search(ADDRESS_WORDS, t)
    && [...t].length >= 5 && !(i && texts[i - 1]!.endsWith(",")));
  if (lines.length > 1) lines = lines.filter((t) => !places.count(t));
  if (lines.length !== 1) return [{}, null];
  const out = splitName(lines[0]!, 0, { type: "name", upper: true }, Infinity);
  for (const f of Object.values(out)) if (f.reason === "low_confidence") f.reason = "generic_read";
  return [Object.fromEntries(Object.entries(out).filter(([, f]) => f.value)), lines[0]!];
}

const text = (item: Item): string => (typeof item === "string" ? item : item.text);
const box = (item: Item): Box | null => (typeof item === "string" ? null : item.box);
const FOUR_FOUR = py("\\d{4}\\b.*\\d{4}");

function addressLike(s: string, skip: ReadonlySet<string>): number {
  if (skip.has(s) || search(HEADER_WORDS, s) || search(FOUR_FOUR, s) || search(SEX, s) || labelOf(s) || idType([s])
      || DATE_PATTERNS.some(([p]) => search(p, s.toUpperCase()))) return 0;
  if (isAllLower(s) || (pySplit(s).length === 1 && [...s].some(isLowerChar))) return 0;
  const letters = countChars(s, isAlpha);
  if (letters < 4 || letters < 0.6 * [...s.replaceAll(" ", "")].length) return 0;
  return 2 * countMatches(ADDRESS_WORDS, s) + 2 * places.count(s) + countSub(s, ",") + 1;
}

function continues(items: readonly Item[], i: number, j: number): boolean {
  const a = box(items[i]!);
  const b = box(items[j]!);
  if (a === null || b === null) return j === i + 1 && text(items[i]!).trimEnd().endsWith(",");
  const h = Math.max(a.height, b.height);
  const gap = b.y0 - a.y1;
  return -0.3 * h <= gap && gap <= 1.2 * h && Math.abs(b.x0 - a.x0) <= 1.5 * h;
}

/** The best address: a strong address line plus the lines printed under it (up to 4 lines). */
export function address(rawItems: readonly Item[], skip: ReadonlySet<string> = new Set()): string | null {
  const items = rawItems.filter((it) => text(it).trim());
  const texts = items.map((it) => text(it).trim());
  const scores = texts.map((t) => addressLike(t, skip));
  let best: string | null = null;
  let top = 0;
  const taken = new Set<number>();
  const order = items.map((_, i) => i).sort((p, q) => (box(items[p]!)?.y0 ?? p) - (box(items[q]!)?.y0 ?? q));
  order.forEach((i, n) => {
    if (scores[i] === 0 || taken.has(i)) return;
    const parts = [texts[i]!];
    let total = scores[i]!;
    let last = i;
    for (const j of order.slice(n + 1)) {
      if (parts.length >= 4) break;
      if (scores[j] && continues(items, last, j)) {
        parts.push(texts[j]!);
        total += scores[j]!;
        taken.add(j);
        last = j;
      }
    }
    if (total < 3) return;
    const [value, reason] = checkAddress(rstripChars(parts.join(" "), " .,"));
    if (!value || reason) return;
    if (total > top) { best = value; top = total; }
    else if (total === top) best = null;
  });
  return best;
}

const LABELS: Record<string, readonly string[]> = {
  surname: ["surname", "lastname", "apelyido", "familyname"],
  given_names: ["givenname", "givennames", "firstname", "pangalan", "mgapangalan", "unangpangalan"],
  middle_name: ["middlename", "gitnangapelyido", "panggitnangapelyido", "gitnangpangalan"],
  birth_date: ["dateofbirth", "birthdate", "birthday", "dob", "petsangkapanganakan", "kapanganakan"],
  sex: ["sex", "gender", "kasarian"],
  address: ["address", "tirahan", "homeaddress", "residentialaddress", "permanentaddress", "presentaddress"],
  nationality: ["nationality", "nasyonalidad", "citizenship"],
};
const ALIASES = Object.entries(LABELS).flatMap(([key, names]) => names.map((a) => [key, a] as const));
const NAME_PARTICLES = new Set(["DE", "DEL", "DELA", "DELOS", "DELAS", "LA", "LOS", "LAS", "SAN", "SANTA", "STA", "STO", "SANTO",
  "VAN", "VON", "DI", "DA", "DOS", "MC", "MAC"]);
const SUFFIXES = new Set(["JR", "SR", "II", "III", "IV", "V"]);
const GIVEN_FIRST = new Set(["Postal ID", "SSS ID", "PRC ID", "Senior Citizen ID", "PWD ID", "Voter's ID", "Pag-IBIG ID", "TIN ID"]);

const squash = (s: string) => s.toLowerCase().replace(/[^a-z/]/gu, "");

/** Field key when the whole line is one printed label (bilingual "A / B" allowed). */
export function labelOf(t: string): string | null {
  const sq = squash(t);
  if (!sq || sq.length > 40) return null;
  let best = 0;
  let key: string | null = null;
  for (const part of [sq, ...sq.split("/").filter(Boolean)]) {
    for (const [k, alias] of ALIASES) {
      const r = part === alias ? 1.0 : alias.length >= 6 ? ratio(part, alias) : 0;
      if (r > best) { best = r; key = k; }
    }
  }
  return best >= 0.86 ? key : null;
}

function below(items: readonly Item[], i: number): number | null {
  const lab = box(items[i]!);
  if (lab === null) return i + 1 < items.length ? i + 1 : null;
  let best: number | null = null;
  let gapBest: number | null = null;
  items.forEach((it, j) => {
    const b = box(it);
    if (j === i || b === null || b.y0 < lab.y0 + 0.5 * lab.height) return;
    const gap = b.y0 - lab.y1;
    if (gap > 2.5 * Math.max(lab.height, b.height)) return;
    if (b.x1 < lab.x0 - lab.height || b.x0 > lab.x1 + 2 * lab.height) return;
    if (gapBest === null || gap < gapBest) { best = j; gapBest = gap; }
  });
  return best;
}

const EDGE = py("^[^\\w]+|[^\\w.]+$", "g");
function nameValue(s: string): string | null {
  const t = s.trim().replace(EDGE, "");
  const [value, reason] = checkName(t, 80, true);
  return value && !reason && [...value].length >= 2 && !labelOf(value) ? value : null;
}

const SEX_INLINE = py("\\b(?:SEX|KASARIAN|GENDER)\\s*[:/]?\\s*(MALE|FEMALE|M|F)\\b");
const FILIPINO_WORD = py("\\b(FILIPINO|PHL|PILIPINO)\\b");

/** Values under (or after) printed labels. */
export function labelled(items: readonly Item[], today: string = todayIso()): [Record<string, string>, Set<number>] {
  const out: Record<string, string> = {};
  const used = new Set<number>();
  items.forEach((it, i) => {
    const t = text(it);
    const m = search(SEX_INLINE, t.toUpperCase());
    if (m && !("sex" in out)) out.sex = m[1]![0] === "F" ? "F" : "M";
    let key = labelOf(t);
    let inline: string | null = null;
    if (!key && t.includes(":")) {
      const [head, , tail] = partition(t, ":");
      inline = tail;
      key = labelOf(head);
    }
    if (!key || key in out) return;
    let j: number | null;
    let valueText: string;
    if (inline && inline.trim()) {
      j = null;
      valueText = inline;
    } else {
      j = below(items, i);
      if (j === null || labelOf(text(items[j]!))) return;
      valueText = text(items[j]!);
    }
    let v: string | null;
    if (key === "surname" || key === "given_names" || key === "middle_name") v = nameValue(valueText);
    else if (key === "birth_date") v = birthDate([valueText], today);
    else if (key === "sex") {
      const sx = search(SEX, valueText) ?? fullmatch(/\s*([MF])\s*/u, valueText.toUpperCase());
      v = sx ? ("FB".includes(sx[1]![0]!.toUpperCase()) ? "F" : "M") : null;
    } else if (key === "nationality") v = search(FILIPINO_WORD, valueText.toUpperCase()) ? "FILIPINO" : null;
    else {
      const parts = [valueText];
      let k: number | null = j;
      while (k !== null && parts.length < 4) {
        k = below(items, k);
        if (k === null) break;
        const nxt = text(items[k]!);
        if (labelOf(nxt) || birthDate([nxt], today) || !addressLike(nxt, new Set())) break;
        parts.push(nxt);
      }
      const [value, reason] = checkAddress(rstripChars(parts.join(" "), " .,"));
      v = reason ? null : value;
    }
    if (v) {
      out[key] = v;
      if (j !== null) used.add(j);
    }
  });
  return [out, used];
}

const WORD_OK = py("[^\\W\\d_]{2,}(?:[-'’][^\\W\\d_]+)*|[^\\W\\d_]{1,3}\\.");

/** "GIVEN [MIDDLE] SURNAME" without a comma (Postal, SSS, PRC...): one clear candidate line only. */
export function givenFirst(texts: readonly string[], skip: ReadonlySet<string> = new Set()): Fields {
  const cands: string[][] = [];
  for (const raw of texts) {
    const t = raw.trim();
    const words = pySplit(t);
    if (skip.has(t) || !(words.length >= 2 && words.length <= 6) || words.filter((w) => [...w].length >= 3).length < 2
        || !words.every((w) => fullmatch(WORD_OK, w)) || search(HEADER_WORDS, t) || search(ADDRESS_WORDS, t)
        || places.count(t) || idType([t]) || labelOf(t) || search(SEX, t)) continue;
    if (nameValue(t) && t.toUpperCase() === t) cands.push(words);
  }
  if (cands.length !== 1) return {};
  const words = cands[0]!.map((w) => w.toUpperCase());
  const suffix: string[] = [];
  while (words.length > 2 && SUFFIXES.has(rstripChars(words[words.length - 1]!, "."))) suffix.unshift(words.pop()!);
  let k = words.length - 1;
  while (k > 1 && NAME_PARTICLES.has(words[k - 1]!)) k--;
  return { surname: greview(words.slice(k).join(" ")), given_names: greview([...words.slice(0, k), ...suffix].join(" "), "ambiguous_split") };
}

function nameLines(out: Fields, texts: readonly string[]): Set<string> {
  const names = (["surname", "given_names"] as const).filter((k) => out[k]?.value).map((k) => out[k]!.value!);
  return new Set(texts.filter((t) => names.length && names.every((n) => t.toUpperCase().includes(n))).map((t) => t.trim()));
}

const FILIPINO_ANY = py("\\bFILIPINO\\b", "i");

/** Suggestions for every value the reader finds. Keys missing: nothing found. */
export function read(rawItems: readonly Item[], today: string = todayIso()): Fields {
  const items = rawItems.filter((it) => text(it) && text(it).trim());
  const texts = items.map(text);
  const kind = idType(texts);
  const out: Fields = {};
  if (kind) out.id_type = greview(kind);
  const [byLabel, used] = labelled(items, today);
  const named = name(texts);
  let found = named[0];
  const nameLine = named[1];
  if (!Object.keys(found).length && (kind === null || GIVEN_FIRST.has(kind)) && !("surname" in byLabel || "given_names" in byLabel)) {
    found = givenFirst(texts);
  }
  Object.assign(out, found);
  for (const [key, v] of Object.entries(byLabel)) out[key] = greview(v);
  const dob = "birth_date" in out ? null : birthDate(texts, today);
  if (dob) out.birth_date = greview(dob);
  const sexes = new Set(texts.flatMap((t) => finditer(SEX, t).map((m) => m[1]!.toUpperCase())).map((s) => (s === "FEMALE" || s === "BABAE" ? "F" : "M")));
  if (sexes.size === 1 && !("sex" in out)) out.sex = greview([...sexes][0]!);
  if (!("nationality" in out) && texts.some((t) => search(FILIPINO_ANY, t))) out.nationality = greview("FILIPINO");
  if (!("nationality" in out) && texts.some((t) => fullmatch(/\s*PHL\s*/u, t))) out.nationality = greview("FILIPINO");
  const number = idNumber(texts, kind);
  if (number) out.id_number = greview(number);
  if (!("address" in out)) {
    const skip = new Set<string>([...(nameLine !== null ? [nameLine] : []), ...[...used].map((j) => texts[j]!), ...nameLines(out, texts)]);
    const addr = address(items, skip);
    if (addr) out.address = greview(addr);
  }
  return out;
}
