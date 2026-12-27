// @vitest-environment node
/** The camera's quick probe read: which slow steps it skips. A fake engine stands in for Tesseract (no real card, no text). */
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { Gray } from "./image";
import { scan, scanAll, type Engine } from "./pipeline";
import { Box, Line } from "./types";

const plain = () => new Gray(320, 200, new Uint8Array(320 * 200).fill(128));

/** An engine that reads nothing unless told otherwise, so a full read would ask OSD and re-scan. */
function fakeEngine(first: Line[] = []) {
  let calls = 0;
  const readLines = vi.fn(async () => (calls++ === 0 ? first : []));
  const orientation = vi.fn(async (): Promise<[number, number]> => [0, 0]);
  const eng: Engine = { NAME: "fake", readLines, orientation };
  return { eng, readLines, orientation };
}

describe("probe read", () => {
  it("skips the OSD orientation call and the boosted re-scan", async () => {
    const { eng, readLines, orientation } = fakeEngine();
    const result = await scanAll(plain(), null, eng, { probe: true });
    expect(orientation).not.toHaveBeenCalled();
    expect(readLines).toHaveBeenCalledTimes(1);
    expect(result.fallback).toBeUndefined();
    expect(result.frame).toEqual({ box: [0, 0, 1, 1], turn: 0 });
  });

  it("leaves the full read unchanged: a weak photo still gets OSD and the boosted re-scan", async () => {
    const { eng, readLines, orientation } = fakeEngine();
    await scanAll(plain(), null, eng);
    expect(orientation).toHaveBeenCalled();
    expect(readLines.mock.calls.length).toBeGreaterThanOrEqual(2);
    const off = fakeEngine();
    await scanAll(plain(), null, off.eng, { probe: false });
    expect(off.orientation).toHaveBeenCalled();
    expect(off.readLines.mock.calls.length).toBe(readLines.mock.calls.length);
  });

  it("keeps the cheap sideways test: a turned card is still read both ways without OSD", async () => {
    const tall = [new Line("ABCDEF", 90, new Box(10, 10, 30, 120)), new Line("GHIJKL", 90, new Box(40, 10, 60, 120))];
    const { eng, readLines, orientation } = fakeEngine(tall);
    await scanAll(plain(), null, eng, { probe: true });
    expect(orientation).not.toHaveBeenCalled();
    expect(readLines).toHaveBeenCalledTimes(3); // as taken, then turned 90 and 270 degrees
  });

  it("is passed through by scan(), which still judges readability", async () => {
    const png = new Uint8Array(await sharp({ create: { width: 320, height: 200, channels: 3, background: { r: 128, g: 128, b: 128 } } }).png().toBuffer());
    const { eng, readLines, orientation } = fakeEngine();
    const result = await scan(png, "image/png", null, eng, { probe: true });
    expect(orientation).not.toHaveBeenCalled();
    expect(readLines).toHaveBeenCalledTimes(1);
    expect(result.readability?.level).toBe("poor");
  });
});
