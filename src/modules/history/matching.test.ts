import { describe, expect, it } from "vitest";
import { matchName, normalizeName, placeholderCustomerNames, unmatchedSellers } from "./matching";

const known = [
  { id: "m1", displayName: "Ramon Villareal" },
  { id: "c1", displayName: "Ana M. Cruz" },
];

describe("name matching", () => {
  it("ignores case, extra spaces and punctuation", () => {
    expect(normalizeName("  Ana   M.  CRUZ ")).toBe("ana m cruz");
    expect(matchName("ana m. cruz", known)).toBe("c1");
  });

  it("returns null for a name that is not known or is empty", () => {
    expect(matchName("Juan Dela Cruz", known)).toBeNull();
    expect(matchName("   ", known)).toBeNull();
  });
});

describe("unmatched sellers", () => {
  it("lists each unknown seller once and keeps known ones out", () => {
    expect(unmatchedSellers(["Ramon Villareal", "Pedro Santos", "Pedro Santos"], known)).toEqual(["Pedro Santos"]);
  });

  it("reports nothing when every seller is known", () => {
    expect(unmatchedSellers(["Ramon Villareal"], known)).toEqual([]);
  });
});

describe("placeholder customers", () => {
  it("returns only customer names with no record yet", () => {
    expect(placeholderCustomerNames(["Ana M. Cruz", "Luz Abad"], known)).toEqual(["Luz Abad"]);
  });
});
