/**
 * Maps an OCR scan result onto the AF Homes staff customer application form (CustomerDraft in the
 * platform's src/panels/admin/components/customer-draft.ts). The form does not change to fit the
 * engine: every key here is a real draft key, and nothing goes into `fill` unless it would pass the
 * form's own validation (see platform/form-rules.ts).
 *
 * Rules:
 * - `fill` holds only values the host may write into EMPTY fields. A field that already has a value
 *   is never overwritten: a different scanned value becomes a suggestion ("already_filled").
 * - `suggestions` are one-tap offers; the person decides. Review-state scan values always land here.
 * - Prefix and civil status are never touched (not on IDs). "No middle name" is only suggested.
 * - Selects (governmentIdType, province, city, barangay, citizenship) are filled only with a value
 *   from their own option list. Postal code is left to the platform, which derives it.
 * - OCR reads printed text; it is not identity verification.
 */
import type { ScanField, ScanResult } from "./types";
import {
  GOV_ID_OPTIONS, MAX_STREET_LENGTH, PHILIPPINE_CITIZENSHIP, SUFFIX_VALUES, manilaToday, normalizePlaceKey,
  validateBirthDate, validateGovIdNumber, validatePersonName, validateTinNumber, type NameSuffix,
} from "./form-rules";

export type Holder = "primary" | "supplementary";

export type AddressValue = { street: string; province: string; city: string; barangay: string; postalCode: string };

/** The holder fields of the platform's CustomerDraft that OCR can help with (primary names). */
export type HolderFields = {
  firstName: string;
  middleName: string;
  noMiddleName: boolean;
  lastName: string;
  suffix: string;
  gender: string;
  dateOfBirth: string;
  address: AddressValue;
  governmentIdType: string;
  governmentIdNumber: string;
  citizenship: string;
  citizenshipCodes: string[];
  tinNumber: string;
};

type BaseKey = keyof HolderFields;
type SecKey<K extends string> = `sec${Capitalize<K>}`;
/** Real CustomerDraft keys: the primary names, and the `sec…` mirror for the supplementary holder. */
export type DraftFields = HolderFields & { [K in BaseKey as SecKey<K>]: HolderFields[K] };

export type DraftFill = Partial<Omit<DraftFields, "address" | "secAddress">> & {
  /** Only the address parts to set; the host merges them into the existing address object. */
  address?: Partial<AddressValue>;
  secAddress?: Partial<AddressValue>;
};

export type Suggestion = {
  /** A CustomerDraft key, or "address.street"-style path for an address part. */
  field: string;
  value: string | boolean | string[];
  /** A scan reason (web/autofill.js REASONS) or one of the mapper reasons in MAPPER_REASONS. */
  reason: string;
  /** Display text when `value` is not human-readable (citizenship codes). */
  label?: string;
};

export type DraftPatch = { fill: DraftFill; suggestions: Suggestion[] };

/** Platform PSGC lookups (src/shared/data/philippine-locations.ts); pass the real ones in the app. */
export type Places = {
  listProvinces(): string[];
  listCities(province: string): string[];
  listBarangays(province: string, city: string): string[];
};

export type MapOptions = {
  holder: Holder;
  /** Current form values; leave out for an empty form. */
  draft?: Partial<DraftFields>;
  /** Without it, the address is only ever offered as a street suggestion. */
  places?: Places;
  /** Active options of the "gov-id-type" reference list; defaults to the platform seed list. */
  govIdTypes?: readonly string[];
  /** YYYY-MM-DD in Asia/Manila; defaults to today there. */
  today?: string;
  /**
   * The photo was judged clear (see isClearRead): fill every value that passes the form's own rules,
   * not only the ones the engine was certain of. Values that break a form rule, conflict, or need a
   * choice the card cannot make (ID type not in the list, a possible initial) are still only offered.
   */
  autoFill?: boolean;
  /**
   * With autoFill: the photo had glare, blur or similar but the read still made sense. Values whose
   * characters the engine doubted are then offered instead of filled.
   */
  cautious?: boolean;
};

/** Reasons that mean single characters may be misread; a cautious auto-fill offers these instead. */
const CHARACTER_DOUBT = new Set(["low_confidence", "unclear_characters", "invalid_date", "invalid_format", "mixed_case"]);

/** Whether an unsure reading may still be filled: auto-fill is on and the reason is not one that always needs a person. */
function trustedReading(options: { autoFill?: boolean; cautious?: boolean }, reason: string | undefined): boolean {
  const why = reason ?? "";
  return options.autoFill === true && !ALWAYS_OFFER.has(why) && !(options.cautious === true && CHARACTER_DOUBT.has(why));
}

/**
 * Reasons that keep a value out of the form even when the photo is clear. "other_date": a date that may be the
 * card's registration or validity date, not the birth date. "date_order": a date in numbers whose day and month
 * could be swapped.
 */
const ALWAYS_OFFER = new Set(["date_order", "middle_initial", "form_rule", "id_type_mismatch", "type_unknown", "no_matching_type", "already_filled", "suffix_uncertain", "conflict", "number_format", "number_misread", "name_misread", "other_date"]);

/** Plain-language meanings for the reasons this mapper adds on top of the scan reasons. */
export const MAPPER_REASONS: Record<string, string> = {
  already_filled: "This box already has a value. The ID shows something different.",
  form_rule: "The form would not accept this value as read. Check and correct it.",
  no_matching_type: "This ID type is not in the list. Choose the closest type.",
  id_type_mismatch: "The ID type chosen does not match the card that was read.",
  type_unknown: "Choose the ID type first, then check this number.",
  number_format: "Guessed from the ID number's format. Check the ID type on the card.",
  number_misread: "A digit may be missing or extra. Check the number against the card.",
  name_misread: "A letter in this name may be misread. Check the spelling against the card.",
  address_barangay_unsure: "The barangay was not read exactly. Check it against the card.",
  street_misread: "A letter or number here may be misread. Check it against the card.",
  address_street_unsure: "The barangay could not be found, so this may still include it. Check it against the card.",
  address_not_matched: "The address could not be matched to the province, city and barangay lists.",
  middle_initial: "The card prints only the middle initial. Enter the full middle name.",
  suffix_uncertain: "This may be a name suffix or an initial. Check it.",
};

const ID_TYPE_MAP: Record<string, string> = {
  "philsys national id": "Philippine National ID",
  "philsys id": "Philippine National ID",
  "philippine national id": "Philippine National ID",
  "philippine identification card": "Philippine National ID",
  "philippine passport": "Passport",
  passport: "Passport",
  "lto driver's license": "Driver's License",
  "driver's license": "Driver's License",
  "sss id": "SSS ID",
  "gsis id": "GSIS ID",
  umid: "UMID",
  "prc id": "PRC ID",
  "voter's id": "Voter's ID",
  "postal id": "Postal ID",
  "philhealth id": "PhilHealth ID",
  "pag-ibig id": "Pag-IBIG ID",
  "tin id": "TIN ID",
};
const TIN_CARD = "tin id";
/** A TIN printed with its 3- or 5-digit branch code after it; the form's TIN is the 9-digit number only. */
const TIN_WITH_BRANCH = /^(\d{3})[-\s.]?(\d{3})[-\s.]?(\d{3})[-\s.]?(?:\d{3}|\d{5})$/;
/** Number layouts that belong to one card type only (salin/generic.py NUMBER_FORMATS). */
const NUMBER_TYPES: ReadonlyArray<[RegExp, string]> = [
  [/^\d{2}-\d{9}-\d$/, "PhilHealth ID"],
  [/^\d{4}-\d{7}-\d$/, "UMID"],
  [/^\d{2}-\d{7}-\d$/, "SSS ID"],
  [/^\d{4}-\d{4}-\d{4}-\d{4}$/, "PhilSys ID"],
];

const LTO_NUMBER = /^[A-Z]\d{2}-\d{2}-\d{6}$/;

const SUFFIX_MAP: Record<string, NameSuffix> = { JR: "Jr.", SR: "Sr.", II: "II", III: "III", IV: "IV", V: "V" };
const FILIPINO = new Set(["FILIPINO", "PILIPINO", "PHILIPPINE", "PHL"]);

type Candidate = { key: BaseKey; value: string | boolean | string[]; sure: boolean; reason: string; label?: string };

const empty = (v: unknown): boolean =>
  v === undefined || v === null || v === false || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && v.length === 0);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const usable = (f: ScanField | undefined): f is ScanField & { value: string } =>
  !!f && f.state !== "absent" && typeof f.value === "string" && f.value.trim() !== "";

function draftKey(holder: Holder, key: BaseKey): keyof DraftFields {
  return (holder === "primary" ? key : `sec${key[0]!.toUpperCase()}${key.slice(1)}`) as keyof DraftFields;
}

/** Removes a trailing name suffix ("JR", "JR.", "III") from a printed name part. */
export function splitSuffix(name: string): { name: string; suffix: NameSuffix | null } {
  const tokens = name.trim().replace(/,\s*$/, "").split(/\s+/);
  if (tokens.length < 2) return { name: name.trim(), suffix: null };
  const last = tokens[tokens.length - 1]!.toUpperCase().replace(/[.,]+$/, "");
  const suffix = SUFFIX_MAP[last] ?? null;
  if (!suffix) return { name: name.trim(), suffix: null };
  return { name: tokens.slice(0, -1).join(" ").replace(/,\s*$/, "").trim(), suffix };
}

/** One key for a type's name, with or without "ID", and for the short key Settings once stored for it ("pag_ibig_id"). */
const typeKey = (type: string) => type.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/id$/, "");

export function mapIdType(printed: string, options: readonly string[]): { value: string | null; label: string } {
  const mapped = ID_TYPE_MAP[printed.trim().toLowerCase()];
  return { value: (mapped && options.find((option) => typeKey(option) === typeKey(mapped))) || null, label: printed.trim() };
}

function findIn(list: readonly string[], text: string): string | null {
  const key = normalizePlaceKey(text);
  return key ? (list.find((entry) => normalizePlaceKey(entry) === key) ?? null) : null;
}

/** Card labels that OCR sometimes reads onto the end of the address row (e.g. LTO "Expiration Date"). */
const LABEL_TAIL = new RegExp(
  "\\s*\\b(expiration date|expiry date|date of expiry|valid until|agency code|blood type|eyes? colou?r|" +
  "licen[cs]e no\\b|licen[cs]e number|date of birth|restrictions?|conditions?|signature)\\b.*$", "i");

/** The label under the ePhilID address, its first word often misread ("ePhillD Generation Date"). */
const EPHILID_TAIL = /\s*\be?\s?phil\w*\s+generation date\b.*$/i;
/** How the National ID ends a Metro Manila address ("NCR, SECOND DISTRICT"); the PSGC list has it as a province. */
const NCR_DISTRICT = /\bNCR,?\s*(?:CITY OF MANILA,?\s*)?(?:FIRST|SECOND|THIRD|FOURTH)\s+DISTRICT\b.*$/i;

/** The printed address without trailing card labels and punctuation. */
export function cleanAddress(text: string): string {
  return text.replace(LABEL_TAIL, "").replace(EPHILID_TAIL, "").replace(/[\s,;:.-]+$/, "").trim();
}

const wordKey = (word: string) => word.toUpperCase().replace(/[^A-Z0-9Ñ]/g, "");

/**
 * A soft photo can merge the rows above the address (the name label and the cardholder's name) into it.
 * Drops everything up to the last run of two or more of the cardholder's own name words when it reads as
 * a header (no house number before it, or the full name at the very start), and a leading "Address" label.
 * A street named like the cardholder ("BLK 1 JUAN LUNA ST") keeps its words.
 */
export function dropNameHead(text: string, fields: ScanResult["fields"]): string {
  const names = new Set(
    [fields.surname, fields.given_names, fields.middle_name]
      .flatMap((field) => (field?.value && field.state !== "absent" ? field.value.split(/[\s,]+/) : []))
      .map(wordKey).filter((word) => word.length >= 2),
  );
  const words = text.split(/\s+/).filter(Boolean);
  let cut = -1;
  for (let start = 0; start < words.length; start++) {
    let end = start;
    while (end < words.length && names.has(wordKey(words[end]!))) end++;
    const run = end - start;
    const head = words.slice(0, start);
    // Label junk before the name has no house number; a name at the very start must be the full name.
    const header = start > 0 ? !head.some((word) => /\d/.test(word)) : run >= 3;
    if (run >= 2 && header && end < words.length) cut = end - 1;
    if (end > start) start = end - 1;
  }
  const rest = cut >= 0 ? words.slice(cut + 1) : words;
  // The label itself, maybe with one letter misread ("ADORESS").
  if (rest.length > 1 && editDistance(rest[0]!.toLowerCase().replace(/[^a-z]/g, ""), "address") <= 1) rest.shift();
  return rest.join(" ");
}

const placeKey = (text: string) => normalizePlaceKey(text.replace(/[.,]/g, " "));
const cityKey = (text: string) => placeKey(text).replace(/^city of /, "").replace(/ city$/, "");
/**
 * "Brgy.", also with a stray mark, letter or digit before it, or a letter misread ("BRGY-", "FBRGY.", "BRCV", "8RGY.",
 * "BARANGAV"). "Balangay" is a barangay's own name.
 */
const isBarangayWord = (word: string) => {
  const key = wordKey(word);
  return /^(?:[A-Z0-9]?[B8]R[G6CQO0][YV]{1,2}|BRG|BGY)$/.test(key) || (key.length >= 7 && key !== "BALANGAY" && editDistance(key, "BARANGAY") <= 1);
};
/** The label printed or read without a space before the name ("BRGY.DILA", "BRGYDILA"): the name must not lose its first word to it. */
const GLUED_LABEL = /(?<![\p{L}\d])([A-Z]?BRGY(?=[\p{L}\d]{2})|(?:[A-Z]?BRGY|BGY|BARANGAY)[^\p{L}\d\s]+(?=[\p{L}\d]))/giu;
/** A ZIP code, or the newer Postal ID's post office code: two letters and five digits, some maybe misread ("LG4D021", "L640021", "1640021"). */
const isPostCode = (word: string) => {
  const key = wordKey(word);
  return /^(?:\d{4}|16\d{5})$/.test(word) || (/^[A-Z][A-Z6][0-9ODQILSBZ]{4,7}$/.test(key) && !/^(?:BL|BK|PH|NO)\d/.test(key) && (key.match(/\d/g) ?? []).length >= 3);
};

/** Longest run of trailing words (at most 6) that names a list entry. */
function trailing(words: string[], list: readonly string[], key: (t: string) => string): { name: string; rest: string[] } | null {
  for (let n = Math.min(6, words.length); n >= 1; n--) {
    const k = key(words.slice(-n).join(" "));
    const name = k ? list.find((entry) => key(entry) === k) : undefined;
    if (name) return { name, rest: words.slice(0, -n) };
  }
  return null;
}

type PlaceMatch = { value: Omit<AddressValue, "postalCode">; unsure: Set<"barangay" | "street"> };

function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]!;
}

/** Whether two keys are within a letter or two, as a photo misreads them; short ones are never near. */
const isNear = (entry: string, k: string) => k.length >= 5 && editDistance(entry, k) <= (k.length >= 9 ? 2 : 1);

/** The one list entry within a letter or two of the text (a photo misread), or null when none or several are. */
function nearIn(list: readonly string[], text: string, key: (t: string) => string): string | null {
  const k = key(text);
  const hits = list.filter((entry) => isNear(key(entry), k));
  return hits.length === 1 ? hits[0]! : null;
}

/** Trailing words (at most 4) that nearly name exactly one list entry. */
function nearTrailing(words: string[], list: readonly string[], key: (t: string) => string): { name: string; rest: string[] } | null {
  for (let n = Math.min(4, words.length); n >= 1; n--) {
    const name = nearIn(list, words.slice(-n).join(" "), key);
    if (name) return { name, rest: words.slice(0, -n) };
  }
  return null;
}

/** Whether more words than the match took nearly name a longer entry: one of them may be a misread word of that name. */
function longerNear(words: string[], list: readonly string[], key: (t: string) => string, hit: { name: string; rest: string[] }): boolean {
  const longer = list.map(key).filter((entry) => entry.length > key(hit.name).length + 1);
  for (let n = words.length - hit.rest.length + 1; n <= Math.min(6, words.length); n++) {
    const k = key(words.slice(-n).join(" "));
    if (longer.some((entry) => isNear(entry, k))) return true;
  }
  return false;
}

/** Takes lone marks ("-", ":") off the end. */
function dropMarks(words: string[]): void {
  while (words.length && !wordKey(words[words.length - 1]!)) words.pop();
}

/** Address printed without commas ("PUROK 1 DILA SANTA ROSA LAGUNA"): match province, city, barangay from the end. */
function matchWords(text: string, places: Places): PlaceMatch | null {
  const words = text.replace(/,/g, " ").split(/\s+/).filter(Boolean);
  if (words.length && /^\d{4}$/.test(words[words.length - 1]!)) words.pop();
  let province: string | null = null, city: { name: string; rest: string[] } | null = null;
  const p = trailing(words, places.listProvinces(), placeKey);
  if (p) {
    province = p.name;
    city = trailing(p.rest, places.listCities(province), cityKey);
  } else {
    // No province printed (common in Metro Manila): accept a city found in exactly one province.
    const hits = places.listProvinces().flatMap((name) => {
      const c = trailing(words, places.listCities(name), cityKey);
      return c ? [{ province: name, c }] : [];
    });
    if (hits.length === 1) { province = hits[0]!.province; city = hits[0]!.c; }
  }
  if (!province || !city || longerNear(p ? p.rest : words, places.listCities(province), cityKey, city)) return null;
  dropMarks(city.rest);
  // Right after "Brgy." stands the barangay, not the city: the city was not read.
  if (city.rest.length && isBarangayWord(city.rest[city.rest.length - 1]!)) return null;
  // The Postal ID prints the ZIP code or a post office code before the city; the first word of an address is a house number.
  if (city.rest.length > 1 && isPostCode(city.rest[city.rest.length - 1]!)) city.rest.pop();
  dropMarks(city.rest);
  const barangays = places.listBarangays(province, city.name);
  const exact = trailing(city.rest, barangays, (t) => placeKey(t));
  const near = exact ? null : nearTrailing(city.rest, barangays, (t) => placeKey(t));
  const hit = exact ?? near;
  // Without a province, only the barangay shows that the last words name the city and not a street or a barangay.
  if (!p && !hit) return null;
  const unsure = new Set<"barangay" | "street">();
  if (near) unsure.add("barangay");
  // No barangay found: the province and city still come off the street, and the rest is only offered.
  if (!hit) unsure.add("street");
  const rest = [...hit?.rest ?? city.rest];
  dropMarks(rest);
  if (rest.length && isBarangayWord(rest[rest.length - 1]!)) rest.pop();
  dropMarks(rest);
  // Words between the "Brgy." label and the match belong to the barangay's name, and so may a misread word right
  // before the match: another barangay may end alike.
  if (hit && (rest.some(isBarangayWord) || longerNear(city.rest, barangays, placeKey, hit))) { unsure.add("barangay"); unsure.add("street"); }
  const street = rest.join(" ").replace(/[\s,]+$/, "");
  if (street.length > MAX_STREET_LENGTH) return null;
  return { value: { street, province, city: city.name, barangay: hit?.name ?? "" }, unsure };
}

/**
 * Structured address only when province, city and barangay each match a PSGC list entry exactly
 * (case and accents ignored, as the platform's lookups do). Reads "street…, barangay, city,
 * province[ ZIP]", or the same parts printed without commas, as on licences. Anything else
 * returns null and the whole address stays a street suggestion.
 */
export function matchAddress(text: string, places: Places): Omit<AddressValue, "postalCode"> | null {
  const found = matchPlaces(text, places);
  return found && found.unsure.size === 0 ? found.value : null;
}

/**
 * As matchAddress, but also when the province and city match and the barangay is only nearly matched (a
 * misread letter) or not found. Those parts are listed in `unsure`: offered for the person to confirm, never filled.
 */
export function matchPlaces(text: string, places: Places): PlaceMatch | null {
  const cleaned = cleanAddress(text).replace(NCR_DISTRICT, "METRO MANILA").replace(GLUED_LABEL, "$1 ");
  return matchCommas(cleaned, places) ?? matchWords(cleaned, places);
}

function matchCommas(text: string, places: Places): PlaceMatch | null {
  const parts = text.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  parts[parts.length - 1] = parts[parts.length - 1]!.replace(/\s*\b\d{4}$/, "").trim();
  if (!parts[parts.length - 1]) parts.pop();
  if (parts.length < 4) return null;
  const province = findIn(places.listProvinces(), parts[parts.length - 1]!);
  if (!province) return null;
  const city = findIn(places.listCities(province), parts[parts.length - 2]!);
  if (!city) return null;
  const barangayText = parts[parts.length - 3]!.replace(/^(brgy\.?|barangay)\s+/i, "");
  const barangays = places.listBarangays(province, city);
  const exact = findIn(barangays, barangayText);
  const barangay = exact ?? nearIn(barangays, barangayText, placeKey);
  if (!barangay) return null;
  const street = parts.slice(0, -3).join(", ");
  if (!street || street.length > MAX_STREET_LENGTH) return null;
  return { value: { street, province, city, barangay }, unsure: new Set(exact ? [] : ["barangay"]) };
}

/** A name without the stray marks a photo adds around it ("GONZALES -"); a closing period may belong to a suffix. */
const trimName = (text: string) => text.replace(/^[\s.'’-]+|[\s'’-]+$/g, "");
/** "JUAN PEDRO A.": given names, then the middle initial. A lone V may be a suffix instead. */
const WITH_INITIAL = /^(.{2,}?)\s+([A-UW-ZÑ]\.)$/;
/** A middle name printed as an initial only ("S."). */
const INITIAL_ONLY = /^[A-ZÑ]\.$/;

function nameCandidates(scanned: ScanResult["fields"]): Candidate[] {
  const out: Candidate[] = [];
  const fields = Object.fromEntries((["surname", "given_names", "middle_name"] as const).map((key) => {
    const field = scanned[key];
    return [key, usable(field) ? { ...field, value: trimName(field.value) } : field];
  }));
  let suffix: { value: NameSuffix; sure: boolean; reason: string } | null = null;
  const printsInitial = fields.given_names?.reason === "ambiguous_split" && !usable(fields.middle_name) && fields.middle_name?.state !== "absent";
  const nameField = (scan: ScanField | undefined, key: BaseKey, label: string) => {
    if (!usable(scan)) return;
    const split = splitSuffix(scan.value);
    if (split.suffix) {
      const uncertain = split.suffix === "V"; // a lone V may be an initial
      const sure = scan.state === "prefill" && !uncertain && suffix === null;
      suffix = suffix ? { ...suffix, sure: false, reason: "conflict" }
        : { value: split.suffix, sure, reason: uncertain ? "suffix_uncertain" : (scan.reason ?? "") };
    }
    let value = split.suffix === "V" ? scan.value.trim() : split.name;
    const initial = key === "firstName" && printsInitial ? WITH_INITIAL.exec(value) : null;
    if (initial) {
      value = initial[1]!;
      out.push({ key: "middleName", value: initial[2]!, sure: false, reason: "middle_initial" });
    }
    const valid = validatePersonName(value, label) === null;
    out.push({ key, value, sure: scan.state === "prefill" && valid, reason: valid ? (scan.reason ?? "") : "form_rule" });
  };
  nameField(fields.surname, "lastName", "Last name");
  nameField(fields.given_names, "firstName", "First name");
  const middle = fields.middle_name;
  if (usable(middle)) {
    const value = middle.value.trim();
    const valid = validatePersonName(value, "Middle name") === null;
    const initial = INITIAL_ONLY.test(value.toUpperCase());
    out.push({ key: "middleName", value, sure: middle.state === "prefill" && valid && !initial, reason: !valid ? "form_rule" : initial ? "middle_initial" : (middle.reason ?? "") });
  } else if (middle?.state === "absent") {
    out.push({ key: "noMiddleName", value: true, sure: false, reason: middle.reason ?? "not_printed" });
  }
  const s = suffix as { value: NameSuffix; sure: boolean; reason: string } | null;
  if (s && SUFFIX_VALUES.includes(s.value)) out.push({ key: "suffix", value: s.value, sure: s.sure, reason: s.reason });
  return out;
}

export function toCustomerDraftPatch(scan: ScanResult, options: MapOptions): DraftPatch {
  const { holder } = options;
  const draft = options.draft ?? {};
  const govIdTypes = options.govIdTypes ?? GOV_ID_OPTIONS;
  const today = options.today ?? manilaToday();
  const fields = scan.fields ?? {};
  const current = (key: BaseKey): unknown => draft[draftKey(holder, key)];
  const trusted = (reason: string | undefined) => trustedReading(options, reason);
  const candidates: Candidate[] = nameCandidates(fields);

  const sex = fields.sex;
  if (usable(sex)) {
    const gender = ({ M: "Male", F: "Female" } as Record<string, string>)[sex.value.trim().toUpperCase()];
    if (gender) candidates.push({ key: "gender", value: gender, sure: sex.state === "prefill", reason: sex.reason ?? "" });
  }

  const birth = fields.birth_date;
  if (usable(birth)) {
    const valid = validateBirthDate(birth.value, today) === null;
    candidates.push({ key: "dateOfBirth", value: birth.value.trim(), sure: birth.state === "prefill" && valid, reason: valid ? (birth.reason ?? "") : "form_rule" });
  }

  const nationality = fields.nationality;
  if (usable(nationality)) {
    const filipino = FILIPINO.has(nationality.value.trim().toUpperCase());
    if (filipino) {
      candidates.push({ key: "citizenshipCodes", value: [PHILIPPINE_CITIZENSHIP.code], sure: nationality.state === "prefill",
        reason: nationality.reason ?? "", label: PHILIPPINE_CITIZENSHIP.nationality });
    }
  }

  // ID type first: the number is checked against the type the form will hold.
  let idTypeField = fields.id_type;
  if (!usable(idTypeField) && usable(fields.id_number)) {
    // The card's own words were not read (small or sideways print): the number's format names the type.
    const printed = fields.id_number.value.trim();
    const guess = NUMBER_TYPES.find(([pattern]) => pattern.test(printed));
    if (guess) idTypeField = { value: guess[1], state: "review", reason: "number_format" };
  }
  let scannedType: string | null = null;
  let typeSure = false;
  const isTinCard = usable(idTypeField) && idTypeField.value.trim().toLowerCase() === TIN_CARD;
  if (usable(idTypeField)) {
    const mapped = mapIdType(idTypeField.value, govIdTypes);
    if (mapped.value) {
      scannedType = mapped.value;
      typeSure = idTypeField.state === "prefill" || trusted(idTypeField.reason);
      candidates.push({ key: "governmentIdType", value: mapped.value, sure: typeSure, reason: idTypeField.reason ?? "" });
    } else if (!isTinCard && govIdTypes.includes("Other")) {
      candidates.push({ key: "governmentIdType", value: "Other", sure: false, reason: "no_matching_type", label: mapped.label });
    }
  }

  const number = fields.id_number;
  if (usable(number)) {
    const printed = number.value.trim().toUpperCase();
    const branch = isTinCard ? TIN_WITH_BRANCH.exec(printed) : null;
    const value = branch ? branch.slice(1, 4).join("-") : printed;
    if (isTinCard) {
      const valid = validateTinNumber(value) === null;
      candidates.push({ key: "tinNumber", value, sure: number.state === "prefill" && valid, reason: valid ? (number.reason ?? "") : "form_rule" });
    }
    // A TIN card is also an ID by itself, when the list has it.
    if (!isTinCard || scannedType) {
      const chosen = typeof current("governmentIdType") === "string" ? (current("governmentIdType") as string).trim() : "";
      let sure = number.state === "prefill" || trusted(number.reason);
      let reason = number.reason ?? "";
      // A card the list has no type for ("Senior Citizen ID") still does not match another chosen type; it does match "Other".
      const cardType = scannedType ?? (usable(idTypeField) && chosen !== "Other" ? (ID_TYPE_MAP[idTypeField.value.trim().toLowerCase()] ?? idTypeField.value.trim()) : null);
      if (chosen && cardType && typeKey(chosen) !== typeKey(cardType)) { sure = false; reason = "id_type_mismatch"; }
      const effective = chosen || (typeSure ? scannedType : null);
      if (!effective || effective === "Other") { if (sure) reason = "type_unknown"; sure = false; }
      else if (reason !== "id_type_mismatch" && validateGovIdNumber(value, effective) !== null) { sure = false; reason = "form_rule"; }
      // The form accepts any letter and 6-11 digits; a printed LTO number is always A00-00-000000, so a dashed
      // read with other group sizes has a dropped or extra character and is only offered.
      else if (typeKey(effective) === typeKey("Driver's License") && value.includes("-") && !LTO_NUMBER.test(value)) { sure = false; reason = "number_misread"; }
      candidates.push({ key: "governmentIdNumber", value, sure, reason });
    }
  }

  const fill: DraftFill = {};
  const suggestions: Suggestion[] = [];
  const suggest = (field: string, c: Pick<Candidate, "value" | "reason" | "label">) =>
    suggestions.push({ field, value: c.value, reason: c.reason || "low_confidence", ...(c.label ? { label: c.label } : {}) });

  for (const candidate of candidates) {
    // A clear photo fills what the form accepts; the reason is kept for the one-line note.
    const c = !candidate.sure && candidate.key !== "noMiddleName" && trusted(candidate.reason)
      ? { ...candidate, sure: true } : candidate;
    const key = draftKey(holder, c.key);
    const now = current(c.key);
    if (c.key === "noMiddleName") {
      if (!draft[draftKey(holder, "noMiddleName")] && empty(current("middleName"))) suggest(key, c);
      continue;
    }
    if (c.key === "citizenshipCodes") {
      const textKey = draftKey(holder, "citizenship");
      if (!empty(now) || !empty(draft[textKey])) {
        if (!same(now, c.value)) suggest(key, { ...c, reason: "already_filled" });
        continue;
      }
      if (c.sure) Object.assign(fill, { [key]: c.value, [textKey]: c.label });
      else suggest(key, c);
      continue;
    }
    if (!empty(now)) {
      if (!same(now, c.value)) suggest(key, { ...c, reason: "already_filled" });
      continue;
    }
    if (c.sure) Object.assign(fill, { [key]: c.value });
    else suggest(key, c);
  }

  mapAddress(fields, fields.address, options, holder, draft, fill, suggest);
  return { fill, suggestions };
}

function mapAddress(
  fields: ScanResult["fields"], scan: ScanField | undefined, options: MapOptions, holder: Holder, draft: Partial<DraftFields>,
  fill: DraftFill, suggest: (field: string, c: Pick<Candidate, "value" | "reason" | "label">) => void,
): void {
  if (!usable(scan)) return;
  const key = draftKey(holder, "address") as "address" | "secAddress";
  const now: Partial<AddressValue> = draft[key] ?? {};
  const text = dropNameHead(cleanAddress(scan.value), fields);
  if (!text) return;
  const found = options.places ? matchPlaces(text, options.places) : null;
  const doubted = new Set<string>();
  const structured = found?.value ?? null;
  if (found && scan.reason === "street_misread") {
    // The place lists confirm the other parts, except a barangay that one misread character turns into its neighbour.
    if (!found.unsure.has("street")) doubted.add("street");
    const { province, city, barangay } = found.value;
    const name = placeKey(barangay);
    if (options.places!.listBarangays(province, city).some((other) => other !== barangay && editDistance(placeKey(other), name) <= 1)) doubted.add("barangay");
  }
  if (!structured) {
    if (normalizePlaceKey(now.street ?? "") !== normalizePlaceKey(text)) {
      suggest(`${key}.street`, { value: text, reason: scan.state === "review" ? (scan.reason ?? "") : "address_not_matched" });
    }
    return;
  }
  const selectsEmpty = empty(now.province) && empty(now.city) && empty(now.barangay);
  const patch: Partial<AddressValue> = {};
  for (const part of ["province", "city", "barangay", "street"] as const) {
    const value = structured[part];
    if (!value) continue;
    const existing = now[part] ?? "";
    const unsure = found!.unsure.has(part as "barangay" | "street");
    const canFill = !unsure && !doubted.has(part) && (scan.state === "prefill" || trustedReading(options, scan.reason)) && empty(existing) && (part === "street" || selectsEmpty);
    if (canFill) patch[part] = value;
    else if (!same(existing, value)) suggest(`${key}.${part}`, { value, reason: !empty(existing) ? "already_filled" : unsure ? `address_${part}_unsure` : (scan.reason ?? "") });
  }
  if (Object.keys(patch).length) fill[key] = patch;
}
