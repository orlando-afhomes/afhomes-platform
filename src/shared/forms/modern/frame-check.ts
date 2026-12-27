/**
 * Live photo checks for the camera's card guide. They run on the device, on a small copy of the area inside
 * the guide, several times a second; no picture leaves the device for them. They only steer the person and
 * hold back the OCR read; the server's own quality checks still decide whether a photo can be filled from.
 */
export type FrameIssue = "dark" | "bright" | "glare" | "blur" | "moving" | "empty";

export type FrameReading = { issue: FrameIssue | null; luma: Uint8Array };

export const FRAME_TIPS: Record<FrameIssue, string> = {
  dark: "Too dark. Move to a brighter spot.",
  bright: "Too bright. Move out of direct light.",
  glare: "Glare on the card. Tilt it a little.",
  blur: "Blurry. Hold steady and let the camera focus.",
  moving: "Hold still.",
  empty: "Fill the dashed frame with the card.",
};

export const FRAME_GOOD = "Looks good. Hold still.";
/** The same, once nothing is captured by itself any more. */
export const FRAME_GOOD_MANUAL = "Looks good. Press Capture photo.";

// Thresholds for a sample about 320 pixels wide (8-bit brightness), measured on phone-frame variants of the
// sample cards against what the server could read. A frame held back wrongly is never read, while one passed
// wrongly only costs a read, so they hold back only what the reader fails on. The server flags glare from 2% of
// the card, but still reads most cards with a glare spot, so the gate waits only when half of it is burnt out.
const DARK_MEAN = 35;
const BRIGHT_MEAN = 248;
const GLARE_LEVEL = 250;
const GLARE_SHARE = 0.5;
const GLARE_MEAN_MAX = 230; // above it the card itself is white, not burnt out
const FLAT_SPREAD = 8;
// Phones held by hand score up to about 20 between two samples, and most of those frames read right; two reads
// must still agree before a photo is kept.
const MOVING_DIFF = 24;
const SHARP_MIN = 1.7;

/** Checks one RGBA sample. `previous` is the brightness of the sample before it, for movement. */
export function readFrame(data: Uint8ClampedArray, width: number, height: number, previous?: Uint8Array | null): FrameReading {
  const count = width * height;
  const luma = new Uint8Array(count);
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const value = (data[i * 4]! * 77 + data[i * 4 + 1]! * 150 + data[i * 4 + 2]! * 29) >> 8;
    luma[i] = value;
    sum += value;
  }
  const mean = sum / count;
  let spread = 0;
  for (let i = 0; i < count; i++) spread += (luma[i]! - mean) ** 2;
  spread = Math.sqrt(spread / count);

  let issue: FrameIssue | null = null;
  if (mean < DARK_MEAN) issue = "dark";
  else if (mean > BRIGHT_MEAN) issue = "bright";
  else if (spread < FLAT_SPREAD) issue = "empty";
  else if (previous && previous.length === count && meanDiff(luma, previous) > MOVING_DIFF) issue = "moving";
  else if (burntShare(luma, width, height) > GLARE_SHARE) issue = "glare";
  else if (sharpness(luma, width, height) < SHARP_MIN) issue = "blur";
  return { issue, luma };
}

function meanDiff(a: Uint8Array, b: Uint8Array): number {
  let total = 0;
  for (let i = 0; i < a.length; i++) total += Math.abs(a[i]! - b[i]!);
  return total / a.length;
}

/**
 * Share of burnt-out pixels in the middle 80% of the sample, where the card is (as the server measures glare), or 0
 * for a card that is white itself. A darker table around the card does not make its white paper glare.
 */
function burntShare(luma: Uint8Array, width: number, height: number): number {
  const left = Math.floor(width / 10), top = Math.floor(height / 10);
  let burnt = 0, sum = 0, n = 0;
  for (let y = top; y < height - top; y++) {
    for (let x = left; x < width - left; x++) {
      const value = luma[y * width + x]!;
      if (value >= GLARE_LEVEL) burnt++;
      sum += value;
      n++;
    }
  }
  return n && sum / n < GLARE_MEAN_MAX ? burnt / n : 0;
}

/**
 * Laplacian energy over gradient energy: how abrupt the brightness steps are, whatever their height. Low when the
 * picture is out of focus or shaken. Contrast cancels out, so a pale card scores like a dark one, and a plain
 * table around the card adds nothing.
 */
function sharpness(luma: Uint8Array, width: number, height: number): number {
  let laplacian = 0, gradient = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x, here = luma[i]!, right = luma[i + 1]!, below = luma[i + width]!;
      laplacian += (luma[i - 1]! + right + luma[i - width]! + below - 4 * here) ** 2;
      gradient += (right - here) ** 2 + (below - here) ** 2;
    }
  }
  return gradient ? laplacian / gradient : 0;
}
