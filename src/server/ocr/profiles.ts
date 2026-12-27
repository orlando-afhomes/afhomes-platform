/**
 * Data-driven document profiles (port of salin/profiles.py). The profile JSON files under
 * ../profiles are read as data, shared with the Python engine. Profiles are always detected but
 * used for extraction only when their flag is enabled (SALIN_PROFILES; default: none).
 */
import nationalId from "./cards/national-id.json";
import driversLicense from "./cards/drivers-license.json";
import passport from "./cards/passport.json";
import { pattern } from "./fields";
import * as mrz from "./mrz";
import type { Field, Fields, Line } from "./types";
import { finditer, ratio, squeeze, stripAccents } from "./text";
import { casefold, review, splitName, validate, type FieldSpec } from "./validate";

const LABEL_RATIO = 0.84;

export function norm(s: string): string {
  let t = stripAccents(casefold(s));
  t = t.replace(/\s*[/|\\]\s*/gu, " / ");
  t = t.replace(/[^\p{L}\p{N}_/ ]/gu, " ");
  return squeeze(t);
}

export function enabledFlags(): Set<string> {
  return new Set((process.env.SALIN_PROFILES ?? "").split(",").map((f) => f.trim()).filter(Boolean));
}

type Spec = {
  id: string; revision: string; flag: string; document_name: string;
  detect: { headings: string[]; generic_headings?: string[]; exclude?: string[]; other_side?: string[]; markers?: string[];
    min_headings: number; min_labels: number; min_markers?: number; mrz?: string[] };
  layout: { value_position: string; x_tolerance: number; max_gap_lines: number; stop_labels?: string[] };
  thresholds: Record<string, number> & { default: number };
  fields: Record<string, FieldSpec>;
  not_on_card?: string[];
  on_other_side?: string[];
};

export type Status = "match" | "partial" | "other_side" | "excluded" | null;
export type Labelled = Map<number, string>;

function hasPhrase(text: string, phrases: readonly string[]): boolean {
  const t = ` ${norm(text)} `;
  return phrases.some((p) => t.includes(` ${p} `));
}

function fuzzyIn(phrase: string, texts: readonly string[]): boolean {
  for (const t of texts) {
    if (t.includes(phrase)) return true;
    if (Math.abs([...t].length - [...phrase].length) <= 6 && ratio(t, phrase) >= LABEL_RATIO) return true;
  }
  return false;
}

const overlapX = (a: NonNullable<Line["box"]>, b: NonNullable<Line["box"]>, tol: number) => a.x0 < b.x1 + tol && b.x0 < a.x1 + tol;

export class Profile {
  readonly id: string;
  readonly revision: string;
  readonly flag: string;
  private readonly headings: string[];
  private readonly genericHeadings: string[];
  private readonly exclude: string[];
  private readonly otherSide: string[];
  private readonly markers: string[];
  private readonly stops: string[];
  private readonly labels: Array<[string, string]>;

  constructor(readonly spec: Spec) {
    this.id = spec.id;
    this.revision = spec.revision;
    this.flag = spec.flag;
    if (spec.layout.value_position !== "below") throw new Error(`${this.id}: only value_position 'below' is implemented`);
    const d = spec.detect;
    this.headings = d.headings.map(norm);
    this.genericHeadings = (d.generic_headings ?? []).map(norm);
    this.exclude = (d.exclude ?? []).map(norm);
    this.otherSide = (d.other_side ?? []).map(norm);
    this.markers = (d.markers ?? []).map(norm);
    this.stops = (spec.layout.stop_labels ?? []).map(norm);
    this.labels = Object.entries(spec.fields).flatMap(([key, f]) => (f.labels ?? []).map((a) => [key, norm(a)] as [string, string]));
  }

  labelOf(text: string): string | null {
    const n = norm(text);
    if (!n || [...n].length > 60) return null;
    let best = 0;
    let keyBest: string | null = null;
    let tie = false;
    for (const [key, alias] of this.labels) {
      const r = ratio(n, alias);
      if (r > best + 1e-9) { best = r; keyBest = key; tie = false; }
      else if (Math.abs(r - best) <= 1e-9 && key !== keyBest) tie = true;
    }
    return best >= LABEL_RATIO && !tie ? keyBest : null;
  }

  detect(lines: readonly Line[]): [Status, Labelled] {
    const labelled: Labelled = new Map();
    lines.forEach((line, i) => {
      const key = this.labelOf(line.text);
      if (key) labelled.set(i, key);
    });
    const texts = lines.map((l) => norm(l.text));
    let header: string[];
    if (labelled.size && lines.every((l) => l.box)) {
      const top = Math.min(...[...labelled.keys()].map((i) => lines[i]!.box!.y0));
      header = texts.filter((_, i) => lines[i]!.box!.y1 <= top + 2);
    } else header = texts;
    if (this.exclude.some((x) => fuzzyIn(x, header))) return ["excluded", labelled];
    const heads = this.headings.filter((h) => fuzzyIn(h, header)).length;
    const generic = this.genericHeadings.filter((h) => fuzzyIn(h, header)).length;
    const distinct = new Set(labelled.values());
    const back = this.otherSide.filter((h) => fuzzyIn(h, texts)).length;
    const marks = this.markers.filter((h) => fuzzyIn(h, texts)).length;
    const d = this.spec.detect;
    const identified = heads >= d.min_headings || (this.markers.length > 0 && marks >= (d.min_markers ?? 99));
    const code = d.mrz ? mrz.find(lines) : null;
    if (code) return [d.mrz!.includes(code.state) ? "match" : "excluded", labelled];
    if (d.mrz) return [identified || distinct.size ? "partial" : null, labelled];
    if (identified && distinct.size >= d.min_labels) return ["match", labelled];
    if (back >= 2 && distinct.size < 2) return ["other_side", labelled];
    if (heads || generic || marks || distinct.size >= 2) return ["partial", labelled];
    return [null, labelled];
  }

  extract(lines: readonly Line[], labelled: Labelled, imageWidth: number, engine: string): Fields {
    const spec = this.spec;
    const lay = spec.layout;
    const threshold = spec.thresholds[engine] ?? spec.thresholds.default;
    const xtol = lay.x_tolerance * imageWidth;
    const byKey = new Map<string, number[]>();
    for (const [i, key] of labelled) byKey.set(key, [...(byKey.get(key) ?? []), i]);
    const stops = new Set(lines.map((l, i) => i).filter((i) => !labelled.has(i) && hasPhrase(lines[i]!.text, this.stops)));
    const bounds = new Set([...labelled.keys(), ...stops]);
    const boxOf = (i: number) => lines[i]!.box!;
    const out: Fields = {};
    for (const [key, fspec] of Object.entries(spec.fields)) {
      if (fspec.anywhere) { out[key] = this.anywhere(lines, fspec, bounds); continue; }
      if (fspec.in_row) { out[key] = this.rowValue(lines, key, fspec, byKey, stops, threshold); continue; }
      const idx = byKey.get(key);
      if (!idx) { out[key] = review(null, "not_found"); continue; }
      if (idx.length > 1) { out[key] = review(null, "conflict"); continue; }
      const lab = boxOf(idx[0]!);
      const nxt = [...bounds].filter((j) => boxOf(j).y0 > lab.y0 + lab.height * 0.5 && overlapX(boxOf(j), lab, xtol)).map((j) => boxOf(j).y0);
      const stop = nxt.length ? Math.min(...nxt) : Infinity;
      let cands = lines.filter((l, i) => !bounds.has(i) && l.box!.y0 >= lab.y0 + lab.height * 0.5 && l.box!.y0 < stop && Math.abs(l.box!.x0 - lab.x0) <= xtol);
      cands = [...cands].sort((a, b) => a.box!.y0 - b.box!.y0);
      if (cands.length && cands[0]!.box!.y0 - lab.y1 > lay.max_gap_lines * lab.height) cands = [];
      if (!cands.length) {
        out[key] = fspec.optional && stop !== Infinity ? { value: null, state: "absent", reason: "not_printed" } : review(null, "not_found");
        continue;
      }
      if (cands.length > (fspec.max_lines ?? 1)) { out[key] = review(null, "unexpected_extra_text"); continue; }
      const text = cands.map((l) => l.text).join(" ");
      const score = Math.min(...cands.map((l) => l.score));
      if (fspec.split === "surname_given_middle") { Object.assign(out, splitName(text, score, fspec, threshold)); continue; }
      const [value, reason] = validate(fspec, text);
      if (value === null) out[key] = review(null, reason ?? "");
      else if (reason) out[key] = review(value, reason);
      else if (score < threshold) out[key] = review(value, "low_confidence");
      else out[key] = { value, state: "prefill" };
    }
    for (const key of spec.not_on_card ?? []) out[key] = { value: null, state: "absent", reason: "not_printed" };
    for (const key of spec.on_other_side ?? []) out[key] = { value: null, state: "absent", reason: "other_side" };
    out.id_type = { value: spec.document_name, state: "prefill" };
    if (spec.detect.mrz) mrz.merge(out, mrz.find(lines));
    return out;
  }

  private anywhere(lines: readonly Line[], fspec: FieldSpec, bounds: ReadonlySet<number>): Field {
    const re = pattern(fspec.anywhere!);
    const hits = lines.flatMap((l, i) => (bounds.has(i) ? [] : finditer(re, l.text).map((m) => m[0])));
    if (hits.length !== 1) return review(null, hits.length ? "conflict" : "not_found");
    const [value, reason] = validate(fspec, hits[0]!);
    return reason || value === null ? review(value, reason ?? "") : { value, state: "prefill" };
  }

  private rowValue(lines: readonly Line[], key: string, fspec: FieldSpec, byKey: Map<string, number[]>, stops: Set<number>, threshold: number): Field {
    const aliases = (fspec.labels ?? []).map(norm);
    const own = byKey.get(key) ?? [];
    const rows = [...own, ...[...stops].filter((i) => hasPhrase(lines[i]!.text, aliases))];
    if (rows.length !== 1) return review(null, rows.length ? "conflict" : "not_found");
    const lab = lines[rows[0]!]!.box!;
    const gapMax = this.spec.layout.max_gap_lines * lab.height;
    const below = lines.filter((l, i) => !stops.has(i) && !own.includes(i) && l.box!.y0 >= lab.y1 - lab.height * 0.3 && l.box!.y0 - lab.y1 <= gapMax)
      .sort((a, b) => a.box!.y0 - b.box!.y0);
    if (!below.length) return review(null, "not_found");
    const first = below[0]!.box!;
    const band = below.filter((l) => Math.abs(l.box!.y0 - first.y0) < first.height * 0.6);
    const re = pattern(fspec.in_row!);
    const hits = band.flatMap((l) => finditer(re, l.text).map((m) => [m[0], l.score] as const));
    if (hits.length !== 1) return review(null, hits.length ? "unexpected_extra_text" : "not_found");
    const [value, reason] = validate(fspec, hits[0]![0]);
    if (value === null || reason) return review(value, reason ?? "");
    if (hits[0]![1] < threshold) return review(value, "low_confidence");
    return { value, state: "prefill" };
  }
}

/** Card profiles, in the engine's original order (passport, licence, National ID). */
export function load(): Profile[] {
  return [passport, driversLicense, nationalId].map((spec) => new Profile(spec as unknown as Spec));
}

export const REGISTRY: Profile[] = load();
