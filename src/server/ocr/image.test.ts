// @vitest-environment node
/** Image layer: decode limits, grey operations, and quality hints compared with Pillow (fixtures/image-cases.json). */
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { assess, autocontrast, decode, Gray, ImageError, LIMIT } from "./image";

const cases = JSON.parse(readFileSync(new URL("./fixtures/image-cases.json", import.meta.url), "utf8")) as Array<{
  file: string; size: [number, number]; flags: string[]; autocontrast_mean: number;
  metrics: { sharpness: number; saturated: number; mean: number; contrast: number; short_side: number };
}>;
const card = (name: string) => readFileSync(new URL(`./samples/${name}`, import.meta.url));
const mean = (g: Gray) => g.data.reduce((s, v) => s + v, 0) / g.data.length;

describe("Gray", () => {
  // 3x2 image:  1 2 3
  //             4 5 6
  const g = new Gray(3, 2, Uint8Array.from([1, 2, 3, 4, 5, 6]));
  it("turns clockwise like Pillow rotate(-angle, expand=True)", () => {
    expect([...g.turn(90).data]).toEqual([4, 1, 5, 2, 6, 3]);
    expect([g.turn(90).width, g.turn(90).height]).toEqual([2, 3]);
    expect([...g.turn(180).data]).toEqual([6, 5, 4, 3, 2, 1]);
    expect([...g.turn(270).data]).toEqual([3, 6, 2, 5, 1, 4]);
    expect(g.turn(0)).toBe(g);
    expect([...g.turn(90).turn(270).data]).toEqual([...g.data]);
  });
  it("crops and clips to the image", () => {
    expect([...g.crop(1, 0, 3, 2).data]).toEqual([2, 3, 5, 6]);
    expect(g.crop(-5, -5, 99, 99).data.length).toBe(6);
    expect(g.crop(2, 1, 1, 0).data.length).toBe(0);
  });
  it("writes an untagged PGM for the engine", () => {
    const pgm = g.pgm();
    expect(pgm.subarray(0, 11).toString("ascii")).toBe("P5\n3 2\n255\n");
    expect([...pgm.subarray(11)]).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe("decode", () => {
  it("rejects a wrong type, an oversize upload, junk bytes and a mismatched type", async () => {
    await expect(decode(new Uint8Array(10), "image/gif")).rejects.toMatchObject({ code: "unsupported" });
    await expect(decode(new Uint8Array(LIMIT + 1), "image/png")).rejects.toMatchObject({ code: "unsupported" });
    await expect(decode(Buffer.from("not an image"), "image/png")).rejects.toBeInstanceOf(ImageError);
    await expect(decode(card("nid01-clean.jpg"), "image/png")).rejects.toMatchObject({ code: "image" });
  });
  it("rejects more than 20 megapixels", async () => {
    const huge = await sharp({ create: { width: 5000, height: 4001, channels: 3, background: "#fff" } }).png({ compressionLevel: 9 }).toBuffer();
    await expect(decode(huge, "image/png")).rejects.toMatchObject({ code: "image" });
  });
  it("rejects an animated (multi-frame) image", async () => {
    const frame = (background: string) => sharp({ create: { width: 20, height: 20, channels: 3, background } }).png().toBuffer();
    const gif = await sharp([await frame("#fff"), await frame("#000")], { join: { animated: true } }).gif().toBuffer();
    const anim = await sharp(gif, { animated: true }).webp().toBuffer();
    expect((await sharp(anim).metadata()).pages).toBe(2); // the fixture really has two frames
    await expect(decode(anim, "image/webp")).rejects.toMatchObject({ code: "image" });
  });
  it("rejects an animated PNG, as Pillow does", async () => {
    const still = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } }).png().toBuffer();
    // Insert an acTL chunk (2 frames) right after IHDR: 8-byte signature + 25-byte IHDR chunk.
    const body = Buffer.from([0, 0, 0, 2, 0, 0, 0, 0]);
    const chunk = Buffer.concat([Buffer.from([0, 0, 0, 8]), Buffer.from("acTL", "ascii"), body, Buffer.alloc(4)]);
    const apng = Buffer.concat([still.subarray(0, 33), chunk, still.subarray(33)]);
    await expect(decode(apng, "image/png")).rejects.toMatchObject({ code: "image" });
    await expect(decode(still, "image/png")).resolves.toBeInstanceOf(Gray);
  });
  it("applies EXIF orientation and fits within 2600 px", async () => {
    const wide = await sharp({ create: { width: 3000, height: 1000, channels: 3, background: "#808080" } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const g = await decode(wide, "image/jpeg");
    expect([g.width, g.height]).toEqual([867, 2600]); // turned upright by EXIF 6, then shrunk
  });
});

describe("matches Pillow on the fictional test cards", () => {
  for (const c of cases) {
    it(c.file, async () => {
      const g = await decode(card(c.file), "image/jpeg");
      expect([g.width, g.height]).toEqual(c.size);
      const [m, flags] = await assess(g);
      expect(flags).toEqual(c.flags);
      expect(Math.abs(m.mean - c.metrics.mean)).toBeLessThanOrEqual(1.0);
      expect(Math.abs(m.contrast - c.metrics.contrast)).toBeLessThanOrEqual(1.0);
      expect(Math.abs(m.sharpness - c.metrics.sharpness) / c.metrics.sharpness).toBeLessThanOrEqual(0.1);
      expect(Math.abs(m.saturated - c.metrics.saturated)).toBeLessThanOrEqual(0.003);
      expect(Math.abs(mean(autocontrast(g)) - c.autocontrast_mean)).toBeLessThanOrEqual(1.5);
    });
  }
});
