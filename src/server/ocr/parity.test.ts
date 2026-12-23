// @vitest-environment node
/**
 * Replays every rule-function call recorded from the Python test suite
 * (scripts/record_python_cases.py -> fixtures/python-cases.json, fictional text only) and requires
 * the TypeScript port to return the same result and make the same in-place changes.
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as fields from "./fields";
import * as generic from "./generic";
import * as labels from "./labels";
import * as mrz from "./mrz";
import * as pipeline from "./pipeline";
import * as places from "./places";
import * as profiles from "./profiles";
import { setToday } from "./text";
import { Box, Line } from "./types";
import { splitName } from "./validate";

type Case = { fn: string; args: unknown[]; kwargs: Record<string, unknown>; result: unknown; mutated?: unknown };
const fixture = JSON.parse(readFileSync(new URL("./fixtures/python-cases.json", import.meta.url), "utf8")) as {
  today: string; env: Record<string, string>; cases: Case[];
};

/** Fixture encoding -> TS values. */
function decode(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("$line" in o) {
      const [text, score, box] = o.$line as [string, number, number[] | null];
      return new Line(text, score, box ? new Box(box[0]!, box[1]!, box[2]!, box[3]!) : null);
    }
    if ("$box" in o) { const b = o.$box as number[]; return new Box(b[0]!, b[1]!, b[2]!, b[3]!); }
    if ("$set" in o) return new Set((o.$set as unknown[]).map(decode));
    if ("$date" in o) return o.$date;
    if ("$inf" in o) return Infinity;
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, decode(x)]));
  }
  return v;
}

/** TS values -> fixture encoding (sets sorted, maps as objects, undefined keys dropped). */
function encode(v: unknown): unknown {
  if (v instanceof Line) return { $line: [v.text, v.score, v.box ? [v.box.x0, v.box.y0, v.box.x1, v.box.y1] : null] };
  if (v instanceof Box) return { $box: [v.x0, v.y0, v.x1, v.y1] };
  if (v instanceof Set) return { $set: [...v].map(encode).sort() };
  if (v instanceof Map) return Object.fromEntries([...v].map(([k, x]) => [String(k), encode(x)]));
  if (v === Infinity) return { $inf: 1 };
  if (Array.isArray(v)) return v.map(encode);
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, encode(x)]));
  }
  return v;
}

const profile = (id: unknown) => {
  const p = profiles.REGISTRY.find((x) => x.id === id);
  if (!p) throw new Error(`no profile ${String(id)}`);
  return p;
};
const toMap = (o: unknown) => new Map(Object.entries(o as Record<string, string>).map(([k, v]) => [Number(k), v]));

/** fn -> (decoded args, decoded kwargs) => result. Python keyword args are mapped to positions. */
// The fixture replays untyped JSON arguments into the typed rule functions.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const CALLS: Record<string, (a: any[], kw: Record<string, any>) => unknown> = {
  "fields.parse_date": (a) => fields.parseDate(a[0], a[1]),
  "fields.check_name": (a, kw) => fields.checkName(a[0], a[1] ?? 80, kw.expect_upper ?? a[2] ?? false),
  "fields.spacing_ambiguous": (a) => fields.spacingAmbiguous(a[0]),
  "fields.check_code": (a) => fields.checkCode(a[0], a[1]),
  "fields.check_id_number": (a) => fields.checkIdNumber(a[0], a[1]),
  "fields.check_address": (a) => fields.checkAddress(a[0]),
  "fields.check_date": (a) => fields.checkDate(a[0], a[1]),
  "mrz.check_digit": (a) => mrz.checkDigit(a[0]),
  "mrz.looks_like": (a) => mrz.looksLike(a[0]),
  "mrz.find": (a) => mrz.find(a[0]),
  "mrz.fold": (a) => mrz.fold(a[0]),
  "mrz.fits_format": (a) => mrz.fitsFormat(a[0]),
  "mrz.merge": (a) => mrz.merge(a[0], a[1]),
  "labels.parse": (a) => labels.parse(a[0]),
  "labels.label_keys": (a) => labels.labelKeys(a[0]),
  "labels.foreign_document": (a) => labels.foreignDocument(a[0]),
  "labels.clean": (a) => labels.clean(a[0], a[1]),
  "generic.read": (a) => generic.read(a[0], a[1] ?? undefined),
  "generic.id_type": (a) => generic.idType(a[0]),
  "generic.birth_date": (a) => generic.birthDate(a[0], a[1] ?? undefined),
  "generic.id_number": (a) => generic.idNumber(a[0], a[1]),
  "generic.name": (a) => generic.name(a[0]),
  "generic.address": (a, kw) => generic.address(a[0], new Set(kw.skip ?? a[1] ?? [])),
  "generic.labelled": (a) => generic.labelled(a[0], a[1] ?? undefined),
  "generic.given_first": (a) => generic.givenFirst(a[0], new Set(a[1] ?? [])),
  "generic.label_of": (a) => generic.labelOf(a[0]),
  "places.count": (a) => places.count(a[0]),
  "profiles.norm": (a) => profiles.norm(a[0]),
  "profiles._split_name": (a) => splitName(a[0], a[1], a[2], a[3]),
  "profile.detect": (a) => profile(a[0]).detect(a[1]),
  "profile.extract": (a) => profile(a[0]).extract(a[1], toMap(a[2]), a[3], a[4]),
  "profile.label_of": (a) => profile(a[0]).labelOf(a[1]),
  "pipeline.analyse": (a, kw) => pipeline.analyse(a[0], a[1], a[2], ("enabled" in kw ? kw.enabled : a[3]) ?? null),
  "pipeline._add_generic": (a) => pipeline.addGeneric(a[0], a[1]),
  "pipeline.combine": (a) => pipeline.combine(a[0], a[1]),
  "pipeline.readability": (a) => pipeline.readability(a[0]),
  "pipeline._turn_lines": (a) => pipeline.turnLines(a[0], a[1], a[2], a[3]),
  "pipeline._sideways": (a) => pipeline.sideways(a[0]),
  "pipeline._strength": (a) => pipeline.strength(a[0]),
  "pipeline._core_found": (a) => pipeline.coreFound(a[0]),
};

const groups = new Map<string, Case[]>();
for (const c of fixture.cases) groups.set(c.fn, [...(groups.get(c.fn) ?? []), c]);

describe("parity with the Python rules", () => {
  const saved = { ...process.env };
  beforeAll(() => {
    setToday(fixture.today);
    Object.assign(process.env, fixture.env);
  });
  afterAll(() => {
    setToday(null);
    process.env = saved;
  });

  for (const [fn, cases] of groups) {
    const call = CALLS[fn];
    if (!call) {
      it.todo(`${fn} (${cases.length} cases): not ported yet`);
      continue;
    }
    it(`${fn} (${cases.length} cases)`, () => {
      const failures: string[] = [];
      for (const c of cases) {
        const args = decode(c.args) as unknown[];
        const kwargs = decode(c.kwargs) as Record<string, unknown>;
        let got: unknown;
        try {
          got = encode(call(args, kwargs)) ?? null;
        } catch (e) {
          got = { $error: (e as Error).name };
        }
        const want = c.result;
        const mutOk = c.mutated === undefined || JSON.stringify(sortKeys(encode(args[0]))) === JSON.stringify(sortKeys(c.mutated));
        if (JSON.stringify(sortKeys(got)) !== JSON.stringify(sortKeys(want)) || !mutOk) {
          if (failures.length < 5) {
            failures.push(`args=${JSON.stringify(c.args).slice(0, 300)}\n  want=${JSON.stringify(want).slice(0, 400)}\n  got =${JSON.stringify(got).slice(0, 400)}`
              + (mutOk ? "" : `\n  want mutated=${JSON.stringify(c.mutated).slice(0, 400)}\n  got  mutated=${JSON.stringify(encode(args[0])).slice(0, 400)}`));
          } else failures.push("");
        }
      }
      expect(failures.length, `${failures.length}/${cases.length} differ:\n${failures.filter(Boolean).join("\n")}`).toBe(0);
    });
  }
});

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]));
  return v;
}
