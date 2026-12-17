/**
 * Example text shown inside an empty field. A field that does not pass its own `placeholder`
 * gets one from its label here (first matching rule wins), so no input is left blank.
 * Examples are made-up values. Add a rule when a new kind of field appears; `example-text.test.ts`
 * lists the labels the app uses. Date fields use the browser's own date format and are not covered.
 */
const RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [/e-?mail/i, "juan.delacruz@example.com"],
  [/confirm password/i, "Type the password again"],
  [/password/i, "At least 12 characters"],
  [/first name/i, "Juan"],
  [/middle name/i, "Santos"],
  [/last name/i, "Dela Cruz"],
  [/project name/i, "Alabang Heights"],
  [/promo name/i, "Weekend Dining Points"],
  [/reward (name|description)/i, "Free dinner for two"],
  [/product name/i, "Gold VIP"],
  [/venue name/i, "Hotspring Pool"],
  [/team name|^team$/i, "Team Alpha"],
  [/plan name/i, "4-Month Installment"],
  [/(guest|display) name|your name|^name$/i, "Juan Dela Cruz"],
  [/sales (vice director|manager)|senior sales manager|property owner|current parent|^member$|affected team/i, "Maria Santos"],
  [/signers/i, "Juan Dela Cruz, Maria Santos"],
  [/mobile/i, "0917 123 4567"],
  [/landline|telephone|contact number/i, "(042) 555 1234"],
  [/facebook/i, "Juan Dela Cruz"],
  [/\btin\b/i, "123-456-789"],
  [/id number/i, "1234-5678901-2"],
  [/zip/i, "4300"],
  [/^age$/i, "35"],
  [/no\.\/street|business address/i, "12 Mabini Street, Brgy. San Roque"],
  [/page address/i, "/experiences/hotspring"],
  [/image path/i, "/images/site/pool.webp"],
  [/image description/i, "Guests relaxing at the hot spring pool"],
  [/employed position|job position/i, "Sales Supervisor"],
  [/type of business|industry/i, "Retail"],
  [/occupation|^business$/i, "Sari-sari store owner"],
  [/citizenship/i, "Filipino"],
  [/referral reference/i, "RF-2026-0001 · dated 2026-12-01"],
  [/reference|receipt number|invoice|official receipt|\bor\b/i, "OR-2026-001234"],
  [/payment code/i, "T04"],
  [/product code/i, "G1"],
  [/customer id/i, "2026-0001"],
  [/\(%\)|percent/i, "5"],
  [/time \(hh:mm\)|^time$/i, "14:00"],
  [/hours/i, "48"],
  [/months?\b/i, "12"],
  [/years/i, "22"],
  [/number of installments/i, "4"],
  [/monthly payments/i, "6"],
  [/guests/i, "4"],
  [/extra cardholders/i, "1"],
  [/sort order/i, "1"],
  [/days/i, "30"],
  [/\(% of/i, "40"],
  [/pesos spent/i, "100"],
  [/cycles|per night|points per cycle|lifetime points|to use|point cost|per point/i, "500"],
  [/amount|price|fee|value|spen[dt]|refunded|total|installment|collections|money part|down payment|bill/i, "25,000.00"],
  [/closing seller/i, "Maria Santos"],
  [/card summary/i, "Relax and unwind at our hot spring resort"],
  [/highlight text/i, "Open daily from 8 AM to 10 PM"],
  [/other benefits/i, "Free breakfast for two on every stay"],
  [/overview/i, "A short introduction to this experience"],
  [/public summary/i, "Earn double points on weekend dining"],
  [/public terms/i, "Valid for dine-in only. Cannot be combined with other offers."],
  [/why no match/i, "No payment was found for this bank reference"],
  [/description/i, "A short description for staff and customers"],
  [/expiry date/i, "2028-11-24"],
  [/occasion/i, "Birthday dinner"],
  [/room type/i, "Deluxe Suite"],
  [/location/i, "Tagaytay"],
  [/category/i, "Dining"],
  [/unit or lot/i, "Block 3 Lot 12"],
  [/status label/i, "Now open"],
  [/highlight title|public title|^title$/i, "Weekend Spa Special"],
  [/subject/i, "Question about a bill"],
  [/result/i, "Matched to a payment"],
  [/reason/i, "Customer asked for a correction"],
  [/note|remarks?|comment/i, "Customer asked for a receipt copy"],
  [/search/i, "Juan Dela Cruz"],
];

/** Helper text under the receipt number field when the method is Cash. */
export const CASH_RECEIPT_HINT = "Payment reference is generated automatically.";

const RECEIPT_EXAMPLES: Readonly<Record<string, string>> = {
  Cash: "Assigned Automatically",
  "Bank Transfer": "Bank reference, e.g. FT26121301234",
  GCash: "GCash reference, e.g. 1023456789123",
  Maya: "Maya reference, e.g. 8F2A1B3C4D5E",
  Card: "Card slip approval no., e.g. 123456",
  Cheque: "Cheque number, e.g. 0001234567",
};

/** Example for the Invoice / Receipt number field, matching the chosen payment method. */
export function receiptNumberExample(method: string): string {
  return RECEIPT_EXAMPLES[method] ?? "OR-2026-001234";
}

/** An example for a field label, or undefined when no rule fits. */
export function exampleFor(label: string | undefined): string | undefined {
  const text = label?.trim();
  if (!text) return undefined;
  return RULES.find(([pattern]) => pattern.test(text))?.[1];
}
