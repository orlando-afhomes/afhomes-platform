import { describe, expect, it } from "vitest";
import { tierLevelColor, tierRows } from "./dashboard-presentation";

describe("tier level chart colors", () => {
  it("uses a custom hex directly and keeps the metal tokens", () => {
    expect(tierLevelColor("#7c3aed")).toBe("#7c3aed");
    expect(tierLevelColor("gold")).toBe("var(--color-tier-gold)");
    expect(tierLevelColor(undefined)).toBeUndefined();
  });

  it("puts the custom hex on the chart row instead of the code fallback", () => {
    const rows = tierRows([{ code: "P1", label: "Platinum", count: 2, share: 100, colorKey: "#7c3aed" }]);
    expect(rows[0]?.color).toBe("#7c3aed");
  });
});
