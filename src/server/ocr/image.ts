/**
 * Strict in-memory image decoding and the few grey-image operations the pipeline needs (port of
 * salin/imageio.py, salin/quality.py and the Pillow-only steps of salin/preprocess.py).
 * Nothing is written to disk and no metadata is kept.
 */
import sharp from "sharp";

export const FORMATS: Record<string, string> = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" };
export const LIMIT = 10 * 1024 * 1024;
export const MAX_PIXELS = 20_000_000;
export const MAX_SIDE = 2600;

/** The upload is not one acceptable still image. Maps to HTTP 415/422, never to an engine fault. */
export class ImageError extends Error {
  constructor(readonly code: "unsupported" | "image") {
    super(code);
    this.name = "ImageError";
  }
}

/** An 8-bit grey image, row-major. */
export class Gray {
  constructor(readonly width: number, readonly height: number, readonly data: Uint8Array) {
    if (data.length !== width * height) throw new Error("bad grey image size");
  }

  /** Turned clockwise by angle (0/90/180/270), canvas expanded: Pillow rotate(-angle, expand=True). */
  turn(angle: number): Gray {
    const a = ((angle % 360) + 360) % 360;
    if (a === 0) return this;
    const { width: w, height: h, data: src } = this;
    if (a === 180) {
      const out = new Uint8Array(src.length);
      for (let i = 0, n = src.length; i < n; i++) out[i] = src[n - 1 - i]!;
      return new Gray(w, h, out);
    }
    if (a !== 90 && a !== 270) throw new Error("turn must be a multiple of 90");
    const out = new Uint8Array(src.length);
    for (let y = 0; y < w; y++) {
      for (let x = 0; x < h; x++) {
        out[y * h + x] = a === 90 ? src[(h - 1 - x) * w + y]! : src[x * w + (w - 1 - y)]!;
      }
    }
    return new Gray(h, w, out);
  }

  /** Pixels inside (x0, y0, x1, y1), clipped to the image. */
  crop(x0: number, y0: number, x1: number, y1: number): Gray {
    const l = Math.max(0, Math.min(this.width, Math.trunc(x0)));
    const t = Math.max(0, Math.min(this.height, Math.trunc(y0)));
    const r = Math.max(l, Math.min(this.width, Math.trunc(x1)));
    const b = Math.max(t, Math.min(this.height, Math.trunc(y1)));
    const out = new Uint8Array((r - l) * (b - t));
    for (let y = t; y < b; y++) out.set(this.data.subarray(y * this.width + l, y * this.width + r), (y - t) * (r - l));
    return new Gray(r - l, b - t, out);
  }

  /**
   * Binary PGM bytes for the OCR engine (kept in memory). PGM has no resolution tag, so Tesseract
   * estimates the resolution exactly as it does for the Python engine's untagged PNGs.
   */
  pgm(): Buffer {
    const head = Buffer.from(`P5\n${this.width} ${this.height}\n255\n`, "ascii");
    return Buffer.concat([head, this.data]);
  }

  async resize(width: number, height: number, kernel: "cubic" | "lanczos3"): Promise<Gray> {
    const out = await sharp(this.data, { raw: { width: this.width, height: this.height, channels: 1 } })
      .resize(width, height, { kernel, fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
    return new Gray(out.info.width, out.info.height, toGrey(out.data, out.info.channels));
  }
}

/** Pillow's "L" conversion: ITU-R 601-2 luma, same integer rounding. */
function toGrey(data: Buffer, channels: number): Uint8Array {
  if (channels === 1) return new Uint8Array(data.buffer, data.byteOffset, data.length);
  const n = data.length / channels;
  const out = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += channels) {
    out[i] = (data[j]! * 19595 + data[j + 1]! * 38470 + data[j + 2]! * 7471 + 0x8000) >> 16;
  }
  return out;
}

/** True when a PNG declares animation (an acTL chunk before the image data): Pillow sees n_frames > 1. */
export function isAnimatedPng(data: Uint8Array): boolean {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let at = 8; // after the PNG signature
  while (at + 8 <= data.length) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(data[at + 4]!, data[at + 5]!, data[at + 6]!, data[at + 7]!);
    if (type === "acTL") return true;
    if (type === "IDAT" || type === "IEND") return false;
    at += 12 + length;
  }
  return false;
}

/** Decode one still image of the declared type, apply EXIF orientation, drop metadata. */
export async function decode(data: Uint8Array, mime: string): Promise<Gray> {
  const format = FORMATS[mime];
  if (data.length > LIMIT || !format) throw new ImageError("unsupported");
  if (format === "png" && isAnimatedPng(data)) throw new ImageError("image");
  try {
    const input = sharp(data, { limitInputPixels: MAX_PIXELS, failOn: "error", animated: true });
    const meta = await input.metadata();
    if (meta.format !== format || !meta.width || !meta.height) throw new ImageError("image");
    const height = meta.pageHeight ?? meta.height;
    if (meta.width * height > MAX_PIXELS || (meta.pages ?? 1) !== 1) throw new ImageError("image");
    const out = await sharp(data, { limitInputPixels: MAX_PIXELS, failOn: "error", autoOrient: true })
      .resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true, kernel: "cubic" })
      .toColourspace("srgb")
      .removeAlpha()
      .raw({ depth: "uchar" })
      .toBuffer({ resolveWithObject: true });
    return new Gray(out.info.width, out.info.height, toGrey(out.data, out.info.channels));
  } catch (e) {
    if (e instanceof ImageError) throw e;
    throw new ImageError("image"); // undecodable input is the caller's image problem, not an engine fault
  }
}

// ---- preprocess (Pillow-only steps) ----

export const MIN_WIDTH = 1600;

/** Enlarge small captures so card labels reach a size Tesseract reads reliably. */
export function upscale(gray: Gray): Promise<Gray> {
  if (gray.width >= MIN_WIDTH) return Promise.resolve(gray);
  return gray.resize(MIN_WIDTH, Math.round(gray.height * (MIN_WIDTH / gray.width)), "lanczos3");
}

function histogram(data: Uint8Array): number[] {
  const h = new Array<number>(256).fill(0);
  for (const v of data) h[v]!++;
  return h;
}

/** Pillow ImageOps.autocontrast(gray, cutoff=1). */
export function autocontrast(gray: Gray, cutoff = 1): Gray {
  const h = histogram(gray.data);
  let cut = Math.floor((gray.data.length * cutoff) / 100);
  for (let lo = 0; lo < 256 && cut > 0; lo++) {
    if (cut > h[lo]!) { cut -= h[lo]!; h[lo] = 0; } else { h[lo]! -= cut; cut = 0; }
  }
  cut = Math.floor((gray.data.length * cutoff) / 100);
  for (let hi = 255; hi >= 0 && cut > 0; hi--) {
    if (cut > h[hi]!) { cut -= h[hi]!; h[hi] = 0; } else { h[hi]! -= cut; cut = 0; }
  }
  let lo = 0;
  while (lo < 256 && h[lo] === 0) lo++;
  let hi = 255;
  while (hi >= 0 && h[hi] === 0) hi--;
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) lut[i] = i;
  if (hi > lo) {
    const scale = 255 / (hi - lo);
    const offset = -lo * scale;
    for (let i = 0; i < 256; i++) lut[i] = Math.max(0, Math.min(255, Math.trunc(i * scale + offset)));
  }
  const out = new Uint8Array(gray.data.length);
  for (let i = 0; i < out.length; i++) out[i] = lut[gray.data[i]!]!;
  return new Gray(gray.width, gray.height, out);
}

// ---- quality hints (guide user feedback; never block a scan) ----

export const BLUR_MAX = 120.0;
export const GLARE_MIN = 0.02;
export const DARK_MAX = 70.0;
export const CONTRAST_MIN = 30.0;
export const SMALL_SIDE = 500;

export type QualityMetrics = { sharpness: number; saturated: number; mean: number; contrast: number; short_side: number };

function meanStd(data: ArrayLike<number>): [number, number] {
  let s = 0;
  let s2 = 0;
  for (let i = 0; i < data.length; i++) { s += data[i]!; s2 += data[i]! * data[i]!; }
  const n = Math.max(1, data.length);
  const mean = s / n;
  return [mean, Math.sqrt(Math.max(0, s2 / n - mean * mean))];
}

/** Pillow ImageFilter.Kernel 3x3 Laplacian, scale 1, offset 128; border pixels copied unchanged. */
function laplace(g: Gray): Uint8Array {
  const { width: w, height: h, data } = g;
  const out = new Uint8Array(data);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const v = data[i - w]! + data[i - 1]! + data[i + 1]! + data[i + w]! - 4 * data[i]! + 128;
      out[i] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
  return out;
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

export async function assess(gray: Gray): Promise<[QualityMetrics, string[]]> {
  const work = gray.width > 1000 ? await gray.resize(1000, Math.max(1, Math.round((gray.height * 1000) / gray.width)), "cubic") : gray;
  const [mean, std] = meanStd(work.data);
  const sharp = meanStd(laplace(work))[1] ** 2;
  const { width: w, height: h } = work;
  const inner = work.crop(Math.floor(w / 10), Math.floor(h / 10), w - Math.floor(w / 10), h - Math.floor(h / 10));
  const hist = histogram(inner.data);
  const saturated = hist.slice(250).reduce((a, b) => a + b, 0) / Math.max(1, inner.width * inner.height);
  const short = Math.min(gray.width, gray.height);
  const metrics = { sharpness: round(sharp, 1), saturated: round(saturated, 4), mean: round(mean, 1), contrast: round(std, 1), short_side: short };
  const flags: string[] = [];
  if (short < SMALL_SIDE) flags.push("low_resolution");
  if (sharp < BLUR_MAX) flags.push("blur");
  if (saturated > GLARE_MIN && mean < 235) flags.push("glare");
  if (mean < DARK_MAX) flags.push("dark");
  else if (std < CONTRAST_MIN) flags.push("low_contrast");
  return [metrics, flags];
}
