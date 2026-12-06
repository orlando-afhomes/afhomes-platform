import { describe, expect, it } from "vitest";
import { normalizeBusinessAddress, sameBusinessAddress } from "./business-address";

const ADDRESS = {
  street: "12 Mabini Street",
  province: "Quezon",
  city: "San Antonio",
  barangay: "Bagong Niing",
  postalCode: "4324",
};

describe("normalizeBusinessAddress", () => {
  it("returns null for an empty value", () => {
    expect(normalizeBusinessAddress(null)).toBeNull();
    expect(normalizeBusinessAddress("")).toBeNull();
    expect(normalizeBusinessAddress({ street: "", province: "", city: "", barangay: "", postalCode: "" })).toBeNull();
  });

  it("trims every part", () => {
    expect(
      normalizeBusinessAddress({
        street: "  12 Mabini Street ",
        province: " Quezon",
        city: "San Antonio ",
        barangay: " Bagong Niing",
        postalCode: " 4324 ",
      }),
    ).toEqual(ADDRESS);
  });

  it("keeps a legacy single-string address in the street part", () => {
    expect(normalizeBusinessAddress("12 Mabini Street, San Antonio")).toEqual({
      street: "12 Mabini Street, San Antonio",
      province: "",
      city: "",
      barangay: "",
      postalCode: "",
    });
  });
});

describe("sameBusinessAddress", () => {
  it("compares every part", () => {
    expect(sameBusinessAddress(ADDRESS, { ...ADDRESS })).toBe(true);
    expect(sameBusinessAddress(ADDRESS, { ...ADDRESS, city: "Candelaria" })).toBe(false);
    expect(sameBusinessAddress(null, null)).toBe(true);
    expect(sameBusinessAddress(null, ADDRESS)).toBe(false);
  });
});
