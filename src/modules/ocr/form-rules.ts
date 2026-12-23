/**
 * The customer form's own rules, as the OCR draft patch needs them. Everything here delegates to the
 * platform originals, so a value OCR fills always passes the form's validation.
 */
import { manilaToday as manilaDate } from "@/modules/accreditation/dates";
import { validateCustomerField } from "@/modules/customers/field-validation";
import { GOV_ID_OPTIONS as GOV_ID_ENTRIES } from "@/modules/sales-network/accredited-seller";
import { validateGovIdNumber, validateTinNumber } from "@/shared/forms/validation/identification";
import { SUFFIX_OPTIONS, validatePersonName, type NameSuffix } from "@/shared/forms/validation/person-name";
import { MAX_STREET_LENGTH } from "@/shared/utils/input-sanitizers";

export { MAX_STREET_LENGTH, validateGovIdNumber, validatePersonName, validateTinNumber, type NameSuffix };

export const SUFFIX_VALUES: readonly NameSuffix[] = SUFFIX_OPTIONS.map((option) => option.value);
export const GOV_ID_OPTIONS: readonly string[] = GOV_ID_ENTRIES.map((option) => option.value);
export const PHILIPPINE_CITIZENSHIP = { code: "PH", nationality: "Filipino" } as const;

export function manilaToday(): string {
  return manilaDate();
}

/** Required birth date, checked exactly as the customer form checks it. */
export function validateBirthDate(value: string, today: string): string | null {
  return validateCustomerField("dateOfBirth", value, { today });
}

/** Case, accent and spacing-insensitive key for matching OCR text against PSGC place names. */
export function normalizePlaceKey(value: string): string {
  return String(value ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
}
