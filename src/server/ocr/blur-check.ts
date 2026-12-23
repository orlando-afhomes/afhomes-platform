/**
 * Second opinion on the engine's "blur" flag (platform step, not part of the port). `assess` measures sharpness in
 * absolute brightness steps, so a pale card can be flagged blurry although its print is crisp. This measures the
 * same picture relative to its own contrast and drops the flag when the print is sharp. It never adds a flag.
 */
import type { Gray } from "./image";

const WIDTH = 640; // sensor noise is averaged out at this size, printed strokes are not
// From phone-frame variants of the sample cards: every flagged frame above both limits read well, and the
// sharpest failed one at this contrast scored 0.25.
const SHARP_MIN = 0.27;
const SPREAD_MIN = 15; // fainter than this, a read can fail however crisp the picture is

export async function dropFalseBlur(gray: Gray, flags: string[]): Promise<string[]> {
  if (!flags.includes("blur")) return flags;
  const work = gray.width > WIDTH ? await gray.resize(WIDTH, Math.max(1, Math.round((gray.height * WIDTH) / gray.width)), "cubic") : gray;
  const { spread, sharpness } = measure(work);
  return spread >= SPREAD_MIN && sharpness >= SHARP_MIN ? flags.filter((flag) => flag !== "blur") : flags;
}

/**
 * Brightness spread, and the energy of the second differences over the brightness variance. The weaker of the two
 * directions counts: a shaken picture stays crisp along the movement's edges.
 */
function measure({ width, height, data }: Gray): { spread: number; sharpness: number } {
  let sum = 0, squares = 0;
  for (const value of data) {
    sum += value;
    squares += value * value;
  }
  const mean = sum / Math.max(1, data.length);
  const variance = squares / Math.max(1, data.length) - mean * mean;
  let across = 0, down = 0, n = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x, twice = 2 * data[i]!;
      across += (data[i - 1]! + data[i + 1]! - twice) ** 2;
      down += (data[i - width]! + data[i + width]! - twice) ** 2;
      n++;
    }
  }
  if (!n || variance <= 0) return { spread: 0, sharpness: 0 };
  return { spread: Math.sqrt(variance), sharpness: Math.min(across, down) / n / variance };
}
