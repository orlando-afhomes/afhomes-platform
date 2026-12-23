// @vitest-environment node
/** Synthetic pictures only: no card image is read here. */
import { describe, expect, it } from "vitest";
import { dropFalseBlur } from "./blur-check";
import { assess, Gray } from "./image";

const W = 1000, H = 630;

/**
 * A printed card: scattered dark letter blocks (4 px strokes) on a light ground with a slow shade across it.
 * `contrast` scales the whole picture around mid-grey, as a pale card or flat light does.
 */
function printed(contrast: number): Gray {
  const data = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const line = y % 42 < 20;
      const ink = line && (Math.floor(x / 4) * 7 + Math.floor(y / 4) * 11) % 5 < 2;
      const level = (ink ? 60 : 200) + 25 * Math.sin((x / W) * Math.PI);
      data[y * W + x] = Math.round(128 + contrast * (level - 128));
    }
  }
  return new Gray(W, H, data);
}

/** Box blur, run `passes` times, sideways only for a shaken picture. */
function soften(gray: Gray, radius: number, passes: number, sidewaysOnly = false): Gray {
  let data: Float64Array = Float64Array.from(gray.data);
  const pass = (stepX: number, stepY: number) => {
    const out = new Float64Array(data.length);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let sum = 0;
        for (let k = -radius; k <= radius; k++) {
          const px = Math.min(W - 1, Math.max(0, x + k * stepX)), py = Math.min(H - 1, Math.max(0, y + k * stepY));
          sum += data[py * W + px]!;
        }
        out[y * W + x] = sum / (2 * radius + 1);
      }
    }
    data = out;
  };
  for (let i = 0; i < passes; i++) {
    pass(1, 0);
    if (!sidewaysOnly) pass(0, 1);
  }
  return new Gray(W, H, Uint8Array.from(data, Math.round));
}

const flagsOf = async (gray: Gray) => (await assess(gray))[1];

describe("dropFalseBlur", () => {
  it("drops the blur flag from a pale but sharp picture and keeps the other flags", async () => {
    const pale = soften(printed(0.4), 1, 1);
    const flags = await flagsOf(pale);
    expect(flags).toEqual(["blur", "low_contrast"]);
    expect(await dropFalseBlur(pale, flags)).toEqual(["low_contrast"]);
  });

  it("keeps it on an out-of-focus picture, pale or not", async () => {
    for (const contrast of [1, 0.6]) {
      const soft = soften(printed(contrast), 4, 3);
      const flags = await flagsOf(soft);
      expect(flags).toContain("blur");
      expect(await dropFalseBlur(soft, flags)).toEqual(flags);
    }
  });

  it("keeps it on a picture shaken sideways, which is still sharp up and down", async () => {
    const shaken = soften(printed(0.5), 6, 1, true);
    expect(await dropFalseBlur(shaken, ["blur"])).toEqual(["blur"]);
  });

  it("keeps it when the picture is too faint to judge", async () => {
    const faint = printed(0.12);
    expect(await dropFalseBlur(faint, ["blur", "low_contrast"])).toEqual(["blur", "low_contrast"]);
    const blank = new Gray(W, H, new Uint8Array(W * H).fill(230));
    expect(await dropFalseBlur(blank, ["blur", "low_contrast"])).toEqual(["blur", "low_contrast"]);
  });

  it("never adds a flag", async () => {
    const soft = soften(printed(1), 4, 3);
    expect(await dropFalseBlur(soft, [])).toEqual([]);
    expect(await dropFalseBlur(soft, ["glare"])).toEqual(["glare"]);
  });
});
