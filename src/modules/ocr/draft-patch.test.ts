import { listBarangays, listCities, listProvinces } from "@/shared/data/philippine-locations";
import { describe, expect, it } from "vitest";
import { dropNameHead, matchAddress, splitSuffix, toCustomerDraftPatch, type Places } from "./draft-patch";
import type { ScanField, ScanResult } from "./types";

// Fictional values only. A tiny PSGC-shaped fixture stands in for the platform's lookups.
const PLACES: Places = {
  listProvinces: () => ["Metro Manila", "Cebu", "Laguna"],
  listCities: (p) => ({ "Metro Manila": ["Quezon City", "Parañaque City"], Cebu: ["Lapu-Lapu City"], Laguna: ["Santa Rosa City"] } as Record<string, string[]>)[p] ?? [],
  listBarangays: (p, c) => (p === "Metro Manila" && c === "Quezon City" ? ["Bagong Silangan", "Poblacion No. 1"] : p === "Metro Manila" && c === "Parañaque City" ? ["San Dionisio"]
    : p === "Laguna" && c === "Santa Rosa City" ? ["Tagapo", "Dila"] : []),
};
const TODAY = "2026-12-17";
const P = (value: string): ScanField => ({ value, state: "prefill" });
const R = (value: string, reason = "low_confidence"): ScanField => ({ value, state: "review", reason });
const A = (reason = "not_printed"): ScanField => ({ value: null, state: "absent", reason });
const scan = (fields: ScanResult["fields"]): ScanResult => ({ fields, verification: "not_performed", quality: [] });
const map = (fields: ScanResult["fields"], extra: Partial<Parameters<typeof toCustomerDraftPatch>[1]> = {}) =>
  toCustomerDraftPatch(scan(fields), { holder: "primary", places: PLACES, today: TODAY, ...extra });

/** A managed list from before PhilHealth, Pag-IBIG and TIN were added. */
const OLD_LIST = ["Philippine National ID", "Passport", "Driver's License", "SSS ID", "UMID", "PRC ID", "Postal ID", "Other"];

describe("names and suffix", () => {
  it("fills names into the platform keys", () => {
    const { fill } = map({ surname: P("SAMPLE"), given_names: P("ANA MARIA"), middle_name: P("REYES") });
    expect(fill).toMatchObject({ lastName: "SAMPLE", firstName: "ANA MARIA", middleName: "REYES" });
  });
  it("splits JR. off the given names and never leaves it in a name", () => {
    const { fill } = map({ surname: P("SAMPLE"), given_names: P("JUAN JR.") });
    expect(fill).toMatchObject({ firstName: "JUAN", suffix: "Jr." });
  });
  it("splits III off the surname", () => {
    const { fill } = map({ surname: P("SAMPLE III"), given_names: P("PEDRO") });
    expect(fill).toMatchObject({ lastName: "SAMPLE", suffix: "III" });
  });
  it("only suggests a lone V, which may be an initial", () => {
    const { fill, suggestions } = map({ given_names: P("JUAN V") });
    expect(fill.suffix).toBeUndefined();
    expect(fill.firstName).toBe("JUAN V");
    expect(suggestions).toContainEqual({ field: "suffix", value: "V", reason: "suffix_uncertain" });
  });
  it("handles the comma form of a suffix", () => {
    expect(splitSuffix("DELA CRUZ, JR")).toEqual({ name: "DELA CRUZ", suffix: "Jr." });
    expect(splitSuffix("JR")).toEqual({ name: "JR", suffix: null });
  });
  it("keeps a review name (DE LA spacing) as a suggestion", () => {
    const { fill, suggestions } = map({ surname: R("DELA CRUZ", "name_spacing") });
    expect(fill.lastName).toBeUndefined();
    expect(suggestions).toContainEqual({ field: "lastName", value: "DELA CRUZ", reason: "name_spacing" });
  });
  it("downgrades a name the form would reject", () => {
    const { fill, suggestions } = map({ surname: P("SAMP1E") });
    expect(fill.lastName).toBeUndefined();
    expect(suggestions).toContainEqual({ field: "lastName", value: "SAMP1E", reason: "form_rule" });
  });
  it("suggests, never ticks, No middle name", () => {
    const { fill, suggestions } = map({ middle_name: A() });
    expect(fill.noMiddleName).toBeUndefined();
    expect(suggestions).toContainEqual({ field: "noMiddleName", value: true, reason: "not_printed" });
  });
  it("never fills prefix or civil status", () => {
    const { fill } = map({ surname: P("SAMPLE"), given_names: P("ANA") });
    expect(Object.keys(fill)).not.toContain("prefix");
    expect(Object.keys(fill)).not.toContain("civilStatus");
  });
});

describe("gender, birth date, citizenship", () => {
  it("maps M and F to the form options", () => {
    expect(map({ sex: P("M") }).fill.gender).toBe("Male");
    expect(map({ sex: P("F") }).fill.gender).toBe("Female");
    expect(map({ sex: P("X") }).fill.gender).toBeUndefined();
  });
  it("fills a valid past birth date, downgrades a future one", () => {
    expect(map({ birth_date: P("1990-04-15") }).fill.dateOfBirth).toBe("1990-04-15");
    const future = map({ birth_date: P("2030-01-01") });
    expect(future.fill.dateOfBirth).toBeUndefined();
    expect(future.suggestions).toContainEqual({ field: "dateOfBirth", value: "2030-01-01", reason: "form_rule" });
    expect(map({ birth_date: P("1990-02-30") }).fill.dateOfBirth).toBeUndefined();
  });
  it("sets citizenship codes and text together for Filipino", () => {
    expect(map({ nationality: P("FILIPINO") }).fill).toMatchObject({ citizenshipCodes: ["PH"], citizenship: "Filipino" });
  });
  it("does not guess other nationalities", () => {
    const r = map({ nationality: P("MARTIAN") });
    expect(r.fill.citizenshipCodes).toBeUndefined();
    expect(r.suggestions.find((s) => s.field.startsWith("citizenship"))).toBeUndefined();
  });
});

describe("government ID type and number", () => {
  it("maps the engine's card names to the exact list values", () => {
    expect(map({ id_type: P("PhilSys National ID") }).fill.governmentIdType).toBe("Philippine National ID");
    expect(map({ id_type: P("Philippine Passport") }).fill.governmentIdType).toBe("Passport");
    expect(map({ id_type: P("LTO Driver's License") }).fill.governmentIdType).toBe("Driver's License");
  });
  it("offers Other for a card with no list value", () => {
    const r = map({ id_type: R("Senior Citizen ID", "generic_read") });
    expect(r.fill.governmentIdType).toBeUndefined();
    expect(r.suggestions).toContainEqual({ field: "governmentIdType", value: "Other", reason: "no_matching_type", label: "Senior Citizen ID" });
    expect(map({ id_type: R("PhilHealth ID", "generic_read") }, { govIdTypes: OLD_LIST }).suggestions)
      .toContainEqual({ field: "governmentIdType", value: "Other", reason: "no_matching_type", label: "PhilHealth ID" });
  });
  it.each([
    ["PhilHealth ID", "12-345678901-2", "philhealth_id"],
    ["Pag-IBIG ID", "1234-5678-9012", "pag_ibig_id"],
    ["TIN ID", "123-456-789", "tin_id"],
  ])("fills the type and number of a %s from a clear photo", (type, number, key) => {
    const card = { id_type: R(type, "generic_read"), id_number: R(number, "generic_read") };
    expect(map(card, { autoFill: true }).fill).toMatchObject({ governmentIdType: type, governmentIdNumber: number });
    // An entry Settings stored under a short key is the same type, and the form must hold the entry's own value.
    expect(map(card, { autoFill: true, govIdTypes: [key, "Other"] }).fill).toMatchObject({ governmentIdType: key, governmentIdNumber: number });
    expect(map(card, { autoFill: true, govIdTypes: [type.replace(" ID", ""), "Other"] }).fill).toMatchObject({ governmentIdType: type.replace(" ID", ""), governmentIdNumber: number });
    // The number is checked against the type already chosen, and one with a missing digit is never filled.
    expect(map(card, { autoFill: true, draft: { governmentIdType: type } }).fill.governmentIdNumber).toBe(number);
    expect(map(card, { autoFill: true, draft: { governmentIdType: "UMID" } }).suggestions).toContainEqual({ field: "governmentIdNumber", value: number, reason: "id_type_mismatch" });
    const short = map({ ...card, id_number: R(number.slice(0, -1), "generic_read") }, { autoFill: true });
    expect(short.fill.governmentIdNumber).toBeUndefined();
    expect(short.suggestions).toContainEqual({ field: "governmentIdNumber", value: number.slice(0, -1), reason: "form_rule" });
  });
  it("respects a managed list that dropped a type", () => {
    const r = map({ id_type: P("Postal ID") }, { govIdTypes: ["Passport", "Other"] });
    expect(r.fill.governmentIdType).toBeUndefined();
  });
  it("fills a number that passes the form validator for its type", () => {
    const r = map({ id_type: P("Philippine Passport"), id_number: P("P1234567A") });
    expect(r.fill).toMatchObject({ governmentIdType: "Passport", governmentIdNumber: "P1234567A" });
  });
  it("downgrades a prefill number that fails the validator (O read for 0)", () => {
    const r = map({ id_type: P("LTO Driver's License"), id_number: P("NO1-23-456789") });
    expect(r.fill.governmentIdNumber).toBeUndefined();
    expect(r.suggestions).toContainEqual({ field: "governmentIdNumber", value: "NO1-23-456789", reason: "form_rule" });
  });
  it("keeps a number without check digits as review", () => {
    const r = map({ id_type: P("PhilSys National ID"), id_number: R("9001-0000-0037-7919", "id_number_check") });
    expect(r.fill.governmentIdNumber).toBeUndefined();
    expect(r.suggestions).toContainEqual({ field: "governmentIdNumber", value: "9001-0000-0037-7919", reason: "id_number_check" });
  });
  it("checks the number against the type already chosen", () => {
    const r = map({ id_type: P("Philippine Passport"), id_number: P("P1234567A") }, { draft: { governmentIdType: "SSS ID" } });
    expect(r.fill.governmentIdNumber).toBeUndefined();
    expect(r.suggestions).toContainEqual({ field: "governmentIdNumber", value: "P1234567A", reason: "id_type_mismatch" });
  });
  it("matches a card without a list type only to Other, or to the same type the list once had", () => {
    const card = { id_type: R("PhilHealth ID", "generic_read"), id_number: R("12-345678901-2", "generic_read") };
    const reason = (governmentIdType: string, fields: ScanResult["fields"] = card, govIdTypes: string[] = OLD_LIST) =>
      map(fields, { autoFill: true, draft: { governmentIdType }, govIdTypes }).suggestions.find((s) => s.field === "governmentIdNumber")?.reason;
    expect(reason("UMID")).toBe("id_type_mismatch");
    expect(reason("Other")).toBe("type_unknown");
    const postal = { id_type: R("Postal ID", "generic_read"), id_number: R("100141234567P", "generic_read") };
    expect(reason("Postal ID", postal, ["Passport", "Other"])).toBeUndefined(); // filled
    expect(reason("Passport", postal, ["Passport", "Other"])).toBe("id_type_mismatch");
  });
  it("never fills a number when the type is unknown", () => {
    const r = map({ id_number: P("P1234567A") });
    expect(r.fill.governmentIdNumber).toBeUndefined();
    expect(r.suggestions).toContainEqual({ field: "governmentIdNumber", value: "P1234567A", reason: "type_unknown" });
  });
  it("uppercases a printed number", () => {
    expect(map({ id_type: P("Philippine Passport"), id_number: P("p1234567a") }).fill.governmentIdNumber).toBe("P1234567A");
  });
  it("guesses the ID type from the number's format when the card's words were not read", () => {
    const r = map({ id_number: R("12-345678901-2", "generic_read") });
    expect(r.suggestions).toContainEqual({ field: "governmentIdType", value: "PhilHealth ID", reason: "number_format" });
    expect(r.fill.governmentIdType).toBeUndefined();
    const s = map({ id_number: R("1234-5678901-2", "generic_read") });
    expect(s.suggestions).toContainEqual({ field: "governmentIdType", value: "UMID", reason: "number_format" });
    expect(s.fill.governmentIdType).toBeUndefined();
    // A guess is never filled, not even from a clear photo, and neither is the number that goes with it.
    const auto = map({ id_number: R("1234-5678901-2", "generic_read") }, { autoFill: true });
    expect(auto.fill).toEqual({});
    expect(auto.suggestions).toContainEqual({ field: "governmentIdType", value: "UMID", reason: "number_format" });
  });
  it("prefers the type printed on the card over the number's format", () => {
    const r = map({ id_type: R("SSS ID", "generic_read"), id_number: R("12-345678901-2", "generic_read") });
    expect(r.suggestions).toContainEqual({ field: "governmentIdType", value: "SSS ID", reason: "generic_read" });
  });
  it("only offers a licence number with a lost digit, however the list stores the type", () => {
    for (const type of ["Driver's License", "driver_s_license"]) {
      const r = map({ id_type: R("LTO Driver's License", "generic_read"), id_number: R("N01-2-345678", "generic_read") }, { autoFill: true, govIdTypes: [type, "Other"] });
      expect(r.fill).toEqual({ governmentIdType: type });
      expect(r.suggestions).toContainEqual({ field: "governmentIdNumber", value: "N01-2-345678", reason: "number_misread" });
    }
  });
  it("routes a TIN card's number to tinNumber, and only there when the list has no TIN ID", () => {
    const card = { id_type: R("TIN ID", "generic_read"), id_number: R("123-456-789-000", "generic_read") };
    expect(map(card, { autoFill: true }).fill).toEqual({ tinNumber: "123-456-789", governmentIdType: "TIN ID", governmentIdNumber: "123-456-789" });
    expect(map(card, { autoFill: true, govIdTypes: OLD_LIST })).toMatchObject({ fill: { tinNumber: "123-456-789" }, suggestions: [] });
    const r = map({ id_type: R("TIN ID", "generic_read"), id_number: R("123-456-789", "generic_read") }, { govIdTypes: OLD_LIST });
    expect(r.suggestions).toContainEqual({ field: "tinNumber", value: "123-456-789", reason: "generic_read" });
    expect(r.suggestions.find((s) => s.field === "governmentIdNumber")).toBeUndefined();
  });
  it("takes the 9-digit TIN without the branch code printed after it", () => {
    expect(map({ id_type: R("TIN ID", "generic_read"), id_number: R("123-456-789-000", "generic_read") }, { autoFill: true }).fill.tinNumber).toBe("123-456-789");
    expect(map({ id_type: R("TIN ID", "generic_read"), id_number: R("123-456-789-00000", "generic_read") }, { autoFill: true }).fill.tinNumber).toBe("123-456-789");
    // Not a TIN and branch: still only offered, as the form would reject it.
    const odd = map({ id_type: R("TIN ID", "generic_read"), id_number: R("123-456-789-0", "generic_read") }, { autoFill: true });
    expect(odd.fill.tinNumber).toBeUndefined();
    expect(odd.suggestions).toContainEqual({ field: "tinNumber", value: "123-456-789-0", reason: "form_rule" });
  });
});

describe("address and PSGC", () => {
  const ADDRESS = "42 SAMPLE ST., BRGY. BAGONG SILANGAN, QUEZON CITY, METRO MANILA 1119";
  it("matches every part to a list entry, with the list's own spelling", () => {
    expect(matchAddress(ADDRESS, PLACES)).toEqual({ street: "42 SAMPLE ST.", province: "Metro Manila", city: "Quezon City", barangay: "Bagong Silangan" });
  });
  it("ignores accents like the platform's lookups", () => {
    expect(matchAddress("1 TEST RD., SAN DIONISIO, PARANAQUE CITY, METRO MANILA", PLACES)?.city).toBe("Parañaque City");
  });
  it("fills structured parts and never the postal code", () => {
    const { fill } = map({ address: P(ADDRESS) });
    expect(fill.address).toEqual({ street: "42 SAMPLE ST.", province: "Metro Manila", city: "Quezon City", barangay: "Bagong Silangan" });
  });
  it("keeps the province and city out of the street and only offers the rest when the barangay does not match", () => {
    const r = map({ address: P("42 SAMPLE ST., BRGY. NOWHERE, QUEZON CITY, METRO MANILA") });
    expect(r.fill.address).toEqual({ province: "Metro Manila", city: "Quezon City" });
    expect(r.suggestions).toContainEqual({ field: "address.street", value: "42 SAMPLE ST. BRGY. NOWHERE", reason: "address_street_unsure" });
  });
  it("offers the whole address as a street suggestion when the city does not match", () => {
    const text = "42 SAMPLE ST., BRGY. NOWHERE, NOWHERE CITY, METRO MANILA";
    const r = map({ address: P(text) });
    expect(r.fill.address).toBeUndefined();
    expect(r.suggestions).toContainEqual({ field: "address.street", value: text, reason: "address_not_matched" });
  });
  it("never fills selects without the PSGC lookups", () => {
    const r = toCustomerDraftPatch(scan({ address: P(ADDRESS) }), { holder: "primary", today: TODAY });
    expect(r.fill.address).toBeUndefined();
    expect(r.suggestions[0]).toMatchObject({ field: "address.street", value: ADDRESS });
  });
  it.each(["LG40021", "LG4D021", "LG4002%", "LG400211", "L640021", "1640021", "LG40021 -", "4026"])("leaves the Postal ID's post office code %j out of the barangay", (code) => {
    const { fill, suggestions } = map({ address: R(`BRGY. DILA ${code} SANTA ROSA CITY LAGUNA`, "generic_read") }, { autoFill: true });
    expect(fill.address).toEqual({ province: "Laguna", city: "Santa Rosa City", barangay: "Dila" });
    expect(suggestions).toEqual([]);
  });
  it.each(["BRGY-", "'BRGY.", "BRGV.", "FBRGY.", "8RGY.", "BRGY. -", "BGY.", "BARANGAY"])("drops the word %j before the barangay", (word) => {
    expect(matchAddress(`12 SAMPLE ST ${word} DILA SANTA ROSA CITY LAGUNA`, PLACES)?.street).toBe("12 SAMPLE ST");
  });
  it("keeps street words that only look like a post office code or a barangay label", () => {
    expect(matchAddress("BLK 5 LOT 12 DILA SANTA ROSA CITY LAGUNA", PLACES)?.street).toBe("BLK 5 LOT 12");
    expect(matchAddress("BL10L12 DILA SANTA ROSA CITY LAGUNA", PLACES)?.street).toBe("BL10L12");
    expect(matchAddress("5 BRAY DILA SANTA ROSA CITY LAGUNA", PLACES)?.street).toBe("5 BRAY");
    expect(matchAddress("5 BERRY DILA SANTA ROSA CITY LAGUNA", PLACES)?.street).toBe("5 BERRY");
  });
  it("reads the barangay after a label printed without a space", () => {
    expect(matchAddress("12 SAMPLE ST BRGY.DILA SANTA ROSA CITY LAGUNA", PLACES)).toEqual({ street: "12 SAMPLE ST", province: "Laguna", city: "Santa Rosa City", barangay: "Dila" });
  });
  it("only offers a barangay when words between its label and the match were left over", () => {
    for (const text of ["BRGY. NEW DILA", "BRGY.NEW DILA"]) {
      const r = map({ address: P(`12 SAMPLE ST ${text} SANTA ROSA CITY LAGUNA`) });
      expect(r.fill.address).toEqual({ province: "Laguna", city: "Santa Rosa City" });
      expect(r.suggestions).toContainEqual({ field: "address.barangay", value: "Dila", reason: "address_barangay_unsure" });
    }
  });
  it("reads an address printed without commas (licence layout)", () => {
    expect(matchAddress("BLK 5 LOT 2 TAGAPO SANTA ROSA CITY LAGUNA", PLACES))
      .toEqual({ street: "BLK 5 LOT 2", province: "Laguna", city: "Santa Rosa City", barangay: "Tagapo" });
  });
  it("accepts a city printed without the word City", () => {
    expect(matchAddress("PUROK 1 DILA SANTA ROSA LAGUNA", PLACES)?.city).toBe("Santa Rosa City");
  });
  it("drops a card label that was read into the end of the address", () => {
    expect(matchAddress("PUROK 1 DILA SANTA ROSA LAGUNA Expiration Date", PLACES))
      .toEqual({ street: "PUROK 1", province: "Laguna", city: "Santa Rosa City", barangay: "Dila" });
    const r = map({ address: R("PUROK 1 NOWHERE SANTA ROSA LAGUNA Expiration Date", "second_look") });
    // The province and city still come off the street; the unmatched rest is only offered.
    expect(r.suggestions).toContainEqual({ field: "address.street", value: "PUROK 1 NOWHERE", reason: "address_street_unsure" });
  });
  it("keeps the province, city and barangay out of the street when the barangay was misread by a letter", () => {
    const r = map({ address: P("PUROK 3 TAGAP0 SANTA ROSA CITY LAGUNA") });
    expect(r.fill.address).toEqual({ province: "Laguna", city: "Santa Rosa City", street: "PUROK 3" });
    expect(r.suggestions).toContainEqual({ field: "address.barangay", value: "Tagapo", reason: "address_barangay_unsure" });
    expect(JSON.stringify(r)).not.toMatch(/PUROK 3 TAGAP0/);
  });
  it("fills the province and city but only offers the street when the barangay is not found", () => {
    const r = map({ address: P("PUROK 3 NOWHERE SANTA ROSA CITY LAGUNA") });
    expect(r.fill.address).toEqual({ province: "Laguna", city: "Santa Rosa City" });
    expect(r.suggestions).toContainEqual({ field: "address.street", value: "PUROK 3 NOWHERE", reason: "address_street_unsure" });
  });
  it("finds the province from a city that exists in only one province", () => {
    expect(matchAddress("42 SAMPLE ST BAGONG SILANGAN QUEZON CITY", PLACES))
      .toEqual({ street: "42 SAMPLE ST", province: "Metro Manila", city: "Quezon City", barangay: "Bagong Silangan" });
  });
  it("returns nothing when the barangay is not in the city's list", () => {
    expect(matchAddress("PUROK 1 NOWHERE SANTA ROSA LAGUNA", PLACES)).toBeNull();
  });
  it("only suggests the selects when the address reading was unsure", () => {
    const r = map({ address: R("PUROK 1 DILA SANTA ROSA LAGUNA", "second_look") });
    expect(r.fill.address).toBeUndefined();
    expect(r.suggestions).toEqual(expect.arrayContaining([
      { field: "address.province", value: "Laguna", reason: "second_look" },
      { field: "address.city", value: "Santa Rosa City", reason: "second_look" },
      { field: "address.barangay", value: "Dila", reason: "second_look" },
      { field: "address.street", value: "PUROK 1", reason: "second_look" },
    ]));
  });
  it("does not change dependent selects the person already chose", () => {
    const draft = { address: { street: "", province: "Cebu", city: "", barangay: "", postalCode: "" } };
    const r = map({ address: P(ADDRESS) }, { draft });
    expect(r.fill.address).toEqual({ street: "42 SAMPLE ST." });
    expect(r.suggestions).toContainEqual({ field: "address.province", value: "Metro Manila", reason: "already_filled" });
  });
});

describe("no overwrite and supplementary holder", () => {
  it("never overwrites a typed value; a different reading becomes a suggestion", () => {
    const r = map({ surname: P("SAMPLE"), given_names: P("ANA") }, { draft: { lastName: "TYPED", firstName: "ANA" } });
    expect(r.fill.lastName).toBeUndefined();
    expect(r.fill.firstName).toBeUndefined();
    expect(r.suggestions).toContainEqual({ field: "lastName", value: "SAMPLE", reason: "already_filled" });
    expect(r.suggestions.find((s) => s.field === "firstName")).toBeUndefined();
  });
  it("uses the sec… keys for the supplementary holder", () => {
    const r = toCustomerDraftPatch(scan({ surname: P("SAMPLE"), sex: P("F"), nationality: P("FILIPINO"), id_type: P("Philippine Passport"), id_number: P("P7654321B"), address: P("42 SAMPLE ST., BAGONG SILANGAN, QUEZON CITY, METRO MANILA") }),
      { holder: "supplementary", places: PLACES, today: TODAY });
    expect(r.fill).toMatchObject({ secLastName: "SAMPLE", secGender: "Female", secCitizenshipCodes: ["PH"], secCitizenship: "Filipino",
      secGovernmentIdType: "Passport", secGovernmentIdNumber: "P7654321B", secAddress: { city: "Quezon City" } });
    expect(Object.keys(r.fill).some((k) => !k.startsWith("sec"))).toBe(false);
  });
  it("ignores unknown keys and absent values", () => {
    const r = map({ blood_type: P("O"), sex: A("other_side") } as ScanResult["fields"]);
    expect(r).toEqual({ fill: {}, suggestions: [] });
  });
});

describe("auto-fill from a clear photo", () => {
  const auto = { autoFill: true };
  it("fills unsure readings that pass the form rules", () => {
    const r = map({
      surname: R("DELA CRUZ", "name_spacing"),
      given_names: R("ANA MARIA", "ambiguous_split"),
      birth_date: R("1995-06-21"),
      id_type: R("LTO Driver's License", "generic_read"),
      id_number: R("N01-23-456789", "second_reading"),
      address: R("PUROK 1 DILA SANTA ROSA LAGUNA", "second_reading"),
    }, auto);
    expect(r.fill).toMatchObject({
      lastName: "DELA CRUZ", firstName: "ANA MARIA", dateOfBirth: "1995-06-21",
      governmentIdType: "Driver's License", governmentIdNumber: "N01-23-456789",
      address: { street: "PUROK 1", province: "Laguna", city: "Santa Rosa City", barangay: "Dila" },
    });
    expect(r.suggestions).toEqual([]);
  });
  it("still never fills what the form rejects", () => {
    const r = map({ surname: R("SAMP1E"), birth_date: R("2099-01-01") }, auto);
    expect(r.fill.lastName).toBeUndefined();
    expect(r.fill.dateOfBirth).toBeUndefined();
    expect(r.suggestions.map((s) => s.reason)).toEqual(["form_rule", "form_rule"]);
  });
  it("still never overwrites a typed value", () => {
    const r = map({ surname: R("SAMPLE") }, { ...auto, draft: { lastName: "TYPED" } });
    expect(r.fill.lastName).toBeUndefined();
    expect(r.suggestions).toContainEqual({ field: "lastName", value: "SAMPLE", reason: "already_filled" });
  });
  it("still asks about a lone V, No middle name and an unknown ID type", () => {
    const r = map({ given_names: R("JUAN V"), middle_name: A(), id_number: R("P1234567A") }, auto);
    expect(r.fill.suffix).toBeUndefined();
    expect(r.fill.noMiddleName).toBeUndefined();
    expect(r.fill.governmentIdNumber).toBeUndefined();
    expect(r.suggestions.map((s) => s.field)).toEqual(expect.arrayContaining(["suffix", "noMiddleName", "governmentIdNumber"]));
  });
  it("always offers a date that may be another date on the card", () => {
    const r = map({ birth_date: R("2019-03-04", "other_date") }, auto);
    expect(r.fill.dateOfBirth).toBeUndefined();
    expect(r.suggestions).toContainEqual({ field: "dateOfBirth", value: "2019-03-04", reason: "other_date" });
  });
  it.each(["low_confidence", "unclear_characters", "invalid_date", "invalid_format", "mixed_case"])("in cautious mode offers a value read with %s, which a clear photo fills", (reason) => {
    expect(map({ surname: R("SANTOS", reason) }, auto).fill.lastName).toBe("SANTOS");
    const r = map({ surname: R("SANTOS", reason) }, { ...auto, cautious: true });
    expect(r.fill.lastName).toBeUndefined();
    expect(r.suggestions).toContainEqual({ field: "lastName", value: "SANTOS", reason });
  });
  it("in cautious mode offers values whose characters were doubted", () => {
    const r = map({ surname: R("SANTOS", "second_reading"), birth_date: R("1995-06-21", "low_confidence") }, { ...auto, cautious: true });
    expect(r.fill.lastName).toBe("SANTOS");
    expect(r.fill.dateOfBirth).toBeUndefined();
    expect(r.suggestions).toContainEqual({ field: "dateOfBirth", value: "1995-06-21", reason: "low_confidence" });
  });
});

describe("names as the cards print them", () => {
  const auto = { autoFill: true };
  it("drops a stray mark around a name, keeping hyphens and the period of a suffix", () => {
    const r = map({ surname: R("DELA CRUZ -", "generic_read"), given_names: R("- ANNE-MARIE", "generic_read"), middle_name: R("LUNA '", "generic_read") }, auto);
    expect(r.fill).toMatchObject({ lastName: "DELA CRUZ", firstName: "ANNE-MARIE", middleName: "LUNA" });
    expect(map({ surname: R("DELA CRUZ JR.", "generic_read") }, auto).fill).toMatchObject({ lastName: "DELA CRUZ", suffix: "Jr." });
  });
  it("takes a middle initial off the first name and only offers it", () => {
    const r = map({ surname: R("DELA CRUZ", "generic_read"), given_names: R("JUAN PEDRO A.", "ambiguous_split") }, auto);
    expect(r.fill.firstName).toBe("JUAN PEDRO");
    expect(r.fill.middleName).toBeUndefined();
    expect(r.suggestions).toContainEqual({ field: "middleName", value: "A.", reason: "middle_initial" });
    const both = map({ given_names: R("JUAN A. JR", "ambiguous_split") }, auto);
    expect(both.fill).toMatchObject({ firstName: "JUAN", suffix: "Jr." });
  });
  it("only offers a middle name printed as an initial", () => {
    for (const middle of [R("S.", "generic_read"), P("Ñ.")]) {
      const r = map({ surname: R("DELA CRUZ", "generic_read"), given_names: R("JUAN", "generic_read"), middle_name: middle }, auto);
      expect(r.fill.middleName).toBeUndefined();
      expect(r.suggestions).toContainEqual({ field: "middleName", value: middle.value, reason: "middle_initial" });
    }
  });
  it("leaves the initial when a middle name was read, and a V, which may be a suffix", () => {
    expect(map({ given_names: R("JUAN A.", "ambiguous_split"), middle_name: R("LUNA", "generic_read") }, auto).fill).toMatchObject({ firstName: "JUAN A.", middleName: "LUNA" });
    const v = map({ given_names: R("JUAN V.", "ambiguous_split") }, auto);
    expect(v.fill.firstName).toBe("JUAN V.");
    expect(v.suggestions).toContainEqual({ field: "suffix", value: "V", reason: "suffix_uncertain" });
    expect(map({ given_names: P("JUAN A.") }, auto).fill.firstName).toBe("JUAN A.");
  });
  it("never fills a date whose day and month could be swapped", () => {
    const r = map({ birth_date: R("1990-01-02", "date_order") }, auto);
    expect(r.fill.dateOfBirth).toBeUndefined();
    expect(r.suggestions).toContainEqual({ field: "dateOfBirth", value: "1990-01-02", reason: "date_order" });
  });
});

describe("addresses as the cards print them", () => {
  it("reads the National ID's region wording and drops the ePhilID label after it", () => {
    expect(matchAddress("12 SAMPLE STREET, BAGONG SILANGAN, QUEZON CITY, NCR, SECOND DISTRICT ePhillD Generation Date", PLACES))
      .toEqual({ street: "12 SAMPLE STREET", province: "Metro Manila", city: "Quezon City", barangay: "Bagong Silangan" });
    expect(matchAddress("12 NCR STREET, BAGONG SILANGAN, QUEZON CITY, METRO MANILA", PLACES)?.street).toBe("12 NCR STREET");
  });
  it("drops a ZIP code printed before the city, but not a house number", () => {
    expect(matchAddress("12 SAMPLE ST BRGY. SAN DIONISIO 1700 PARAÑAQUE CITY", PLACES))
      .toEqual({ street: "12 SAMPLE ST", province: "Metro Manila", city: "Parañaque City", barangay: "San Dionisio" });
    expect(matchAddress("1234 SAMPLE ST SAN DIONISIO PARAÑAQUE CITY", PLACES)?.street).toBe("1234 SAMPLE ST");
  });
});

describe("dropNameHead", () => {
  const read = (value: string) => ({ value, state: "review" as const, reason: "generic_read", confidence: 70 });
  const fields = { surname: read("DELA CRUZ"), given_names: read("JUAN PEDRO"), middle_name: read("LUNA") } as never;

  it("drops the name label and name rows a soft photo merges into the address", () => {
    expect(dropNameHead("Last Mame Ficat Mame Middia Name PP... JUAN PEDRO LUNA 12 SAMPLE ST DILA SANTA ROSA LAGUNA", fields))
      .toBe("12 SAMPLE ST DILA SANTA ROSA LAGUNA");
    expect(dropNameHead("DELA CRUZ, JUAN PEDRO LUNA Address PUROK 3 DILA SANTA ROSA LAGUNA", fields)).toBe("PUROK 3 DILA SANTA ROSA LAGUNA");
  });

  it("drops an address label misread by one letter, not a street word", () => {
    expect(dropNameHead("ADORESS L3 B21 SAMPLE ST, DILA", {})).toBe("L3 B21 SAMPLE ST, DILA");
    expect(dropNameHead("ADDRESS: 12 SAMPLE ST", {})).toBe("12 SAMPLE ST");
    expect(dropNameHead("ADELAIDE ST DILA", {})).toBe("ADELAIDE ST DILA");
  });

  it("keeps a street that shares the cardholder's name words", () => {
    expect(dropNameHead("BLK 1 JUAN LUNA ST DILA SANTA ROSA LAGUNA", fields)).toBe("BLK 1 JUAN LUNA ST DILA SANTA ROSA LAGUNA");
    expect(dropNameHead("JUAN LUNA ST DILA SANTA ROSA LAGUNA", fields)).toBe("JUAN LUNA ST DILA SANTA ROSA LAGUNA");
    expect(dropNameHead("PUROK 3 DILA SANTA ROSA LAGUNA", fields)).toBe("PUROK 3 DILA SANTA ROSA LAGUNA");
  });
});

describe("licence numbers and the LTO values row", () => {
  const read = (value: string) => ({ value, state: "review" as const, reason: "generic_read", confidence: 70 });
  it("offers a dashed licence number whose groups do not match the printed A00-00-000000", () => {
    const result = { verification: "not_performed", fields: { id_type: read("Driver's License"), id_number: read("N01-12-0123456") } } as never;
    const patch = toCustomerDraftPatch(result, { holder: "primary", govIdTypes: ["Driver's License"], autoFill: true, today: "2026-12-17" });
    expect(patch.fill.governmentIdNumber).toBeUndefined();
    expect(patch.suggestions).toContainEqual(expect.objectContaining({ field: "governmentIdNumber", reason: "number_misread" }));
    const good = { verification: "not_performed", fields: { id_type: read("Driver's License"), id_number: read("N01-12-123456") } } as never;
    expect(toCustomerDraftPatch(good, { holder: "primary", govIdTypes: ["Driver's License"], autoFill: true, today: "2026-12-17" }).fill.governmentIdNumber).toBe("N01-12-123456");
  });
});

describe("addresses against the platform's own place lists", () => {
  const places = { listProvinces, listCities, listBarangays };
  const map = (value: string, reason = "generic_read") =>
    toCustomerDraftPatch({ verification: "not_performed", quality: [], fields: { address: { value, state: "review", reason } } }, { holder: "primary", places, autoFill: true, today: "2026-12-17" });
  const offered = (value: string, reason?: string) => map(value, reason).suggestions.map(({ field }) => field);

  it("fills no place when neither a province nor a barangay confirms the city", () => {
    for (const text of ["12 SAMPLE ST, SAINT PETER, QUEZON CITY, METR0 MANILA", "PUROK 3 BRGY. SAN PEDRO", "PUROK 3, BAGUMBAYAN", "12 SAMPLE ST TAWANG LR TRINIDAD"]) expect(map(text).fill.address).toBeUndefined();
  });

  it("fills no city from a barangay's name, nor from the end of a longer city's name", () => {
    for (const text of ["12 SAMPLE ST BRGY. SAN JOSE CAMARINES SUR", "12 SAMPLE ST MADULANO PRESIOENT ROXAS CAPIZ"]) expect(map(text).fill.address).toBeUndefined();
  });

  it("only offers a barangay that ends like a longer one with a misread word", () => {
    const text = "12 SAMPLE ST BAG0NG SAN ROQUE SANTO DOMINGO ALBAY";
    expect(map(text).fill.address).toEqual({ province: "Albay", city: "Santo Domingo" });
    expect(offered(text)).toEqual(["address.barangay", "address.street"]);
    expect(offered("PUROK 3, BRGY. DAANG AMAYR I, TANZA, CAVITE")).toContain("address.street");
  });

  it("reads a label run into the name, and one misread by a letter", () => {
    for (const label of ["BRGY", "BARANGAV ", "BARANCAY ", "8ARANGAY "]) expect(map(`12 SAMPLE ST ${label}DILA SANTA ROSA LAGUNA`).fill.address).toMatchObject({ street: "12 SAMPLE ST", barangay: "Dila" });
  });

  it("fills the place but only offers the street when a separate read of the street may be wrong", () => {
    const read = (barangay: string) => map(`42 SAMPLE ST BRGY. ${barangay} LG40021 SANTA ROSA LAGUNA`, "street_misread");
    expect(read("TAGAPO").fill.address).toEqual({ province: "Laguna", city: "Santa Rosa City", barangay: "Tagapo" });
    expect(read("TAGAPO").suggestions).toEqual([{ field: "address.street", value: "42 SAMPLE ST", reason: "street_misread" }]);
    // Santa Rosa has a Dila and a Dita: one misread letter makes it the other.
    expect(read("DILA").suggestions.map(({ field }) => field)).toEqual(["address.barangay", "address.street"]);
  });
});
