/**
 * Scan orchestration (port of salin/pipeline.py, Tesseract-only path):
 * decode -> quality hints -> OCR -> orientation retry -> profile or labels -> second look ->
 * boosted fallback -> readability. Returns structured suggestions only; raw OCR text, images and
 * coordinates stay internal. OCR output is never identity verification.
 */
import { dropFalseBlur } from "./blur-check";
import { cropCard, findCard, frameBox, type Quad } from "./crop";
import * as engine from "./engine";
import * as generic from "./generic";
import { assess, autocontrast, decode, Gray, MAX_PIXELS, MIN_WIDTH, upscale } from "./image";
import * as labels from "./labels";
import { addLtoRow } from "./lto-row";
import { addCardNumber, fillGaps, fixPostal, needsSecondRead } from "./card-number";
import { layoutLogEnabled, maskLine } from "./layout-log";
import * as mrz from "./mrz";
import { doubtPostal, readPostalAddress, readPostalName, readPostalNumber } from "./postal-card";
import * as profiles from "./profiles";
import { Box, Line, type Field, type Fields } from "./types";

export const ROTATE_MIN_CONF = 0.5;
export const SECOND_PSM = 6;
const DOWNGRADE: Record<string, string> = { match: "profile_not_enabled", excluded: "generic_read" };
const RANK: Record<string, number> = { match: 0, other_side: 1, partial: 2, excluded: 3 };
export const CORE = ["surname", "given_names", "birth_date", "id_number", "address"] as const;

export type Result = {
  mode: string;
  fields: Fields;
  profile?: { id: string; revision: string; detected: string; enabled: boolean };
  verification?: "not_performed";
  quality?: string[];
  rotated?: number;
  frame?: { box: number[]; turn: number };
  readability?: { level: string; reasons: string[] };
  fallback?: boolean;
};

/** The OCR engine the pipeline drives (engine.ts; tests can pass a fake). */
export type Engine = {
  NAME: string;
  readLines(image: Gray, psm?: number): Promise<Line[]>;
  readMrz?(image: Gray): Promise<string[]>;
  orientation?(image: Gray): Promise<[number, number]>;
  /** Text lines of a small strip, read with the given language data. */
  readStrip?(image: Gray, lang: "eng" | "spa"): Promise<Line[]>;
};

export const tesseract: Engine = {
  NAME: engine.NAME,
  readLines: (image, psm) => engine.readLines(image, psm),
  readMrz: engine.readMrz,
  orientation: engine.orientation,
  readStrip: (image, lang) => engine.readLines(image, SECOND_PSM, lang),
};

export function analyse(lines: readonly Line[], width: number, engineName: string, enabled: Iterable<string> | null = null): Result {
  const on = enabled === null ? profiles.enabledFlags() : new Set(enabled);
  const found: Array<[profiles.Profile, profiles.Status, profiles.Labelled]> = [];
  for (const prof of profiles.REGISTRY) {
    const [status, labelled] = prof.detect(lines);
    if (status) found.push([prof, status, labelled]);
  }
  for (const [prof, status, labelled] of found) {
    if (status === "match" && on.has(prof.flag)) {
      const result: Result = {
        mode: "profile",
        profile: { id: prof.id, revision: prof.revision, detected: status, enabled: true },
        fields: prof.extract(lines, labelled, width, engineName),
      };
      addGeneric(result, lines);
      return result;
    }
  }
  const result: Result = labels.parse(lines.map((l) => [l.text, l.score] as const));
  if (found.length) {
    let [prof, status] = found[0]!;
    for (const f of found) if (RANK[f[1]!]! < RANK[status!]!) [prof, status] = f;
    for (const f of Object.values(result.fields)) {
      if (f.state === "prefill") { f.state = "review"; f.reason = DOWNGRADE[status!] ?? "layout_uncertain"; }
    }
    result.profile = { id: prof.id, revision: prof.revision, detected: status!, enabled: on.has(prof.flag) };
    addGeneric(result, lines);
    return result;
  }
  if (labels.foreignDocument(lines.map((l) => l.text))) {
    for (const f of Object.values(result.fields)) {
      if (f.state === "prefill") f.state = "review";
      f.reason = "generic_read";
    }
  }
  addGeneric(result, lines);
  return result;
}

const LEADING_NONWORD = /^[^\p{L}\p{N}_]+/u;

/** Any other ID: the format reader fills the gaps the label reader left, always as "check this". */
export function addGeneric(result: Result, lines: readonly Line[]): void {
  for (const [key, f] of Object.entries(generic.read(lines))) {
    const cur: Partial<Field> = result.fields[key] ?? {};
    if (cur.state === "prefill" || cur.state === "absent") continue;
    if (result.mode === "profile" && !cur.value && !(cur.reason === undefined || cur.reason === null || cur.reason === "not_found")) continue;
    const mine = (cur.value || "").replace(LEADING_NONWORD, "");
    if (!mine || (key === "address" && f.value !== mine && f.value!.includes(mine))) result.fields[key] = f;
  }
}

export type Strength = [boolean, number, number, number];

export function strength(result: Result): Strength {
  const fs = Object.values(result.fields);
  const found = fs.filter((f) => f.value && f.reason !== "generic_read").length;
  const genericFound = fs.filter((f) => f.reason === "generic_read" && f.value).length;
  return [result.mode === "profile", found + genericFound, found, fs.length];
}

/** Python tuple comparison for the orientation keys: (strength..., mean score). */
function greater(a: readonly (number | boolean)[], b: readonly (number | boolean)[]): boolean {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = Number(a[i] ?? -Infinity);
    const y = Number(b[i] ?? -Infinity);
    if (x !== y) return x > y;
  }
  return false;
}

/** Lines of a photo as they sit once turned clockwise by angle (only for engines that upright text). */
export function turnLines(lines: readonly Line[], angle: number, width: number, height: number): Line[] {
  const out: Line[] = [];
  for (const l of lines) {
    if (!l.box || l.score <= 0) continue;
    const b = l.box;
    const nb = angle === 90 ? new Box(height - b.y1, b.x0, height - b.y0, b.x1)
      : angle === 180 ? new Box(width - b.x1, height - b.y1, width - b.x0, height - b.y0)
        : new Box(b.y0, width - b.x1, b.y1, width - b.x0);
    out.push(new Line(l.text, l.score, nb));
  }
  return out;
}

/** OCR lines plus a focused re-read of any passport code-line strip; re-read lines are added, not swapped in. */
export async function read(eng: Engine, image: Gray, given?: Line[], psm?: number): Promise<Line[]> {
  const lines = given ?? (await eng.readLines(image, psm));
  const band = lines.filter((l) => l.box && mrz.looksLike(l.text));
  if (!band.length || !eng.readMrz) return lines;
  const pad = Math.max(...band.map((l) => l.box!.height));
  const box = new Box(
    Math.max(0, Math.min(...band.map((l) => l.box!.x0)) - pad), Math.max(0, Math.min(...band.map((l) => l.box!.y0)) - pad),
    Math.min(image.width, Math.max(...band.map((l) => l.box!.x1)) + pad), Math.min(image.height, Math.max(...band.map((l) => l.box!.y1)) + pad));
  const texts = await eng.readMrz(image.crop(box.x0, box.y0, box.x1, box.y1));
  return [...lines, ...texts.map((t) => new Line(t, 0.0, box))];
}

/** ID numbers are returned (owner decision, 16 December 2026) unless SALIN_ID_NUMBERS=off. */
export function idNumbersEnabled(): boolean {
  return !["off", "0", "no", "false"].includes((process.env.SALIN_ID_NUMBERS ?? "on").trim().toLowerCase());
}

/** Re-read with psm 6 and offer values for empty profile fields as review-only suggestions. */
async function secondLook(result: Result, image: Gray, eng: Engine, psm: number, enabled: Iterable<string> | null): Promise<void> {
  if (result.mode !== "profile") return;
  const gaps = Object.entries(result.fields).filter(([, f]) => f.state === "review" && !f.value).map(([k]) => k);
  if (!gaps.length) return;
  const alt = analyse(await eng.readLines(image, psm), image.width, eng.NAME, enabled);
  if (alt.mode !== "profile" || alt.profile!.id !== result.profile!.id) return;
  for (const key of gaps) {
    const value = alt.fields[key]?.value;
    if (value) result.fields[key] = { value, state: "review", reason: "second_reading" };
  }
}

/** Most text boxes taller than wide: the card is turned 90 degrees. */
export function sideways(lines: readonly Line[]): boolean {
  const boxes = lines.filter((l) => l.box && l.text.trim().length >= 4).map((l) => l.box!);
  return boxes.length >= 2 && boxes.filter((b) => b.height > 1.5 * b.width).length > boxes.length / 2;
}

const meanScore = (lines: readonly Line[]) => (lines.length ? lines.reduce((s, l) => s + l.score, 0) / lines.length : 0);

/**
 * `probe`: a live camera frame's quick read (scanAll and scan only). It skips the Tesseract OSD
 * orientation call (the cheap sideways test stays) and the boosted fallback re-scan. OSD runs when few
 * labelled fields were found; it changed nothing on the upright samples. A card turned in the frame
 * does need it, so only a full read reads such a card.
 */
export type ScanOptions = { enabled?: Iterable<string> | null; orient?: boolean; second?: number | null; probe?: boolean };

export async function scanImage(input: Gray, eng: Engine = tesseract, opts: ScanOptions = {}): Promise<Result> {
  const enabled = opts.enabled ?? null;
  const orient = opts.orient ?? true;
  let gray = input;
  const flags = await dropFalseBlur(gray, (await assess(gray))[1]);
  const lines = await read(eng, gray);
  let result = analyse(lines, gray.width, eng.NAME, enabled);
  let usedLines = lines;
  let rotated = 0;
  let bestKey: (number | boolean)[] = [...strength(result), meanScore(lines)];
  const isSideways = sideways(lines);
  if (orient && (isSideways || strength(result)[2] < 2)) {
    let angles: number[] = [];
    if (isSideways) {
      angles = [90, 270];
      const s = strength(result);
      bestKey = [s[0], s[1] - 0.5, s[2], s[3], -1.0]; // a sideways reading loses ties
    } else if (eng.orientation) {
      const [angle, conf] = await eng.orientation(gray);
      if (angle && conf >= ROTATE_MIN_CONF) angles = [angle];
    }
    let chosen: Gray | null = null;
    for (const angle of angles) {
      const turned = gray.turn(angle); // OSD "Rotate" is clockwise
      const altLines = await read(eng, turned);
      const alt = analyse(altLines, turned.width, eng.NAME, enabled);
      const key = [...strength(alt), meanScore(altLines)];
      if (greater(key, bestKey)) {
        result = alt;
        usedLines = altLines;
        rotated = angle;
        bestKey = key;
        chosen = turned;
      }
    }
    if (rotated && chosen) gray = chosen;
  }
  const second = opts.second === undefined ? (eng.NAME === engine.NAME ? SECOND_PSM : null) : opts.second;
  if (second && eng.NAME === engine.NAME) await secondLook(result, gray, eng, second, enabled);
  addLtoRow(result.fields, usedLines);
  addCardNumber(result.fields, usedLines);
  // A main detail is missing on an upright card: read once more in the other page mode. Never on a probe read (no OSD).
  if (second && eng.NAME === engine.NAME && eng.orientation && !rotated && result.mode !== "profile" && needsSecondRead(result.fields)) {
    const again = await eng.readLines(gray, second);
    const alt = analyse(again, gray.width, eng.NAME, enabled);
    addLtoRow(alt.fields, again);
    addCardNumber(alt.fields, again);
    if (alt.mode !== "profile") fillGaps(result.fields, alt.fields);
  }
  // The Postal ID's number sits under the portrait and its name on a dark band's edge: they are read again on their own.
  if (eng.readStrip && result.fields.id_type?.value === "Postal ID") {
    try {
      await readPostalName(result.fields, gray, usedLines, eng.readStrip);
      fixPostal(result.fields);
      await Promise.all([
        readPostalAddress(result.fields, gray, usedLines, eng.readStrip),
        idNumbersEnabled() ? readPostalNumber(result.fields, gray, usedLines, eng.readStrip, !eng.orientation) : null,
      ]);
    } catch (error) {
      // The page read stands without them, but nothing has confirmed its name and number: they are only offered.
      console.error(JSON.stringify({ event: "ocr_strip_failed", error: error instanceof Error ? error.name : "unknown" }));
      doubtPostal(result.fields);
    }
  }
  if (layoutLogEnabled()) {
    console.info(JSON.stringify({ event: "ocr_layout", idType: result.fields.id_type?.value ?? null, lines: usedLines.map((line) => maskLine(line.text)) }));
  }
  if (!idNumbersEnabled()) delete result.fields.id_number;
  result.verification = "not_performed";
  result.quality = flags;
  if (rotated) result.rotated = rotated;
  return result;
}

const found = (r: Result) => Object.values(r.fields).filter((f) => f.value).length;

/** Two readings of one photo: a profile reading stays the base, else the stronger; gaps filled as review. */
export function combine(first: Result, second: Result): Result {
  const [base, other] = first.mode === "profile" || (second.mode !== "profile" && found(first) > found(second)) ? [first, second] : [second, first];
  const out: Result = { ...base, fields: Object.fromEntries(Object.entries(base.fields).map(([k, f]) => [k, { ...f }])) };
  for (const [key, f] of Object.entries(other.fields)) {
    const mine = out.fields[key];
    if (f.value && !String(f.value).includes("�") && !mine?.value && mine?.state !== "absent") {
      const moved = { ...f };
      if (moved.state === "prefill") { moved.state = "review"; moved.reason = "second_reading"; }
      out.fields[key] = moved;
    }
  }
  return out;
}

export function coreFound(result: Result): number {
  return CORE.filter((k) => result.fields[k]?.value).length;
}

/** How well the photo read, for the page's guidance. */
export function readability(result: Result): { level: string; reasons: string[] } {
  const core = coreFound(result);
  const anything = core > 0 || Object.values(result.fields).some((f) => f.value);
  const level = core >= 3 ? "good" : anything ? "partial" : "poor";
  const order = ["blur", "glare", "dark", "low_contrast", "low_resolution"];
  const reasons = order.filter((q) => (result.quality ?? []).includes(q));
  const box = result.frame?.box;
  if (box && (box[2]! - box[0]!) * (box[3]! - box[1]!) < 0.2 && !reasons.includes("low_resolution")) reasons.push("card_small");
  if (level === "poor" && !anything && !reasons.length) reasons.push("no_text");
  return { level, reasons };
}

/** The card's corners, or null; a crop failure never fails the scan. */
function findFrame(gray: Gray): Quad | null {
  try { return findCard(gray); } catch { return null; }
}

/** Whether upscale() keeps the picture within the size a photo may have; a very narrow strip would grow past it. */
function canEnlarge(gray: Gray): boolean {
  const scale = Math.max(1, MIN_WIDTH / gray.width);
  return gray.width * scale * gray.height * scale <= MAX_PIXELS;
}

/** Long side over short side of a crop that can be an ID card (1.59) or a passport page (1.42), with room for tilt. */
const CARD_SHAPE = [1.32, 1.9] as const;

/**
 * Auto-crop the card, Tesseract on it, then a boosted re-read when fewer than two main details came
 * back. A crop that is not card-shaped is not used, and one that reads poorly is checked against the
 * whole photo: the outline found may be a panel or the portrait, not the card. result.frame tells the page how to show the photo cropped and upright: the card's bounding
 * box as fractions of the photo and the clockwise turn in degrees. No pixels are returned.
 */
export async function scanAll(gray: Gray, enabled: Iterable<string> | null = null, eng: Engine = tesseract, opts: Pick<ScanOptions, "probe"> = {}): Promise<Result> {
  const probe = opts.probe === true;
  const whole = gray;
  const quad = findFrame(gray);
  let box: [number, number, number, number] | null = null;
  if (quad) {
    const card = cropCard(gray, quad);
    const shape = Math.max(card.width, card.height) / Math.min(card.width, card.height);
    if (shape >= CARD_SHAPE[0] && shape <= CARD_SHAPE[1]) {
      box = frameBox(gray, quad);
      gray = card;
    }
  }
  // A probe read hides the OSD call from scanImage; the sideways test and every other step stay.
  const reader = probe ? { ...eng, orientation: undefined } : eng;
  let result = await scanImage(gray, reader, { enabled });
  if (box && coreFound(result) < (probe ? 1 : 2)) {
    const alt = await scanImage(whole, reader, { enabled });
    if (coreFound(alt) > coreFound(result)) {
      result = alt;
      gray = whole;
      box = null;
    }
  }
  if (!probe && coreFound(result) < 2) {
    const turn = result.rotated ?? 0;
    const upright = turn ? gray.turn(turn) : gray;
    if (canEnlarge(upright)) {
      const alt = await scanImage(autocontrast(await upscale(upright)), eng, { enabled, orient: !turn });
      if (turn && alt.rotated === undefined) alt.rotated = turn;
      if (coreFound(alt) > coreFound(result)) {
        result = combine(result, alt);
        result.fallback = true;
      }
    }
  }
  result.frame = { box: box ?? [0.0, 0.0, 1.0, 1.0], turn: (result.rotated ?? 0) % 360 };
  return result;
}

export async function scan(data: Uint8Array, mime: string, enabled: Iterable<string> | null = null, eng: Engine = tesseract, opts: Pick<ScanOptions, "probe"> = {}): Promise<Result> {
  const gray = await decode(data, mime);
  const result = await scanAll(gray, enabled, eng, opts);
  result.readability = readability(result);
  return result;
}
