/**
 * Passport machine-readable zone, ICAO 9303 TD3 (port of salin/mrz.py). Birth date and passport
 * number are protected by check digits; names are cross-checked with the printed text.
 */
import type { Fields, Line } from "./types";
import { isAlnum, isAlpha, isoDate, partition, rstripChars, squeeze, stripAccents, today, validDate, ymd } from "./text";

const WEIGHTS = [7, 3, 1];
const LINE1 = /^(?:P[A-Z<]([A-Z<]{3})([A-Z<]*<[A-Z<]*))$/u;
const LINE2 = /^(?:([A-Z0-9<]{9})(\d)([A-Z<]{3})(\d{6})(\d)([MFX<])(\d{6})(\d)[A-Z0-9<]*)$/u;
const MIN_LEN = 30;
const DIGIT_POS = [9, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 24, 25, 26, 27, 43];
const NUMBER_FORMATS = ["LDDDDDDDL", "LLDDDDDDD"];
const FILLER_NOISE = /[A-Z]/u;

function translate(c: string, from: string, to: string): string {
  const i = from.indexOf(c);
  return i < 0 ? c : to[i]!;
}
const toDigit = (c: string) => translate(c, "ODQIL|ZSBG", "0001112586");
const toLetter = (c: string) => translate(c, "0125861", "OIZSBGI");
const isDigit1 = (c: string) => /^\p{Nd}$/u.test(c);

export function checkDigit(s: string): string | null {
  let total = 0;
  [...s].forEach((c, i) => {
    if (total < 0) return;
    let v: number;
    if (isDigit1(c)) v = Number(c);
    else if (c >= "A" && c <= "Z") v = c.charCodeAt(0) - 55;
    else if (c === "<") v = 0;
    else { total = -1; return; }
    total += v * WEIGHTS[i % 3]!;
  });
  return total < 0 ? null : String(total % 10);
}

function clean(text: string): string {
  const up = text.toUpperCase().replace(/[«‹〈＜]/gu, (c) => (c === "«" ? "<<" : "<"));
  return up.replace(/\s+/gu, "");
}

function birth(yymmdd: string): string | null {
  const now = ymd(today());
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  const dd = Number(yymmdd.slice(4));
  const year = 2000 + yy <= now.y ? 2000 + yy : 1900 + yy;
  return validDate(year, mm, dd) ? isoDate(year, mm, dd) : null;
}

export function looksLike(text: string): boolean {
  const t = [...clean(text)];
  const fillers = t.filter((c) => c === "<").length;
  return t.length >= MIN_LEN && fillers >= 2 && t.filter((c) => isAlnum(c) || c === "<").length >= 0.9 * t.length;
}

function digits(line2: string): string {
  const chars = [...line2];
  for (const i of DIGIT_POS) if (i < chars.length) chars[i] = toDigit(chars[i]!);
  return chars.join("");
}

function number(raw: string, check: string): [string | null, boolean] {
  const hits = new Set<string>();
  const rc = [...raw];
  for (const fmt of NUMBER_FORMATS) {
    const n = Math.min(rc.length, fmt.length);
    const s = rc.slice(0, n).map((c, i) => (fmt[i] === "D" ? toDigit(c) : toLetter(c)));
    const fits = s.every((c, i) => (fmt[i] === "D" ? /^\p{Nd}$/u.test(c) : isAlpha(c)));
    if (fits && checkDigit(s.join("")) === check) hits.add(s.join(""));
  }
  if (hits.size === 1) return [[...hits][0]!, true];
  return [rstripChars(raw, "<") || null, false];
}

export function fitsFormat(n: string | null | undefined): boolean {
  if (!n) return false;
  const c = [...n];
  return NUMBER_FORMATS.some((fmt) => c.length === 9 && c.every((ch, i) => (fmt[i] === "D" ? /^\p{Nd}$/u.test(ch) : isAlpha(ch))));
}

type Pair = {
  state: string; surname: string | null; given_names: string | null; noisy: boolean; truncated: boolean;
  birth_date: string | null; birth_ok: boolean; composite_ok: boolean; number: string | null; number_ok: boolean;
  sex: string | null; nationality: string;
};
export type MrzFound = Pair & {
  names: { surname: Set<string>; given_names: Set<string> };
  clean_names: { surname: Set<string>; given_names: Set<string> };
  birth_agree: number; number_agree: number;
  reads: { sex: (string | null)[]; nationality: string[] };
};

function* pairs(texts: string[]): Generator<Pair> {
  for (let i = 0; i < texts.length - 1; i++) {
    const t = texts[i]!;
    const m1 = LINE1.exec(t);
    let line2 = digits(texts[i + 1]!);
    if ([...line2].length >= 10) {
      const [n] = number(line2.slice(0, 9), line2[9]!);
      if (n && [...n].length === 9) line2 = n + line2.slice(9);
    }
    const m2 = LINE2.exec(line2);
    if (m1 && m2 && t.length >= MIN_LEN && line2.length >= MIN_LEN) {
      const names = m1[2]!;
      const [surname, sep, given] = partition(rstripChars(names, "<"), "<<");
      const [givenName, , tail] = partition(given, "<<");
      const b = birth(m2[4]!);
      const compositeOk = line2.length === 44 && checkDigit(line2.slice(0, 10) + line2.slice(13, 20) + line2.slice(21, 43)) === line2[43];
      yield {
        state: m1[1]!,
        surname: surname.replaceAll("<", " ").trim() || null,
        given_names: sep ? givenName.replaceAll("<", " ").trim() || null : null,
        noisy: FILLER_NOISE.test(tail) || /<[A-Z]$/u.test(rstripChars(names, "<")),
        truncated: t.length >= 44 && !names.endsWith("<"),
        birth_date: b, birth_ok: b !== null && checkDigit(m2[4]!) === m2[5], composite_ok: compositeOk,
        number: rstripChars(m2[1]!, "<") || null, number_ok: checkDigit(m2[1]!) === m2[2],
        sex: "MF".includes(m2[6]!) ? m2[6]! : null, nationality: m2[3]!,
      };
    }
  }
}

export function find(lines: readonly Line[]): MrzFound | null {
  const found = [...pairs(lines.map((l) => clean(l.text)))];
  if (!found.length) return null;
  const score = (f: Pair) => (f.birth_ok && f.composite_ok ? 2 : 0) + (f.birth_ok ? 1 : 0);
  let best = found[0]!;
  for (const f of found) if (score(f) > score(best)) best = f;
  const set = (xs: (string | null)[]) => new Set(xs.filter((x): x is string => !!x));
  const names = { surname: set(found.map((f) => f.surname)), given_names: set(found.map((f) => f.given_names)) };
  return {
    ...best,
    names,
    clean_names: { surname: names.surname, given_names: set(found.filter((f) => !f.noisy).map((f) => f.given_names)) },
    birth_agree: found.filter((f) => f.birth_ok && f.birth_date === best.birth_date).length,
    number_agree: found.filter((f) => f.number_ok && f.number === best.number).length,
    reads: { sex: found.map((f) => f.sex), nationality: found.map((f) => f.nationality) },
  };
}

/** A printed name the way the MRZ writes it: no accents, no punctuation, single spaces. */
export function fold(name: string): string {
  let s = stripAccents(name.toUpperCase());
  s = s.replace(/[.'’]/gu, "").replace(/[^A-Z]+/gu, " ");
  return squeeze(s);
}

export function merge(out: Fields, found: MrzFound | null): void {
  if (!found) {
    out.birth_date = { value: null, state: "review", reason: "not_found" };
    return;
  }
  for (const key of ["surname", "given_names"] as const) {
    const viz = out[key] ?? null;
    const code = found[key];
    const codes = found.names[key];
    const value = viz?.value ?? null;
    if (value && codes.size && (codes.has(fold(value)) || (found.truncated && fold(value).startsWith(code || "~")))) {
      if (viz?.state === "review" && (viz.reason === "low_confidence" || viz.reason === "name_spacing")) {
        out[key] = { value, state: "prefill" };
      }
      continue;
    }
    if (value && code) out[key] = { value, state: "review", reason: "conflict" };
    else if (code) {
      const cleanSet = found.clean_names[key];
      if (codes.size === 1 && cleanSet.size === 1) out[key] = { value: code, state: "review", reason: "mrz_only" };
      else out[key] = { value: null, state: "review", reason: codes.size > 1 ? "conflict" : "unclear_characters" };
    }
  }
  if (found.birth_ok && (found.composite_ok || found.birth_agree >= 2)) out.birth_date = { value: found.birth_date, state: "prefill" };
  else out.birth_date = { value: found.birth_date, state: "review", reason: "check_digit" };
  mergeNumber(out, found);
  mergeCode(out, "sex", found.reads.sex.filter((s): s is string => !!s));
  mergeCode(out, "nationality", found.reads.nationality.map((n) => (n === "PHL" ? "FILIPINO" : null)));
}

function mergeNumber(out: Fields, found: MrzFound): void {
  const viz = out.id_number?.value ?? null;
  const n = found.number;
  if (n && found.number_ok && (found.composite_ok || viz === n || found.number_agree >= 2)) out.id_number = { value: n, state: "prefill" };
  else if (n || viz) {
    const offer = [viz, n].find((x) => fitsFormat(x)) ?? null;
    out.id_number = { value: offer, state: "review", reason: "check_digit" };
  }
}

function mergeCode(out: Fields, key: string, reads: (string | null)[]): void {
  const viz = out[key];
  const votes = [...reads, ...(viz?.value ? [viz.value] : [])];
  const filled = votes.filter((v): v is string => !!v);
  const agreed = new Set(filled.filter((v) => votes.filter((x) => x === v).length >= 2));
  if (agreed.size === 1 && new Set(filled).size === 1) out[key] = { value: [...agreed][0]!, state: "prefill" };
  else if (filled.length) {
    const best = viz?.value || filled[0]!;
    out[key] = { value: best, state: "review", reason: new Set(filled).size > 1 ? "conflict" : "low_confidence" };
  }
}

