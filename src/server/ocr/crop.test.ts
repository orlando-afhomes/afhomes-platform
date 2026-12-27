// @vitest-environment node
/** Auto-crop: finds a card on a background, warps it flat, and leaves full-frame or empty photos alone. */
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { cropCard, findCard, frameBox } from "./crop";
import { decode, Gray } from "./image";

/** A light card (856x540, ID-1 shape) with dark text lines, turned `angle` degrees on a darker desk. */
async function photo(angle: number, background = "#5a5550"): Promise<Gray> {
  const lines = Array.from({ length: 8 }, (_, i) => `<rect x="300" y="${90 + i * 50}" width="${420 - i * 20}" height="14" fill="#222"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="1000">
    <rect width="1400" height="1000" fill="${background}"/>
    <g transform="translate(700 500) rotate(${angle}) translate(-428 -270)">
      <rect width="856" height="540" rx="24" fill="#f2efe8"/><rect x="40" y="90" width="210" height="260" fill="#9a9a9a"/>${lines}
    </g></svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).greyscale().raw().toBuffer({ resolveWithObject: true });
  return new Gray(info.width, info.height, new Uint8Array(data));
}

describe("findCard", () => {
  it("finds a straight card and warps it to its own size", async () => {
    const g = await photo(0);
    const q = findCard(g)!;
    expect(q).not.toBeNull();
    const [x0, y0, x1, y1] = frameBox(g, q);
    expect(x0).toBeCloseTo(272 / 1400, 1); expect(y0).toBeCloseTo(230 / 1000, 1);
    expect(x1).toBeCloseTo(1128 / 1400, 1); expect(y1).toBeCloseTo(770 / 1000, 1);
    const flat = cropCard(g, q);
    expect(Math.abs(flat.width - 856)).toBeLessThan(25);
    expect(Math.abs(flat.height - 540)).toBeLessThan(25);
  });
  it("finds a tilted card, and the flattened card keeps the card's shape", async () => {
    const g = await photo(9);
    const q = findCard(g)!;
    expect(q).not.toBeNull();
    const flat = cropCard(g, q);
    expect(flat.width / flat.height).toBeGreaterThan(1.45);
    expect(flat.width / flat.height).toBeLessThan(1.72);
    // The middle of the flattened card is card, not desk.
    const mid = flat.data[Math.floor(flat.height * 0.85) * flat.width + Math.floor(flat.width * 0.5)]!;
    expect(mid).toBeGreaterThan(200);
  });
  it("leaves a photo alone when there is no card or the card fills it", async () => {
    expect(findCard(new Gray(800, 600, new Uint8Array(800 * 600).fill(200)))).toBeNull();
    const full = readFileSync(new URL("./samples/nid01-clean.jpg", import.meta.url));
    expect(findCard(await decode(full, "image/jpeg"))).toBeNull();
  });
  it("finds the card in the fictional photo test cards only", async () => {
    for (const [name, found] of [["nid07-flat.jpg", true], ["passport06-flat.jpg", true], ["sss05-clean.jpg", false]] as const) {
      const g = await decode(readFileSync(new URL(`./samples/${name}`, import.meta.url)), "image/jpeg");
      expect(findCard(g) !== null, name).toBe(found);
    }
  });
});
