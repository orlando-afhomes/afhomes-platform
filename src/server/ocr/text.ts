/**
 * Python-compatible text helpers. The rules were written against Python's `re` and `str`, whose
 * \b, \w and \d are Unicode-aware; JavaScript's are ASCII-only even with the u flag (a boundary
 * would appear inside "PEÑA"). `py()` rewrites those escapes so patterns behave as in Python.
 */

const W = "\\p{L}\\p{N}_";

/**
 * Compile a Python-style pattern. Outside character classes: \b, \B, \w, \W, \d, \D become Unicode
 * versions. Inside classes: \w and \d expand; the class forms [^\W\d_] (letters) and [\W_]
 * (neither letter nor number) are rewritten whole, as they appear in the Python source.
 */
export function py(source: string, flags = ""): RegExp {
  const s = source.replaceAll("[^\\W\\d_]", "\\p{L}").replaceAll("[\\W_]", "[^\\p{L}\\p{N}]");
  let out = "";
  let inClass = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "\\" && i + 1 < s.length) {
      const n = s[i + 1]!;
      i++;
      if (!inClass) {
        if (n === "b") out += `(?:(?<=[${W}])(?![${W}])|(?<![${W}])(?=[${W}]))`;
        else if (n === "B") out += `(?:(?<=[${W}])(?=[${W}])|(?<![${W}])(?![${W}]))`;
        else if (n === "w") out += `[${W}]`;
        else if (n === "W") out += `[^${W}]`;
        else if (n === "d") out += "\\p{Nd}";
        else if (n === "D") out += "\\P{Nd}";
        else out += "\\" + n;
      } else {
        if (n === "w") out += W;
        else if (n === "d") out += "\\p{Nd}";
        else if (n === "W" || n === "D") throw new Error(`unsupported class escape \\${n} in ${source}`);
        else out += "\\" + n;
      }
      continue;
    }
    if (c === "[" && !inClass) inClass = true;
    else if (c === "]" && inClass && !out.endsWith("[") && !out.endsWith("[^")) inClass = false;
    out += c;
  }
  return new RegExp(out, flags.includes("u") ? flags : flags + "u");
}

/** re.fullmatch */
export function fullmatch(re: RegExp, s: string): RegExpExecArray | null {
  const anchored = new RegExp(`^(?:${re.source})$`, re.flags.replace("g", ""));
  return anchored.exec(s);
}

/** re.search (first match anywhere) */
export function search(re: RegExp, s: string): RegExpExecArray | null {
  return new RegExp(re.source, re.flags.replace("g", "")).exec(s);
}

/** re.finditer */
export function finditer(re: RegExp, s: string): RegExpExecArray[] {
  return [...s.matchAll(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g"))];
}

/** re.findall count (number of non-overlapping matches) */
export function countMatches(re: RegExp, s: string): number {
  return finditer(re, s).length;
}

/** str.split() with no argument */
export function pySplit(s: string): string[] {
  const t = s.trim();
  return t ? t.split(/\s+/u) : [];
}

/** " ".join(s.split()) */
export function squeeze(s: string): string {
  return pySplit(s).join(" ");
}

export const isAlpha = (c: string): boolean => /^\p{L}+$/u.test(c);
export const isDigit = (c: string): boolean => /^\p{Nd}+$/u.test(c);
export const isAlnum = (c: string): boolean => /^[\p{L}\p{N}]+$/u.test(c);
export const anyChar = (s: string, test: (c: string) => boolean): boolean => [...s].some(test);
export const countChars = (s: string, test: (c: string) => boolean): number => [...s].filter(test).length;
/** str.islower() for one character: a cased letter that is lower case. */
export const isLowerChar = (c: string): boolean => c !== c.toUpperCase() && c === c.toLowerCase();
/** str.isdigit() (Python also counts superscripts; ID text never relies on them). */
export const isDigitChar = (c: string): boolean => /^\p{Nd}$/u.test(c) || /^[²³¹]$/u.test(c);

/** unicodedata.normalize("NFKD") then drop combining marks. */
export function stripAccents(s: string): string {
  return s.normalize("NFKD").replace(/\p{M}/gu, "");
}

/** str.rstrip(chars) / lstrip / strip with an explicit character set. */
export function rstripChars(s: string, chars: string): string {
  let end = s.length;
  while (end > 0 && chars.includes(s[end - 1]!)) end--;
  return s.slice(0, end);
}
export function lstripChars(s: string, chars: string): string {
  let start = 0;
  while (start < s.length && chars.includes(s[start]!)) start++;
  return s.slice(start);
}
export function stripChars(s: string, chars: string): string {
  return lstripChars(rstripChars(s, chars), chars);
}

/** str.partition */
export function partition(s: string, sep: string): [string, string, string] {
  const i = s.indexOf(sep);
  return i < 0 ? [s, "", ""] : [s.slice(0, i), sep, s.slice(i + sep.length)];
}

/** str.count(sub) for non-overlapping occurrences. */
export function countSub(s: string, sub: string): number {
  let n = 0;
  for (let i = s.indexOf(sub); i >= 0; i = s.indexOf(sub, i + sub.length)) n++;
  return n;
}

/**
 * difflib.SequenceMatcher(None, a, b).ratio(), ported exactly (including the autojunk rule for
 * sequences of 200+ items). Works on code points, as Python strings do.
 */
export function ratio(aStr: string, bStr: string): number {
  const a = [...aStr];
  const b = [...bStr];
  const la = a.length;
  const lb = b.length;
  if (la + lb === 0) return 1.0;
  const b2j = new Map<string, number[]>();
  b.forEach((ch, i) => {
    const list = b2j.get(ch);
    if (list) list.push(i);
    else b2j.set(ch, [i]);
  });
  if (lb >= 200) {
    const ntest = Math.floor(lb / 100) + 1;
    for (const [ch, idxs] of [...b2j]) if (idxs.length > ntest) b2j.delete(ch);
  }
  const longest = (alo: number, ahi: number, blo: number, bhi: number): [number, number, number] => {
    let besti = alo;
    let bestj = blo;
    let bestsize = 0;
    let j2len = new Map<number, number>();
    for (let i = alo; i < ahi; i++) {
      const next = new Map<number, number>();
      for (const j of b2j.get(a[i]!) ?? []) {
        if (j < blo) continue;
        if (j >= bhi) break;
        const k = (j2len.get(j - 1) ?? 0) + 1;
        next.set(j, k);
        if (k > bestsize) {
          besti = i - k + 1;
          bestj = j - k + 1;
          bestsize = k;
        }
      }
      j2len = next;
    }
    // CPython then extends the match over equal neighbours that are not junk. isjunk is None, so
    // nothing is junk: this only matters when autojunk dropped popular items from b2j.
    while (besti > alo && bestj > blo && a[besti - 1] === b[bestj - 1]) { besti--; bestj--; bestsize++; }
    while (besti + bestsize < ahi && bestj + bestsize < bhi && a[besti + bestsize] === b[bestj + bestsize]) bestsize++;
    return [besti, bestj, bestsize];
  };
  let matches = 0;
  const queue: Array<[number, number, number, number]> = [[0, la, 0, lb]];
  while (queue.length) {
    const [alo, ahi, blo, bhi] = queue.pop()!;
    const [i, j, k] = longest(alo, ahi, blo, bhi);
    if (k) {
      matches += k;
      if (alo < i && blo < j) queue.push([alo, i, blo, j]);
      if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi]);
    }
  }
  return (2.0 * matches) / (la + lb);
}

/** Local calendar date as YYYY-MM-DD (Python's date.today()); tests can pin it. */
let pinnedToday: string | null = null;
export function setToday(iso: string | null): void {
  pinnedToday = iso;
}
export function today(): string {
  if (pinnedToday) return pinnedToday;
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export type YMD = { y: number; m: number; d: number };
export function ymd(iso: string): YMD {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return { y, m, d };
}
/** datetime.date(y, m, d) validity (years 1-9999). */
export function validDate(y: number, m: number, d: number): boolean {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (y < 1 || y > 9999 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(2000, m, 0)).getUTCDate() - (m === 2 && !isLeap(y) ? 1 : 0);
}
function isLeap(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}
export function isoDate(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
