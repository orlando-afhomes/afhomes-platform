/**
 * Tuning aid, off unless OCR_LAYOUT_LOG=1 (local testing only). Logs the shape of each line the reader saw with
 * every value masked: letters become x, digits 9. Only known card label words stay readable, so the log shows
 * where a card prints its labels and values without any name, number, date or address. Words that can also be a
 * name part (NG, PIN, PAG, MID, CODE, TIN) or that show the holder's sex (MALE, FEMALE) are masked like values.
 */
const LABELS = new Set([
  "REPUBLIC", "PHILIPPINES", "PILIPINAS", "REPUBLIKA", "OF", "THE", "AND", "ID", "CARD", "NO", "NUMBER",
  "NAME", "SURNAME", "LAST", "FIRST", "GIVEN", "MIDDLE", "NAMES", "APELYIDO", "PANGALAN", "GITNANG",
  "DATE", "BIRTH", "BIRTHDAY", "DOB", "PETSA", "KAPANGANAKAN", "SEX", "KASARIAN",
  "ADDRESS", "TIRAHAN", "NATIONALITY", "CITIZENSHIP", "PHL", "FILIPINO", "PLACE", "ISSUE", "ISSUED", "VALID",
  "UNTIL", "EXPIRY", "EXPIRATION", "SIGNATURE", "BLOOD", "TYPE", "HEIGHT", "WEIGHT", "CIVIL", "STATUS",
  "POSTAL", "IDENTITY", "PHLPOST", "PRN", "PHILHEALTH", "HEALTH", "INSURANCE", "CORPORATION", "MEMBER",
  "SSS", "SOCIAL", "SECURITY", "SYSTEM", "UMID", "UNIFIED", "MULTI", "PURPOSE", "CRN", "PRC", "PROFESSIONAL",
  "REGULATION", "COMMISSION", "REGISTRATION", "VOTER", "VOTERS", "COMELEC", "PRECINCT", "TAXPAYER",
  "BUREAU", "INTERNAL", "REVENUE", "IBIG", "LICENSE", "LICENCE", "DRIVER", "DRIVERS", "AGENCY",
  "CONDITIONS", "RESTRICTIONS", "EYES", "COLOR", "BRGY", "BARANGAY", "CITY", "PROVINCE", "PUROK",
]);

export function maskLine(text: string): string {
  return text.replace(/[\p{L}\p{N}]+/gu, (word) => (LABELS.has(word.toUpperCase()) ? word.toUpperCase() : word.replace(/\p{L}/gu, "x").replace(/\p{N}/gu, "9")));
}

export function layoutLogEnabled(): boolean {
  return process.env.OCR_LAYOUT_LOG === "1" && process.env.NODE_ENV !== "production";
}
