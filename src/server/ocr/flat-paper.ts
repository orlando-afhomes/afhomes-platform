/**
 * Platform addition for the small strips read on their own. Some cards print text across a background that changes
 * tone (the Postal ID's name runs over the edge of a dark band), and the edge is read as part of a letter.
 */
import { Gray } from "./image";

/** The largest (or smallest) value within `radius` on each side, along rows (`step` 1) or columns. */
function spread(data: Uint8Array, width: number, height: number, radius: number, pick: "max" | "min", rows: boolean): Uint8Array {
  const out = new Uint8Array(data.length);
  const [length, count, step, next] = rows ? [width, height, 1, width] : [height, width, width, 1];
  for (let line = 0; line < count; line++) {
    for (let i = 0; i < length; i++) {
      let best = pick === "max" ? 0 : 255;
      for (let k = Math.max(0, i - radius); k <= Math.min(length - 1, i + radius); k++) {
        const value = data[line * next + k * step]!;
        if (pick === "max" ? value > best : value < best) best = value;
      }
      out[line * next + i * step] = best;
    }
  }
  return out;
}

/**
 * The strip as if printed on even white paper: every pixel over the tone of the paper around it. `radius` must be
 * wider than a pen stroke, so print is not taken for paper, and may be small, so the paper's own edges stay sharp.
 */
export function flatPaper(image: Gray, radius: number): Gray {
  const { width, height } = image;
  const r = Math.max(1, Math.round(radius));
  let paper = image.data;
  for (const pick of ["max", "min"] as const) for (const rows of [true, false]) paper = spread(paper, width, height, r, pick, rows);
  return new Gray(width, height, image.data.map((value, i) => Math.min(255, Math.round((255 * value) / Math.max(1, paper[i]!)))));
}

/** The brightness of a pixel the camera could not take any lighter. */
const BURNT = 248;

/**
 * Whether the photo has a burnt-out spot wider than `radius` on each side with nothing printed in it. Glare leaves
 * one where it wiped out letters: every read of the strip then misses the same ones, so their agreement proves nothing.
 */
export function burntSpot(image: Gray, radius: number): boolean {
  const { width, height } = image;
  const r = Math.max(1, Math.round(radius));
  const darkest = spread(spread(image.data, width, height, r, "min", true), width, height, r, "min", false);
  // A spot cut off by the strip's border does not show how wide it is.
  return darkest.some((value, i) => value >= BURNT && i >= r * width && i < (height - r) * width && i % width >= r && i % width < width - r);
}
