import type { BusinessAddress } from "@/modules/organization/types";

/** Trimmed split business address; a legacy single-string value keeps its text in the street part. */
export function normalizeBusinessAddress(value: unknown): BusinessAddress | null {
  if (!value) return null;
  if (typeof value === "string") {
    const street = value.trim();
    return street ? { street, province: "", city: "", barangay: "", postalCode: "" } : null;
  }
  if (typeof value !== "object") return null;
  const record = value as Partial<Record<keyof BusinessAddress, unknown>>;
  const text = (key: keyof BusinessAddress) => (typeof record[key] === "string" ? record[key].trim() : "");
  const next: BusinessAddress = {
    street: text("street"),
    province: text("province"),
    city: text("city"),
    barangay: text("barangay"),
    postalCode: text("postalCode"),
  };
  return next.street || next.province || next.city || next.barangay || next.postalCode ? next : null;
}

export function sameBusinessAddress(a: BusinessAddress | null, b: BusinessAddress | null): boolean {
  return (
    a?.street === b?.street &&
    a?.province === b?.province &&
    a?.city === b?.city &&
    a?.barangay === b?.barangay &&
    a?.postalCode === b?.postalCode
  );
}
