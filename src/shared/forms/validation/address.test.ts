import { describe, expect, it } from "vitest";
import { validateBusinessAddressParts } from "./address";

describe("validateBusinessAddressParts", () => {
  it("accepts an empty optional address", () => {
    expect(validateBusinessAddressParts(undefined)).toBeNull();
    expect(validateBusinessAddressParts(null)).toBeNull();
    expect(validateBusinessAddressParts({})).toBeNull();
    expect(validateBusinessAddressParts({ street: "", province: "", city: "", barangay: "", postalCode: "" })).toBeNull();
  });

  it("accepts a clean split address", () => {
    expect(
      validateBusinessAddressParts({
        street: "12 Mabini Street",
        province: "Quezon",
        city: "San Antonio",
        barangay: "Bagong Niing",
        postalCode: "4324",
      }),
    ).toBeNull();
  });

  it("rejects a ZIP that is not four digits", () => {
    expect(validateBusinessAddressParts({ postalCode: "432" })).toBe("Business ZIP code must be 4 digits.");
    expect(validateBusinessAddressParts({ postalCode: "43245" })).toBe("Business ZIP code must be 4 digits.");
  });

  it("rejects parts over their length limits", () => {
    expect(validateBusinessAddressParts({ street: "A".repeat(161) })).toBe("Business street must be 160 characters or fewer.");
    expect(validateBusinessAddressParts({ province: "A".repeat(101) })).toBe("Business province must be 100 characters or fewer.");
    expect(validateBusinessAddressParts({ city: "A".repeat(101) })).toBe("Business city must be 100 characters or fewer.");
    expect(validateBusinessAddressParts({ barangay: "A".repeat(101) })).toBe("Business barangay must be 100 characters or fewer.");
  });
});
