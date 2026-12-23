/**
 * Plain-language text for OCR results on the customer application form (ported from the Salin web
 * client). Wording never claims verification: OCR only reads printed text.
 */
import type { ScanResult } from "./types";
import { MAPPER_REASONS } from "./draft-patch";

const SCAN_REASONS: Record<string, string> = {
  low_confidence: "The text looked unclear. Check it against the photo.",
  mixed_case: "Check the spelling against the photo.",
  unclear_characters: "Some characters could not be read. Check it against the card.",
  invalid_date: "The date could not be read reliably. Check it against the card.",
  invalid_format: "This could not be read reliably. Check it against the card.",
  conflict: "Different values were found. Check it against the card.",
  unexpected_extra_text: "Extra text was found near this field. Check it against the card.",
  layout_uncertain: "Card layout not recognised. Check it against the photo.",
  ambiguous_split: "The card prints first and middle names together. Check where they split.",
  generic_read: "Read from the card. Check it against the card.",
  name_spacing: "Names like DE LA / DELA are often misread. Check the spacing against the card.",
  second_reading: "Found on a second look. Check it against the card.",
  mrz_only: "Read from the passport code line, which drops Ñ and accents. Check it against the printed name.",
  check_digit: "The passport code line did not fully check out. Compare this with the page.",
  id_number_check: "This card's number has no check digit. Compare every digit with the card.",
  other_side: "Printed on the back of the card.",
  other_date: "This may be another date on the card, not the birth date. Check it against the card.",
  date_order: "The card prints this date in numbers only. Check which is the month and which is the day.",
};

const DEFAULT_REASON = "Check it against the card.";

/** Why a suggestion was not filled in automatically. */
export function reasonText(reason: string): string {
  return MAPPER_REASONS[reason] ?? SCAN_REASONS[reason] ?? DEFAULT_REASON;
}

const FIELD_LABELS: Record<string, string> = {
  firstName: "First name",
  middleName: "Middle name",
  noMiddleName: "No middle name",
  lastName: "Last name",
  suffix: "Suffix",
  gender: "Gender",
  dateOfBirth: "Date of birth",
  governmentIdType: "Government ID type",
  governmentIdNumber: "Government ID number",
  citizenshipCodes: "Citizenship",
  tinNumber: "TIN number",
  "address.street": "Street address",
  "address.province": "Province",
  "address.city": "City / Municipality",
  "address.barangay": "Barangay",
};

/** Form label for a draft key; supplementary-holder keys (`sec…`) use the same label. */
export function fieldLabel(field: string): string {
  const base = field.startsWith("sec") ? field[3]!.toLowerCase() + field.slice(4) : field;
  return FIELD_LABELS[base] ?? base;
}

const RETAKE_TIPS: Record<string, string> = {
  blur: "Hold the card steady and let the camera focus before you take the photo.",
  glare: "Tilt the card away from lamps and windows so there is no glare.",
  dark: "Use brighter, even light.",
  low_contrast: "Use brighter, even light.",
  low_resolution: "Move closer so the card fills most of the photo.",
  card_small: "Move closer so the card fills most of the photo.",
  no_text: "Show the front of the ID, filling the photo.",
};
const CHECKLIST = [
  "Keep all four corners of the card in view.",
  "Lay the card flat on a plain surface.",
];

/** Cards a managed ID type list may not have, by the number format only their issuer uses. */
const ISSUER_NUMBERS: Record<string, RegExp> = { "Pag-IBIG ID": /^\d{4}-\d{4}-\d{4}$/, "PhilHealth ID": /^\d{2}-\d{9}-\d$/ };

/** What a read shows about being the front of a real ID (see frontEvidence). */
export type FrontEvidence = {
  validIdNumber: boolean;
  fullFront?: boolean;
  /** The number of a card the ID type list may not have; it is then only offered, so it is not in the fill. */
  issuerNumber?: string;
  /** The card prints no birth date (Pag-IBIG). */
  noBirthDate?: boolean;
};

/**
 * Evidence that a read is the front of a real ID, from a fill made against an empty form with autoFill:
 * an ID number that passes the form's check for its type (or a TIN, or a Pag-IBIG or PhilHealth number in its
 * issuer's format), or the full set of front details (a name, a valid birth date, an ID number and an address;
 * the back of a card never carries all four).
 */
export function frontEvidence(result: ScanResult, fill: object, holder: "primary" | "supplementary"): FrontEvidence {
  const filled = fill as Record<string, unknown>;
  const has = (name: string) => filled[holder === "primary" ? name : `sec${name[0]!.toUpperCase()}${name.slice(1)}`] !== undefined;
  const printed = (name: "id_type" | "id_number" | "address") => {
    const field = result.fields[name];
    return field && field.state !== "absent" ? (field.value ?? "").trim() : "";
  };
  const seen = (name: "id_number" | "address") => printed(name) !== "";
  // A Postal ID name two reads do not agree on is only offered, but it is a name on the front all the same.
  const named = has("lastName") || has("firstName") || result.fields.surname?.reason === "name_misread";
  const issuer = ISSUER_NUMBERS[printed("id_type")]?.test(printed("id_number")) === true;
  return {
    validIdNumber: has("governmentIdNumber") || has("tinNumber") || issuer,
    fullFront: named && has("dateOfBirth") && seen("id_number") && seen("address"),
    ...(issuer ? { issuerNumber: printed("id_number") } : {}),
    ...(issuer && printed("id_type") === "Pag-IBIG ID" ? { noBirthDate: true } : {}),
  };
}

/** ID types whose card front may print no birth date (PRC since its 2019 redesign; some SSS cards). */
const NO_BIRTH_DATE = new Set(["PRC ID", "SSS ID"]);

/**
 * Auto capture keeps a photo only when the main details were read (a name and a birth date, with a valid ID
 * number or the full front) and read the same on two frames. On a PRC, SSS, Pag-IBIG or TIN card, which may print
 * no birth date, a name and a valid ID number are enough. Returns those details as one string to compare between
 * frames, or null when they are not all there.
 */
export function readSignature(fill: object, holder: "primary" | "supplementary", evidence: FrontEvidence): string | null {
  const filled = fill as Record<string, unknown>;
  const value = (name: string) => filled[holder === "primary" ? name : `sec${name[0]!.toUpperCase()}${name.slice(1)}`];
  const [lastName, firstName, dateOfBirth, idNumber, idType, tin] = ["lastName", "firstName", "dateOfBirth", "governmentIdNumber", "governmentIdType", "tinNumber"].map(value);
  if (lastName === undefined && firstName === undefined) return null;
  const noBirthDate = evidence.validIdNumber && (evidence.noBirthDate === true || tin !== undefined || (typeof idType === "string" && NO_BIRTH_DATE.has(idType)));
  if (dateOfBirth === undefined && !noBirthDate) return null;
  if (!evidence.validIdNumber && evidence.fullFront !== true) return null;
  return JSON.stringify([lastName ?? null, firstName ?? null, dateOfBirth ?? null, idNumber ?? tin ?? evidence.issuerNumber ?? null]);
}

export type ReadCheck = { clear: true; caution: string | null } | { clear: false; title: string; tips: string[] };

const CAUTION: Record<string, string> = {
  blur: "The photo was a little blurry",
  glare: "The photo had some glare",
  dark: "The photo was a little dark",
  low_contrast: "The photo was a little faint",
  low_resolution: "The photo was small",
};

/**
 * Decides whether a read may fill the form. The test is whether the read makes sense, not how the
 * photo looks: at least three main details (name, birth date, ID number...) must come back, and a
 * photo with glare, blur or similar must also show it is the front of an ID, by a recognised card
 * layout, an ID number valid for its type, or a full set of front-side details (a name, a valid
 * birth date, an ID number and an address; the back of a card never carries all four). Such a photo fills only values the engine did not
 * doubt (`caution`); the rest are offered. Anything else fills nothing and says how to retake.
 * `validIdNumber`: the read included an ID number that passes the form's check for its ID type.
 * `fullFront`: the read included a name and a birth date the form accepts, an ID number and an address.
 */
export function checkRead(result: ScanResult, evidence: FrontEvidence = { validIdNumber: false }): ReadCheck {
  const quality = result.quality ?? [];
  const level = result.readability?.level ?? "poor";
  if (level === "good") {
    if (quality.length === 0) return { clear: true, caution: null };
    const front = (result.mode === "profile" && result.profile?.detected === "match") || evidence.validIdNumber || evidence.fullFront === true;
    if (front) return { clear: true, caution: `${CAUTION[quality[0]!] ?? "The photo was not perfect"}, so check the details against the card.` };
  }
  const reasons = [...quality, ...(result.readability?.reasons ?? [])];
  const tips: string[] = [];
  for (const reason of reasons) {
    const tip = RETAKE_TIPS[reason];
    if (tip && !tips.includes(tip)) tips.push(tip);
  }
  for (const tip of CHECKLIST) if (tips.length < 3) tips.push(tip);
  return {
    clear: false,
    title: quality.length ? "The photo is not clear. Nothing was filled in." : "Not enough could be read from this photo. Nothing was filled in.",
    tips,
  };
}
