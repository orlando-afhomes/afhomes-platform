/** Per-field validation and the "SURNAME, GIVEN MIDDLE" splitter (port of salin/profiles.py helpers). */
import { checkAddress, checkCode, checkDate, checkIdNumber, checkName, spacingAmbiguous, type Check } from "./fields";
import type { Field, Fields } from "./types";
import { countSub, pySplit, rstripChars } from "./text";

export type FieldSpec = {
  type: "name" | "date" | "address" | "code" | "id_number";
  labels?: string[];
  upper?: boolean;
  formats?: string[];
  map?: Record<string, string>;
  pattern?: string;
  max_lines?: number;
  optional?: boolean;
  split?: string;
  anywhere?: string;
  in_row?: string;
};

export const review = (value: string | null, reason: string): Field => ({ value, state: "review", reason });

export function validate(fspec: FieldSpec, text: string): Check {
  switch (fspec.type) {
    case "name": {
      const [value, reason] = checkName(text, 80, fspec.upper ?? false);
      if (value && !reason && spacingAmbiguous(value)) return [value, "name_spacing"];
      return [value, reason];
    }
    case "date": return checkDate(text, fspec.formats ?? []);
    case "address": return checkAddress(text);
    case "code": return checkCode(text, fspec.map ?? {});
    case "id_number": {
      // No check digit on these cards: a misread digit cannot be detected, so never autofill it.
      const [value, reason] = checkIdNumber(text, fspec.pattern ?? "");
      return [value, reason ?? "id_number_check"];
    }
    default: throw new Error("unknown field type");
  }
}

/** Filipino surname particles: a middle name may be "DELA CRUZ" or "DE LOS SANTOS". */
const PARTICLES = new Set(["de", "del", "dela", "delos", "delas", "la", "las", "los", "san", "santa", "santo",
  "sta", "sto", "di", "da", "van", "von", "y"]);

/** Python str.casefold() for the Latin text on IDs (ß folds to ss). */
export const casefold = (s: string): string => s.toLowerCase().replaceAll("ß", "ss");

export function splitName(text: string, score: number, fspec: FieldSpec, threshold: number): Fields {
  const keys = ["surname", "given_names", "middle_name"];
  if (countSub(text, ",") !== 1) return Object.fromEntries(keys.map((k) => [k, review(null, "unexpected_extra_text")]));
  const [sur, rest] = text.split(",").map((p) => p.trim()) as [string, string];
  const out: Fields = {};
  const [value, reason] = validate(fspec, sur);
  if (value === null || reason) out.surname = review(value, reason || "unclear_characters");
  else out.surname = score >= threshold ? { value, state: "prefill" } : review(value, "low_confidence");
  const words = pySplit(rest);
  if (!words.length) return { ...out, given_names: review(null, "not_found"), middle_name: review(null, "not_found") };
  let cut = words.length > 1 ? words.length - 1 : words.length;
  while (1 < cut && PARTICLES.has(rstripChars(casefold(words[cut - 1]!), "."))) cut--;
  for (const [key, part] of [["given_names", words.slice(0, cut)], ["middle_name", words.slice(cut)]] as const) {
    if (!part.length) {
      out[key] = review(null, "ambiguous_split");
      continue;
    }
    const [v, r] = validate(fspec, part.join(" "));
    out[key] = review(v, r || "ambiguous_split");
  }
  return out;
}
