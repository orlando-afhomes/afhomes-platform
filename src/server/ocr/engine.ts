/**
 * Tesseract engine on tesseract.js (port of salin/engines/tesseract.py). Runs in-process on WASM.
 * Language data is read from the project's tessdata/ folder after a SHA-256 check; nothing is
 * downloaded, cached or written to disk. Image bytes stay in memory.
 *
 * Each configuration has its own worker with fixed parameters, so concurrent scans never change
 * another scan's settings: main read (psm 4), second look (psm 6), passport code line, orientation.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createWorker, OEM, type Worker } from "tesseract.js";
import type { Gray } from "./image";
import { Box, Line } from "./types";

export const NAME = "tesseract";
export const GAP_SPLIT = 2.5; // split a line where the word gap exceeds this many word heights
export const PREFERRED_LANG = "spa"; // reads Ñ far more reliably than eng (docs/BENCHMARK.md)
export const FALLBACK_LANG = "eng";
export const DEFAULT_PSM = 4;
export const MRZ_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<";

/** SHA-256 of the tessdata_fast files in tessdata/ (the files the Python engine uses). */
export const TESSDATA_SHA256: Record<string, string> = {
  spa: "6f2e04d02774a18f01bed44b1111f2cd7f3ba7ac9dc4373cd3f898a40ea6b464",
  eng: "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2",
  osd: "9cf5d576fcc47564f11265841e5ca839001e7e6f38ff7f7aacf46d15a96b00ff",
};

/** Language data committed with the app; Next.js runs the server from the project root. */
export const TESSDATA_DIR = process.env.SALIN_TESSDATA_DIR ?? path.join(process.cwd(), "src", "server", "ocr", "tessdata");

const verified = new Map<string, boolean>();

/** True when tessdata/<code>.traineddata is present and matches its pinned digest; throws on a mismatch. */
export function hasLang(code: string): boolean {
  const known = verified.get(code);
  if (known !== undefined) return known;
  const file = path.join(TESSDATA_DIR, `${code}.traineddata`);
  if (!existsSync(file)) {
    verified.set(code, false);
    return false;
  }
  const want = TESSDATA_SHA256[code];
  const got = createHash("sha256").update(readFileSync(file)).digest("hex");
  if (!want || got !== want) throw new Error(`tessdata/${code}.traineddata does not match its pinned SHA-256`);
  verified.set(code, true);
  return true;
}

export function defaultLang(): string {
  return process.env.SALIN_TESSERACT_LANG || (hasLang(PREFERRED_LANG) ? PREFERRED_LANG : FALLBACK_LANG);
}

export function defaultPsm(): number {
  const v = process.env.SALIN_TESSERACT_PSM ?? "";
  return ["3", "4", "6", "11"].includes(v) ? Number(v) : DEFAULT_PSM;
}

const OPTIONS = { langPath: TESSDATA_DIR, cacheMethod: "none", gzip: false } as const;
const workers = new Map<string, Promise<Worker>>();

function worker(key: string, make: () => Promise<Worker>): Promise<Worker> {
  let w = workers.get(key);
  if (!w) {
    w = make();
    workers.set(key, w);
    w.catch(() => workers.delete(key)); // a failed start is retried by the next scan
  }
  return w;
}

function textWorker(lang: string, psm: number): Promise<Worker> {
  return worker(`text:${lang}:${psm}`, async () => {
    if (!hasLang(lang)) throw new Error(`Tesseract language data '${lang}' is not installed in tessdata/`);
    const w = await createWorker(lang, OEM.LSTM_ONLY, OPTIONS);
    await w.setParameters({ tessedit_pageseg_mode: String(psm) as never });
    return w;
  });
}

function mrzWorker(): Promise<Worker> {
  return worker("mrz", async () => {
    if (!hasLang(FALLBACK_LANG)) throw new Error("Tesseract language data 'eng' is not installed in tessdata/");
    const w = await createWorker(FALLBACK_LANG, OEM.LSTM_ONLY, OPTIONS);
    await w.setParameters({ tessedit_pageseg_mode: "6" as never, tessedit_char_whitelist: MRZ_CHARS });
    return w;
  });
}

function osdWorker(): Promise<Worker> | null {
  if (!hasLang("osd")) return null;
  return worker("osd", () => createWorker("osd", OEM.TESSERACT_ONLY, { ...OPTIONS, legacyCore: true, legacyLang: true }));
}

type Word = [string, number, Box];

function merge(words: Word[]): Line {
  return new Line(words.map(([t]) => t).join(" "), Math.min(...words.map(([, s]) => s)),
    new Box(Math.min(...words.map(([, , b]) => b.x0)), Math.min(...words.map(([, , b]) => b.y0)),
      Math.max(...words.map(([, , b]) => b.x1)), Math.max(...words.map(([, , b]) => b.y1))));
}

/**
 * Lines (text, min word confidence, union box) in reading order. Tesseract can join text from
 * separate columns into one line; such lines are split at wide horizontal gaps.
 */
export async function readLines(image: Gray, psm?: number, lang?: string): Promise<Line[]> {
  const w = await textWorker(lang || defaultLang(), psm || defaultPsm());
  const { data } = await w.recognize(image.pgm(), {}, { blocks: true, text: false });
  const lines: Line[] = [];
  for (const block of data.blocks ?? []) {
    for (const para of block.paragraphs) {
      for (const line of para.lines) {
        const words: Word[] = line.words
          .filter((wd) => wd.text.trim())
          .map((wd) => [wd.text, wd.confidence, new Box(wd.bbox.x0, wd.bbox.y0, wd.bbox.x1, wd.bbox.y1)]);
        if (!words.length) continue;
        words.sort((a, b) => a[2].x0 - b[2].x0);
        const height = [...words.map(([, , b]) => b.height)].sort((a, b) => a - b)[Math.floor(words.length / 2)]!;
        let part: Word[] = [words[0]!];
        for (const wd of words.slice(1)) {
          if (wd[2].x0 - part[part.length - 1]![2].x1 > GAP_SPLIT * Math.max(height, 1)) {
            lines.push(merge(part));
            part = [];
          }
          part.push(wd);
        }
        lines.push(merge(part));
      }
    }
  }
  return lines.sort((a, b) => a.box!.y0 - b.box!.y0 || a.box!.x0 - b.box!.x0);
}

/** Text lines of a cropped passport code-line strip, read with English data and MRZ characters only. */
export async function readMrz(image: Gray): Promise<string[]> {
  const w = await mrzWorker();
  const { data } = await w.recognize(image.pgm());
  return data.text.split(/\r?\n/u).map((t) => t.trim()).filter(Boolean);
}

/** Clockwise rotation (0/90/180/270) OSD suggests, with its confidence; [0, 0] when unsure or unavailable. */
export async function orientation(image: Gray): Promise<[number, number]> {
  const pending = osdWorker();
  if (!pending) return [0, 0];
  try {
    const { data } = await (await pending).detect(image.pgm());
    const rotate = data.orientation_degrees;
    const conf = data.orientation_confidence ?? 0;
    return rotate !== null && [0, 90, 180, 270].includes(rotate) ? [rotate, conf] : [0, 0];
  } catch {
    return [0, 0]; // too little text for OSD: "no orientation advice"
  }
}

/** Load the main workers once so the first scan is not slowed by start-up. Best effort. */
export async function warmUp(): Promise<void> {
  await Promise.allSettled([textWorker(defaultLang(), defaultPsm()), textWorker(defaultLang(), 6), mrzWorker(), osdWorker()]);
}

/** Stop every worker (tests, server shutdown). */
export async function shutdown(): Promise<void> {
  const all = [...workers.values()];
  workers.clear();
  await Promise.allSettled(all.map(async (w) => (await w).terminate()));
}
