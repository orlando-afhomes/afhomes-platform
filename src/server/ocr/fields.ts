/** Field validators (port of salin/fields.py). They reject; they never repair OCR characters. */
import { anyChar, fullmatch, isAlpha, isDigitChar, isLowerChar, isoDate, py, search, squeeze, stripChars, today, validDate } from "./text";

export type Check = [string | null, string | null];

const MONTHS_FULL = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTHS_ABBR = MONTHS_FULL.map((m) => m.slice(0, 3));
const STRPTIME: Record<string, string> = {
  Y: "(?<Y>[0-9]{4})",
  m: "(?<m>1[0-2]|0[1-9]|[1-9])",
  d: "(?<d>3[01]|[12][0-9]|0[1-9]|[1-9]| [1-9])",
  B: `(?<B>${MONTHS_FULL.join("|")})`,
  b: `(?<b>${MONTHS_ABBR.join("|")})`,
};
export const DEFAULT_DATE_FORMATS = ["%Y-%m-%d", "%Y/%m/%d", "%B %d %Y", "%d %B %Y", "%b %d %Y", "%d %b %Y"];
const compiled = new Map<string, RegExp>();

/** datetime.strptime(s, fmt) for the directives the profiles use; null when it does not parse. */
function strptime(s: string, fmt: string): { y: number; m: number; d: number } | null {
  let re = compiled.get(fmt);
  if (!re) {
    let src = "";
    for (let i = 0; i < fmt.length; i++) {
      const c = fmt[i]!;
      if (c === "%") {
        const directive = STRPTIME[fmt[++i]!];
        if (!directive) throw new Error(`unsupported date directive in ${fmt}`);
        src += directive;
      } else if (/\s/u.test(c)) {
        src += "\\s+";
        while (i + 1 < fmt.length && /\s/u.test(fmt[i + 1]!)) i++;
      } else {
        src += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      }
    }
    re = new RegExp(`^(?:${src})$`, "iu");
    compiled.set(fmt, re);
  }
  const m = re.exec(s);
  if (!m?.groups) return null;
  const g = m.groups;
  const month = g.m ? Number(g.m) : g.B ? MONTHS_FULL.indexOf(g.B.toLowerCase()) + 1 : g.b ? MONTHS_ABBR.indexOf(g.b.toLowerCase()) + 1 : 1;
  const out = { y: Number(g.Y ?? 1900), m: month, d: Number((g.d ?? "1").trim()) };
  return validDate(out.y, out.m, out.d) ? out : null;
}

/** ISO date for an unambiguous, valid, past date; otherwise null. */
export function parseDate(s: string, formats: readonly string[] = DEFAULT_DATE_FORMATS, earliest = "1900-01-01"): string | null {
  const text = squeeze(s.replaceAll(",", " "));
  const now = today();
  for (const fmt of formats) {
    const d = strptime(text, fmt);
    if (!d) continue;
    const iso = isoDate(d.y, d.m, d.d);
    if (earliest <= iso && iso <= now) return iso;
  }
  return null;
}

const NAME_OK = py("^[^\\W\\d_]+(?:[ .\\-'’]+[^\\W\\d_]+)*\\.?$");
const DIGIT_RUN = py("\\d(?:[\\W_]*\\d){9,}");

export function checkName(s: string, maxLen = 80, expectUpper = false): Check {
  const text = squeeze(s).normalize("NFC");
  if (!text) return [null, "empty"];
  if ([...text].length > maxLen) return [null, "too_long"];
  if (anyChar(text, isDigitChar)) return [null, "unclear_characters"];
  if (!NAME_OK.test(text)) return [null, "unclear_characters"];
  if (expectUpper && anyChar(text, isLowerChar)) return [text, "mixed_case"];
  return [text, null];
}

export const SPACING_AMBIGUOUS = py("(?<![^\\W\\d_])(?:DE\\s+LA|DELA|DE\\s+LOS|DELOS|DE\\s+LAS|DELAS)(?![^\\W\\d_])", "i");

export function spacingAmbiguous(name: string): boolean {
  return search(SPACING_AMBIGUOUS, name) !== null;
}

export function checkCode(s: string, mapping: Record<string, string>): Check {
  const key = stripChars(squeeze(s).toUpperCase(), ".");
  return Object.hasOwn(mapping, key) ? [mapping[key]!, null] : [null, "unclear_characters"];
}

const patterns = new Map<string, RegExp>();
export function pattern(src: string): RegExp {
  let re = patterns.get(src);
  if (!re) {
    re = py(src);
    patterns.set(src, re);
  }
  return re;
}

export function checkIdNumber(s: string, src: string): Check {
  const value = squeeze(s).toUpperCase();
  return fullmatch(pattern(src), value) ? [value, null] : [null, "invalid_format"];
}

const ADDRESS_BAD = /[<>{}[\]|\\@#$%^*=+~`]/u;

export function checkAddress(s: string, maxLen = 200): Check {
  const text = squeeze(s).normalize("NFC");
  const n = [...text].length;
  if (!(n >= 4 && n <= maxLen) || !anyChar(text, isAlpha)) return [null, "invalid_format"];
  if (search(DIGIT_RUN, text)) return [null, "invalid_format"];
  if (ADDRESS_BAD.test(text)) return [null, "unclear_characters"];
  return [text, null];
}

export function checkDate(s: string, formats: readonly string[]): Check {
  const value = parseDate(s, formats);
  return value ? [value, null] : [null, "invalid_date"];
}
