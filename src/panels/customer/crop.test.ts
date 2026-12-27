import { describe, expect, it } from "vitest";
import { clampView, cropSide, firstView } from "./crop";

const tall = { width: 900, height: 1600 };

describe("picture crop", () => {
  it("starts on the whole short side, a little above the middle of a tall picture", () => {
    expect(firstView(tall)).toEqual({ x: 450, y: 672, zoom: 1 });
    expect(firstView({ width: 1600, height: 900 })).toEqual({ x: 800, y: 450, zoom: 1 });
  });

  it("never shows past the edge or zooms out of range", () => {
    expect(clampView(tall, { x: -50, y: 9999, zoom: 1 })).toEqual({ x: 450, y: 1150, zoom: 1 });
    expect(clampView(tall, { x: 0, y: 0, zoom: 99 })).toEqual({ x: 112.5, y: 112.5, zoom: 4 });
    expect(cropSide(tall, 2)).toBe(450);
  });
});
