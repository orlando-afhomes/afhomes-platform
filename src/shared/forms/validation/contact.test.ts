import { describe, expect, it } from "vitest";
import { validateFacebook, validateLandline } from "./contact";

const METRO_MANILA_MESSAGE = "Landline must be 8 digits for Metro Manila (02).";
const PROVINCIAL_MESSAGE = "Landline must be 7 digits for this area code.";
const DOMESTIC_MESSAGE = "Landline must be 7 to 10 digits.";

describe("validateLandline", () => {
  it("never blocks an empty optional value, with or without an area code", () => {
    expect(validateLandline("")).toBeNull();
    expect(validateLandline("   ")).toBeNull();
    expect(validateLandline("", "02")).toBeNull();
    expect(validateLandline("   ", "032")).toBeNull();
  });

  it("requires exactly 8 digits for Metro Manila (02)", () => {
    expect(validateLandline("81234567", "02")).toBeNull();
    expect(validateLandline("8123456", "02")).toBe(METRO_MANILA_MESSAGE);
    expect(validateLandline("812345678", "02")).toBe(METRO_MANILA_MESSAGE);
  });

  it("treats the bare 2 as Metro Manila too", () => {
    expect(validateLandline("81234567", "2")).toBeNull();
    expect(validateLandline("8123456", "2")).toBe(METRO_MANILA_MESSAGE);
  });

  it("requires exactly 7 digits for any other area code", () => {
    expect(validateLandline("8123456", "032")).toBeNull();
    expect(validateLandline("81234567", "032")).toBe(PROVINCIAL_MESSAGE);
    expect(validateLandline("812345", "032")).toBe(PROVINCIAL_MESSAGE);
    expect(validateLandline("8123456", "035")).toBeNull();
    expect(validateLandline("81234567", "035")).toBe(PROVINCIAL_MESSAGE);
  });

  it("keeps the 7 to 10 digit domestic range without an area code", () => {
    expect(validateLandline("8123456")).toBeNull();
    expect(validateLandline("8123456789")).toBeNull();
    expect(validateLandline("812345")).toBe(DOMESTIC_MESSAGE);
    expect(validateLandline("81234567890")).toBe(DOMESTIC_MESSAGE);
    expect(validateLandline("8123456", null)).toBeNull();
    expect(validateLandline("812345", null)).toBe(DOMESTIC_MESSAGE);
  });

  it("ignores separators and formatting when counting digits", () => {
    expect(validateLandline("8-123-4567", "02")).toBeNull();
    expect(validateLandline("812-3456", "032")).toBeNull();
  });
});

describe("validateFacebook", () => {
  it("never blocks an empty optional value", () => {
    expect(validateFacebook("")).toBeNull();
    expect(validateFacebook("   ")).toBeNull();
  });

  it("accepts a display name", () => {
    expect(validateFacebook("Juan Dela Cruz")).toBeNull();
    expect(validateFacebook("  Juan   Dela Cruz  ")).toBeNull();
    expect(validateFacebook("O'Brien-Smith Jr.")).toBeNull();
  });

  it("rejects a link or handle instead of a name", () => {
    expect(validateFacebook("facebook.com/juan.delacruz")).toBe("Enter the Facebook name, not a link.");
    expect(validateFacebook("https://facebook.com/juan")).toBe("Enter the Facebook name, not a link.");
    expect(validateFacebook("juan_delacruz")).toBe("Enter the Facebook name, not a link.");
  });

  it("requires at least two characters and caps the length at 50", () => {
    expect(validateFacebook("J")).toBe("Facebook name too short.");
    expect(validateFacebook("A".repeat(50))).toBeNull();
    expect(validateFacebook("A".repeat(51))).toBe("Facebook name too long (maximum 50 characters).");
  });
});
