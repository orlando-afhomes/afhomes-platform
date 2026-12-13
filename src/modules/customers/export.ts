import type { PaymentScheme } from "@/modules/vip/types";
import type { Customer } from "./types";

export const CUSTOMER_EXPORT_COLUMNS = [
  "Customer ID", "First name", "Middle name", "Last name", "Suffix", "Birth date", "Gender", "Civil status",
  "Mobile number", "Email", "Address line 1", "Province", "City / Municipality", "Barangay", "Postal code",
  "VIP tier", "Payment scheme", "Contract classification", "Acquisition channel",
] as const;
export const MAX_EXPORT_ROWS = 5_000;

/** Protect exported text from being treated as a spreadsheet formula. */
function safeSpreadsheetText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function customerToExportRow(customer: Customer, schemes: readonly PaymentScheme[]): string[] {
  const scheme = schemes.find((item) => item.id === customer.paymentSchemeId);
  const values: Record<(typeof CUSTOMER_EXPORT_COLUMNS)[number], string> = {
    "Customer ID": customer.customerNumber ?? "",
    "First name": customer.firstName ?? "",
    "Middle name": customer.middleName ?? "",
    "Last name": customer.lastName ?? "",
    Suffix: customer.suffix ?? "",
    "Birth date": customer.dateOfBirth ?? "",
    Gender: customer.gender ?? "",
    "Civil status": customer.civilStatus ?? "",
    "Mobile number": customer.mobileNumber ?? "",
    Email: customer.email ?? "",
    "Address line 1": customer.address?.street ?? "",
    Province: customer.address?.province ?? "",
    "City / Municipality": customer.address?.city ?? "",
    Barangay: customer.address?.barangay ?? "",
    "Postal code": customer.address?.postalCode ?? "",
    "VIP tier": customer.vipPlan ?? "",
    "Payment scheme": scheme?.label ?? "",
    "Contract classification": customer.contractClassification === "S" ? "Standard" : customer.contractClassification === "N" ? "Non-Standard" : "",
    "Acquisition channel": customer.acquisitionChannel ?? "",
  };
  return CUSTOMER_EXPORT_COLUMNS.map((column) => safeSpreadsheetText(values[column]));
}
