import { BinaryBitmap, HybridBinarizer, QRCodeReader, RGBLuminanceSource } from "@zxing/library";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { formatCardCode, parseCardCode } from "@/modules/customer-portal/card-code";
import { CardQr } from "./card-qr";

afterEach(cleanup);

/** Paints the drawing's own bars, `scale` dots for each module, the way a camera would see them. */
function photograph(svg: Element, scale = 6) {
  const side = Number(svg.getAttribute("viewBox")!.split(" ")[2]);
  const width = side * scale;
  const light = new Uint8ClampedArray(width * width).fill(255);
  for (const [, x, y, length] of svg.querySelectorAll("path")[1]!.getAttribute("d")!.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let row = Number(y) * scale; row < (Number(y) + 1) * scale; row++) light.fill(0, row * width + Number(x) * scale, row * width + (Number(x) + Number(length)) * scale);
  }
  return { light, width, side };
}

it("draws a code that a scanner reads back, with an empty edge of four modules", () => {
  const code = formatCardCode("6f1a2b3c-4d5e-6f70-8192-a3b4c5d6e7f8", "0123456789abcdef0123456789abcdef");
  render(<CardQr code={code} label="Your QR code" />);
  const svg = screen.getByRole("img", { name: "Your QR code" });
  const { light, width, side } = photograph(svg);
  // Capitals only keep it at version 4: 33 modules and the two edges.
  expect(side).toBe(33 + 8);
  expect(light.indexOf(0)).toBe(4 * 6 * width + 4 * 6);
  const read = new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(light, width, width)))).getText();
  expect(read).toBe(code);
  expect(parseCardCode(read)?.accessId).toBe("6f1a2b3c-4d5e-6f70-8192-a3b4c5d6e7f8");
  expect(svg.querySelectorAll("path")).toHaveLength(2);
});
