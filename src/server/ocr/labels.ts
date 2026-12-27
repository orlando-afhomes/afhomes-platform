/**
 * Generic label matcher, "label_demo" (port of salin/labels.py). Text that is itself a field label
 * is never a value, and a line holding several labels cannot fill any of them.
 */
import { parseDate } from "./fields";
import type { Fields } from "./types";
import { anyChar, isAlpha, py, search, squeeze } from "./text";

export const LABELS: ReadonlyArray<[string, string]> = [
  ["surname", "last\\s*name|surname|family name|apelyido"],
  ["given_names", "given\\s*names?|first\\s*names?|mga pangalan|pangalan"],
  ["middle_name", "middle\\s*name|gitnang pangalan|gitnang apelyido"],
  ["birth_date", "date of birth|birth\\s*date|dob|petsa ng kapanganakan"],
  ["address", "(?:present |home |residential )?address|tirahan"],
];

function makePattern(label: string): RegExp {
  const part = `(?:${label})`;
  return py(`^${part}(?:\\s*/\\s*${part})?(?=[:.\\s-]|$)\\s*[:.\\-]?\\s*(.*)$`, "i");
}

const PATTERNS = LABELS.map(([key, label]) => [key, makePattern(label)] as const);
const LABEL_SEARCH = LABELS.map(([key, label]) => [key, py(`\\b(?:${label})\\b`, "gi")] as const);
const STOP = py("\\b(?:expiry|expir(?:ation|es)|sex|gender|nationality|citizenship|blood|height|weight|signature|license|licence|passport|valid|issued?|place of birth|civil status|psn|pcn|id|tin|sss|number|philsys|card|code|emergency|contact|phone)\\b", "i");
const PREFILL_SCORE = 80;
const ANY_LABEL = py(`\\b(?:${LABELS.map(([, l]) => l).join("|")})\\b`, "i");
const FOREIGN_MARKERS = py(
  "\\b(?:driver'?s?|licen[cs]e|expiration|expiry|blood\\s*type|dl\\s*codes?|agency\\s*code|" +
  "restrictions?|conditions|eyes?\\s*colou?r|passport|crn|umid|sss|gsis|prc|tin|" +
  "land\\s*transportation)\\b", "i");
const ID_RUN = py("\\d(?:[\\W_]*\\d){6}");

export function labelKeys(line: string): Set<string> {
  const spans: Array<[number, number, string]> = [];
  for (const [key, p] of LABEL_SEARCH) for (const m of line.matchAll(p)) spans.push([m.index, m.index + m[0].length, key]);
  spans.sort((a, b) => a[0] - b[0] || b[1] - b[0] - (a[1] - a[0]));
  const keys = new Set<string>();
  let end = -1;
  for (const [start, stop, key] of spans) {
    if (start >= end) {
      keys.add(key);
      end = stop;
    }
  }
  return keys;
}

export function foreignDocument(texts: Iterable<string>): boolean {
  for (const t of texts) if (search(FOREIGN_MARKERS, t)) return true;
  return false;
}

export function clean(key: string, s: string | null | undefined): string | null {
  if (!s || search(STOP, s) || s.includes(":") || search(ANY_LABEL, s)) return null;
  if (key === "birth_date") return parseDate(s);
  if (search(ID_RUN, s)) return null;
  const n = [...s].length;
  if (key === "address") {
    if (n >= 4 && n <= 150 && anyChar(s, isAlpha)) return s;
  } else if (n <= 80 && anyChar(s, isAlpha) && [...s].every((c) => isAlpha(c) || " .-'’".includes(c))) {
    return s;
  }
  return null;
}

export type LabelResult = { fields: Fields; mode: "label_demo"; verification: "not_performed" };

export function parse(lines: Iterable<readonly [string, number]>): LabelResult {
  const choices = new Map<string, Array<[string | null, number]>>(LABELS.map(([k]) => [k, []]));
  let pending: [string, number] | null = null;
  for (const [raw, score] of lines) {
    const line = squeeze(raw.normalize("NFC"));
    if (!line) continue;
    const keys = labelKeys(line);
    if (keys.size > 1) {
      for (const k of keys) choices.get(k)!.push([null, score]);
      pending = null;
      continue;
    }
    let matched = false;
    for (const [key, pattern] of PATTERNS) {
      const m = pattern.exec(line);
      if (m) {
        matched = true;
        pending = null;
        const tail = m[1] ?? "";
        if (!tail) pending = [key, score];
        else choices.get(key)!.push([clean(key, tail), score]);
        break;
      }
    }
    if (!matched && pending) {
      const [key, prev] = pending;
      choices.get(key)!.push([clean(key, line), Math.min(score, prev)]);
      pending = null;
    }
  }
  const fields: Fields = {};
  for (const [key, found] of choices) {
    if (!found.length) continue;
    const values = new Set(found.map(([v]) => v));
    if (values.has(null) || values.size !== 1) {
      fields[key] = { value: null, state: "review" };
      continue;
    }
    const score = Math.min(...found.map(([, s]) => s));
    fields[key] = { value: found[0]![0], state: score >= PREFILL_SCORE ? "prefill" : "review" };
  }
  return { fields, mode: "label_demo", verification: "not_performed" };
}
