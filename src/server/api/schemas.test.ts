// @vitest-environment node
import { describe, expect, it } from "vitest";
import { TierLevelBody } from "./schemas";

const body = (colorKey: string) => ({ name: "Platinum", colorKey });

describe("card level color schema", () => {
  it("accepts the preset keys and a valid six-digit hex, in either case", () => {
    for (const colorKey of ["bronze", "silver", "gold", "neutral", "#7c3aed", "#7C3AED"]) {
      expect(TierLevelBody.safeParse(body(colorKey)).success, colorKey).toBe(true);
    }
  });

  it("rejects a short hex, a color name and malformed hex", () => {
    for (const colorKey of ["#12", "red", "#gggggg"]) {
      expect(TierLevelBody.safeParse(body(colorKey)).success, colorKey).toBe(false);
    }
  });
});
