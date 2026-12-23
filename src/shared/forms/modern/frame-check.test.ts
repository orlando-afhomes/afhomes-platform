import { describe, expect, it } from "vitest";
import { readFrame } from "./frame-check";

const W = 64, H = 40;

/** RGBA sample from a brightness function. */
function sample(level: (x: number, y: number) => number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const v = level(x, y), i = (y * W + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return data;
}

// Crisp printed-card pattern: dark text strokes on a light card.
const card = (x: number, y: number) => ((x % 6 < 2 && y % 5 < 3) ? 40 : 200);

describe("readFrame", () => {
  it("passes a lit, sharp, steady card", () => {
    expect(readFrame(sample(card), W, H).issue).toBeNull();
  });

  it("flags a dark picture", () => {
    expect(readFrame(sample((x, y) => card(x, y) / 5), W, H).issue).toBe("dark");
  });

  it("flags a flat picture with no card in it", () => {
    expect(readFrame(sample(() => 128), W, H).issue).toBe("empty");
  });

  it("flags glare that burns out most of the card", () => {
    expect(readFrame(sample((x, y) => (x < 40 ? 255 : card(x, y))), W, H).issue).toBe("glare");
  });

  it("passes a card with a glare spot: the reader copes with one, and flags it itself", () => {
    expect(readFrame(sample((x, y) => (x < 20 && y < 12 ? 255 : card(x, y))), W, H).issue).toBeNull();
  });

  it("does not take a white card or a bright edge outside the card for glare", () => {
    // White paper with thin print: most of it is at the top of the scale, and it still reads.
    const white = (x: number, y: number) => (x % 8 === 0 && y % 5 < 3 ? 60 : 252);
    expect(readFrame(sample(white), W, H).issue).toBeNull();
    // A lit strip in the outer tenth of the sample is the table, not the card.
    expect(readFrame(sample((x, y) => (x < 6 || y < 4 || y >= 36 ? 255 : card(x, y))), W, H).issue).toBeNull();
  });

  it("does not take a light card on a dark table for glare", () => {
    const onTable = (x: number, y: number) => (x < 4 || y < 3 || x >= 60 || y >= 37 ? 30 : x % 8 === 0 && y % 5 < 3 ? 60 : 252);
    expect(readFrame(sample(onTable), W, H).issue).toBeNull();
  });

  it("passes clean white cards (average brightness 226 to 240)", () => {
    for (const print of [90, 160]) {
      const level = (x: number, y: number) => (x % 6 < 2 && y % 5 < 3 ? print : 246);
      expect(readFrame(sample(level), W, H).issue).toBeNull();
    }
  });

  it("flags a washed-out picture as too bright", () => {
    expect(readFrame(sample((x, y) => (x % 6 < 2 && y % 5 < 3 ? 235 : 254)), W, H).issue).toBe("bright");
  });

  it("passes a pale but sharp card: contrast alone does not decide sharpness", () => {
    for (const contrast of [0.5, 0.2]) {
      expect(readFrame(sample((x, y) => 160 + contrast * (card(x, y) - 160)), W, H).issue).toBeNull();
    }
  });

  it("flags blur on a high-contrast picture", () => {
    // Smooth bands from 40 to 200: the brightness steps add up to a high absolute sharpness, but no edge is crisp.
    const soft = (x: number, y: number) => 120 + 40 * Math.sin(x / 1.4) + 40 * Math.sin(y / 1.4);
    expect(readFrame(sample(soft), W, H).issue).toBe("blur");
  });

  it("flags blur: soft gradients without crisp edges", () => {
    expect(readFrame(sample((x) => 80 + x * 1.5), W, H).issue).toBe("blur");
  });

  it("waits only for glare over more than half of the card", () => {
    // The middle 80% of the sample is judged: x from 6 to 57.
    const burnt = (share: number) => readFrame(sample((x, y) => (x < 6 + 52 * share ? 255 : card(x, y) * 0.75)), W, H).issue;
    expect(burnt(0.4)).toBeNull();
    expect(burnt(0.56)).toBe("glare");
  });

  it("waits only for a picture that is really dark", () => {
    const lit = (mean: number) => readFrame(sample((x, y) => (card(x, y) * mean) / 168), W, H);
    expect(lit(45).issue).toBeNull();
    expect(lit(30).issue).toBe("dark");
  });

  it("passes the movement of a phone held by hand and flags a swing", () => {
    const first = readFrame(sample(card), W, H).luma;
    const changed = (difference: number) => readFrame(sample((x, y) => card(x, y) - difference), W, H, first).issue;
    expect(changed(20)).toBeNull();
    expect(changed(30)).toBe("moving");
  });

  it("draws the line for sharpness between soft print that still reads and print that does not", () => {
    // Sine bands score 2 - 2 cos(k): k sets how abrupt their brightness steps are.
    const bands = (score: number) => {
      const k = Math.acos(1 - score / 2);
      return readFrame(sample((x, y) => 120 + 45 * Math.sin(k * x) + 45 * Math.sin(k * y)), W, H).issue;
    };
    expect(bands(2.1)).toBeNull();
    expect(bands(1.3)).toBe("blur");
  });

  it("flags movement against the previous sample", () => {
    const first = readFrame(sample(card), W, H);
    const shifted = readFrame(sample((x, y) => card(x + 3, y + 2)), W, H, first.luma);
    expect(shifted.issue).toBe("moving");
    expect(readFrame(sample(card), W, H, first.luma).issue).toBeNull();
  });
});
