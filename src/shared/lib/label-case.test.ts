import { describe, expect, it } from "vitest";
import { labelCase } from "./label-case";

describe("labelCase", () => {
  it("starts every word with a capital letter", () => {
    expect(labelCase("referral form date")).toBe("Referral Form Date");
    expect(labelCase("Signed amendment reference")).toBe("Signed Amendment Reference");
  });

  it("keeps acronyms and the rest of each word as written", () => {
    expect(labelCase("BA override (PHP)")).toBe("BA Override (PHP)");
    expect(labelCase("TIN number")).toBe("TIN Number");
  });
});
