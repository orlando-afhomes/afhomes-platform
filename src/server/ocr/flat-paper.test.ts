// @vitest-environment node
import { expect, it } from "vitest";
import { burntSpot, flatPaper } from "./flat-paper";
import { Gray } from "./image";

it("evens out a dark band without touching the print on either side of its edge", () => {
  const W = 60, H = 20;
  // Light paper, a darker band from column 30, and a pen stroke at half the paper's tone on each.
  const stroke = (x: number, y: number) => (x === 15 || x === 45) && y > 4 && y < 15;
  const data = new Uint8Array(W * H).map((_, i) => {
    const [x, y] = [i % W, Math.floor(i / W)];
    return (x < 30 ? 240 : 160) * (stroke(x, y) ? 0.5 : 1);
  });
  const flat = flatPaper(new Gray(W, H, data), 3);
  const at = (x: number, y: number) => flat.data[y * W + x]!;
  for (const x of [5, 29, 30, 55]) expect(at(x, 10)).toBe(255);
  for (const x of [15, 45]) expect(Math.abs(at(x, 10) - 127)).toBeLessThanOrEqual(1);
});

it("finds a burnt-out spot wider than a stroke, not a thin bright line or one cut off by the border", () => {
  const W = 60, H = 30;
  const lit = (inside: (x: number, y: number) => boolean) => new Gray(W, H, new Uint8Array(W * H).map((_, i) => (inside(i % W, Math.floor(i / W)) ? 255 : 200)));
  expect(burntSpot(lit((x, y) => x >= 20 && x < 32 && y >= 10 && y < 20), 3)).toBe(true);
  expect(burntSpot(lit((x) => x >= 20 && x < 24), 3)).toBe(false);
  expect(burntSpot(lit((_, y) => y < 4), 3)).toBe(false);
});
