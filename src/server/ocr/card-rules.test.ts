// @vitest-environment node
/** Whole-card reads on synthetic OCR lines: reader, platform steps, then the form fill. Every value is fictional. */
import { describe, expect, it } from "vitest";
import { toCustomerDraftPatch, type DraftFields } from "@/modules/ocr/draft-patch";
import { checkRead, frontEvidence, readSignature } from "@/modules/ocr/scan-messages";
import type { ScanResult } from "@/modules/ocr/types";
import { OCR_PROFILES } from "@/server/services/ocr";
import { addCardNumber } from "./card-number";
import { addLtoRow } from "./lto-row";
import { analyse, readability } from "./pipeline";
import { Box, Line } from "./types";

type Printed = string | [text: string, x0: number, y0: number, x1: number, y1: number];

/** Reads the lines as scanImage does, then fills an empty form (or `draft`) as a clear photo would. */
function readCard(printed: readonly Printed[], draft: Partial<DraftFields> = {}) {
  const lines = printed.map((p) => (typeof p === "string" ? new Line(p, 90) : new Line(p[0], 90, new Box(p[1], p[2], p[3], p[4]))));
  const read = analyse(lines, 1000, "tesseract", OCR_PROFILES);
  addLtoRow(read.fields, lines);
  addCardNumber(read.fields, lines);
  read.quality = [];
  read.readability = readability(read);
  const result = read as unknown as ScanResult;
  const options = { holder: "primary" as const, today: "2026-12-17", autoFill: true };
  const probe = toCustomerDraftPatch(result, options).fill;
  const evidence = frontEvidence(result, probe, "primary");
  const { fill, suggestions } = toCustomerDraftPatch(result, { ...options, draft });
  return {
    fields: read.fields, fill, clear: checkRead(result, evidence).clear, signature: readSignature(probe, "primary", evidence),
    offers: suggestions.map((s) => `${s.field}=${String(s.value)}(${s.reason})`),
  };
}

const TIN = ["BUREAU OF INTERNAL REVENUE", "TIN: 123-456-789-000", "SANTOS, JUAN"];
const SSS = ["SOCIAL SECURITY SYSTEM", "SS NO. 34-1234567-8", "SANTOS, JUAN"];
const UMID = ["UNIFIED MULTI-PURPOSE ID", "SURNAME", "SANTOS", "GIVEN NAME", "JUAN"];
const PRC = ["PROFESSIONAL REGULATION COMMISSION", "LAST NAME", "SANTOS", "FIRST NAME", "JUAN"];
const VOTER = ["COMMISSION ON ELECTIONS", "SAMPLE TOWN, SAMPLE"];

describe("birth date and the card's other dates", () => {
  it("offers a TIN card's ambiguous birth date, not the issue date printed under its label", () => {
    const { fill, offers } = readCard([...TIN, "DATE OF BIRTH: 01/02/1980", "DATE ISSUED", "05/20/2003"]);
    expect(fill.dateOfBirth).toBeUndefined();
    expect(offers).toContain("dateOfBirth=1980-01-02(date_order)");
    expect(offers.join()).not.toContain("2003-05-20");
  });

  it.each([
    [[...SSS, "DATE OF BIRTH", "O1/02/1980", "DATE ISSUED", "MARCH 15, 2005"], "2005-03-15"],
    [[...UMID, "REGISTRATION DATE", "2005/03/15"], "2005-03-15"],
    [["PHILHEALTH", "12-345678901-2", "SANTOS, JUAN", "VALID FROM", "MARCH 15, 2005"], "2005-03-15"],
    [["POSTAL IDENTITY CARD", "PRN 100141234567P", "VALID SINCE", "15 MAR 2005"], "2005-03-15"],
    [[...VOTER, "DATE OF REGISTRATION: 05/20/2003"], "2003-05-20"],
    [[...VOTER, "DATE OF REGISTRATION", "05/20/2003"], "2003-05-20"],
  ])("only offers a date under or beside an issue, registration or validity label: %j", (lines, date) => {
    const { fill, offers } = readCard(lines);
    expect(fill.dateOfBirth).toBeUndefined();
    expect(offers).toContain(`dateOfBirth=${date}(other_date)`);
  });

  it("still fills the date printed under the birth date label or in its own column", () => {
    expect(readCard([...SSS, "DATE ISSUED", "MARCH 15, 2005", "DATE OF BIRTH", "JANUARY 02, 1990"]).fill.dateOfBirth).toBe("1990-01-02");
    // The label above already has its own date, so the next line is not its value.
    expect(readCard(["PHILHEALTH", "12-345678901-2", "SANTOS, JUAN", "DATE ISSUED 01/20/2020", "JANUARY 02, 1990 - MALE"]).fill.dateOfBirth).toBe("1990-01-02");
    // Read column by column: the line before the birth date is the other column's label.
    expect(readCard([["SOCIAL SECURITY SYSTEM", 100, 20, 700, 50], ["DATE OF BIRTH", 100, 100, 300, 120], ["DATE ISSUED", 500, 100, 700, 120],
      ["JANUARY 02, 1990", 100, 130, 340, 150], ["MARCH 15, 2005", 500, 130, 720, 150]]).fill.dateOfBirth).toBe("1990-01-02");
  });
});

describe("the card's own number", () => {
  it.each([
    [[...PRC, "REGISTRATION NO. 0123456", "TEL. 02-8310-0026"], "0123456"],
    [["POSTAL IDENTITY CARD", "PRN 100141234567 P", "HOTLINE 8288-7678"], "100141234567P"],
    [["SOCIAL SECURITY SYSTEM", "SS NO. 34 1234567 8", "CALL 02-8920-6446"], "34-1234567-8"],
    [[...VOTER, "VIN 7501-0019A-C1490BCD20000", "TEL 02-8525-9294"], "7501-0019A-C1490BCD20000"],
    [[...UMID, "CRN 0111 1234567 8", "CALL 02-8920-6446"], "0111-1234567-8"],
  ])("fills the card's number, not the phone number printed on it: %j", (lines, number) => {
    expect(readCard(lines).fill.governmentIdNumber).toBe(number);
  });

  it.each([
    [["SOCIAL SECURITY SYSTEM", "JUAN SANTOS", "TEL 02 89206401"]],
    [["SOCIAL SECURITY SYSTEM", "JUAN SANTOS", "02 89206401"]],
    [["SOCIAL SECURITY SYSTEM", "JUAN SANTOS", "CALL 02-8920-6446"]],
    [["UNIFIED MULTI-PURPOSE ID", "639171234567"]],
    [["UNIFIED MULTI-PURPOSE ID", "MOBILE 0111 7123456 7"]],
    [["PHILHEALTH", "SANTOS, JUAN", "CALL 02-8441-7442"]],
  ])("reads no ID number when only a phone number is printed: %j", (lines) => {
    const { fields, signature } = readCard(lines);
    expect(fields.id_number?.value ?? null).toBeNull();
    expect(signature).toBeNull();
  });

  it.each(["1234 5678 9012", "1234-5678-9012"])("reads the Pag-IBIG MID %j, not 12 digits of the 16-digit card number", (mid) => {
    const front = ["Pag-IBIG FUND", "LOYALTY CARD PLUS", "JUAN PEDRO SANTOS", "5412-7534-9012 3456"];
    expect(readCard([...front, `MID NO. ${mid}`]).fields.id_number?.value).toBe("1234-5678-9012");
    expect(readCard(front).fields.id_number?.value ?? null).toBeNull();
  });

  it("knows a Pag-IBIG card whose shiny header was not read by its MID number, and fills its name", () => {
    const { fields, fill, signature } = readCard(["SHINY TEXT", "JUAN PEDRO SANTOS", "1212-3456-7890"]);
    expect(fields).toMatchObject({ id_type: { value: "Pag-IBIG ID" }, id_number: { value: "1212-3456-7890" } });
    expect(fill).toMatchObject({ lastName: "SANTOS" });
    expect(signature).not.toBeNull();
    // Part of a National ID's 16 digits, another issuer's range, or a number with more digits after it is not one.
    for (const line of ["1212-3456-7890-1234", "1212-3456-7890 1234", "5212-3456-7890"]) expect(readCard(["JUAN PEDRO SANTOS", line]).fields.id_type?.value).not.toBe("Pag-IBIG ID");
  });

  it("takes neither a number nor a card type from the last 12 digits of a longer number", () => {
    for (const line of ["5678 1212-3456-7890", "5678 1312-3456-7890"]) {
      const { fields } = readCard(["JUAN PEDRO SANTOS", line]);
      expect(fields.id_number).toBeUndefined();
      expect(fields.id_type?.value).not.toBe("Pag-IBIG ID");
    }
  });

  it("names a Postal ID by its name label, not a licence whose label lost its first words", () => {
    expect(readCard(["First Name, Middle Name, Surname, Suffix", "JUAN PEDRO SANTOS"]).fields.id_type?.value).toBe("Postal ID");
    for (const label of ["First Name, Middle Name", "First Name. Middle Name Sex"]) expect(readCard([label, "SANTOS, JUAN PEDRO", "N01-12-123456"]).fields.id_type?.value).not.toBe("Postal ID");
  });

  it("reads a PhilHealth birth date whose space after the month was lost", () => {
    const card = (date: string) => readCard(["PHILHEALTH", "12-345678901-2", "SANTOS, JUAN PEDRO", date]).fields.birth_date?.value ?? null;
    expect(card("JANUARY02, 1990 - MALE")).toBe("1990-01-02");
    expect(card("JANUARY 02, 1990 - MALE")).toBe("1990-01-02");
    expect(card("JANUARY42, 1990 - MALE")).toBeNull();
  });

  it.each([
    [["PRN 100141234567 08 OCT 2026"], "100141234567"],
    [["PRN 1001 4123 4567 12/2026"], "100141234567"],
    [["PRN 1001 4123 4567 P 08 OCT 2026"], "100141234567P"],
    [["PRN 100141234567 4026"], "100141234567"],
    [["PRN", "09171234567"], null],
    [["PRN", "0917 123 4567"], null],
    [["PRN", "639171234567"], null],
    // Labelled numbers of 10 to 16 digits; one short of the limit is not a PRN.
    [["PRN 1234567890"], "1234567890"],
    [["PRN 123456789"], null],
  ])("reads the PRN without what is printed after it: %j", (lines, number) => {
    expect(readCard(["POSTAL IDENTITY CARD", ...lines]).fields.id_number?.value ?? null).toBe(number);
  });

  it("offers, under glare, a PRN whose own label was misread", () => {
    expect(readCard(["POSTAL IDENTITY CARD", "PAN 100141234567 P"]).fields.id_number).toMatchObject({ value: "100141234567P", reason: "low_confidence" });
  });

  it.each(["PCN 1234 5678 9012 3456", "1234 5678 9012 3456", "1234—5678—9012—3456", "1234 - 5678 - 9012 - 3456", "1234-5678-9012 3456"])("reads the National ID number printed as %j", (line) => {
    const { fill, signature } = readCard(["PHILIPPINE IDENTIFICATION CARD", "SURNAME", "SANTOS", "GIVEN NAMES", "JUAN", "DATE OF BIRTH", "JANUARY 02, 1990", line]);
    expect(fill).toMatchObject({ governmentIdType: "Philippine National ID", governmentIdNumber: "1234-5678-9012-3456" });
    expect(signature).not.toBeNull();
  });

  it("keeps a National ID's 12-digit PSN, which the form also accepts", () => {
    expect(readCard(["PHILIPPINE IDENTIFICATION CARD", "1234-5678901-2"]).fill.governmentIdNumber).toBe("1234-5678901-2");
  });

  it.each([
    ["SOCIAL SECURITY SYSTEM", "34 - 1234567 - 8", "34-1234567-8"],
    ["SOCIAL SECURITY SYSTEM", "34 — 1234567 — 8", "34-1234567-8"],
    ["SOCIAL SECURITY SYSTEM", "34\u20111234567\u20118", "34-1234567-8"],
    ["SOCIAL SECURITY SYSTEM", "34\u22121234567\u22128", "34-1234567-8"],
    ["SOCIAL SECURITY SYSTEM", "3412345678", "34-1234567-8"],
    ["UNIFIED MULTI-PURPOSE ID", "CRN 0111 - 1234567 - 8", "0111-1234567-8"],
    ["PHILHEALTH", "12 - 345678901 - 2", "12-345678901-2"],
    ["BUREAU OF INTERNAL REVENUE", "TIN 123 - 456 - 789 - 000", "123-456-789"],
  ])("reads a %s number printed as %j", (card, line, number) => {
    expect(readCard([card, line]).fields.id_number?.value).toBe(number);
  });

  it.each(["UMID", "SSS ID", "PRC ID", "Philippine National ID"])("only offers a PhilHealth or Pag-IBIG number when %s is already chosen", (chosen) => {
    const draft = { governmentIdType: chosen };
    const philHealth = readCard(["PHILHEALTH", "12-345678901-2", "SANTOS, JUAN", "JANUARY 02, 1990 - MALE"], draft);
    expect(philHealth.fill.governmentIdNumber).toBeUndefined();
    expect(philHealth.offers).toContain("governmentIdNumber=12-345678901-2(id_type_mismatch)");
    const pagIbig = readCard(["Pag-IBIG FUND", "MID NO. 1234-5678-9012", "JUAN SANTOS"], draft);
    expect(pagIbig.offers).toContain("governmentIdNumber=1234-5678-9012(id_type_mismatch)");
  });
});

describe("names and sex", () => {
  it("does not take the Voter's ID place for the given name when only the surname was read by its label", () => {
    const { fill } = readCard([...VOTER, "Apelyido/Last Name", "SANTOS", "Panggitnang Apelyido/Middle Name", "D"]);
    expect(fill).toMatchObject({ lastName: "SANTOS" });
    expect(fill.firstName).toBeUndefined();
  });

  it("keeps a Voter's ID name that is also part of the place, when the card prints it as a name", () => {
    const { fill } = readCard(["COMMISSION ON ELECTIONS", "SANTOS TOWN, JUAN", "Apelyido/Last Name", "SANTOS", "Pangalan/First Name", "JUAN"]);
    expect(fill).toMatchObject({ lastName: "SANTOS", firstName: "JUAN" });
  });

  it("gives no TIN card name when both the line above and the line under the TIN could be one", () => {
    const tin: Printed = ["TIN: 123-456-789-000", 100, 100, 460, 130];
    const above: Printed = ["JUAN SANTOS", 100, 60, 320, 90];
    const { fill } = readCard([["BUREAU OF INTERNAL REVENUE", 100, 5, 700, 35], above, tin, ["MALITLIT DILA", 100, 140, 340, 170]]);
    expect([fill.lastName, fill.firstName]).toEqual([undefined, undefined]);
    expect(readCard([["BUREAU OF INTERNAL REVENUE", 100, 5, 700, 35], above, tin, ["12 SAMPLE ST DILA", 100, 140, 340, 170]]).fill)
      .toMatchObject({ lastName: "SANTOS", firstName: "JUAN" });
  });

  it("does not take a PRC label for a name", () => {
    const { fill } = readCard(["PROFESSIONAL REGULATION COMMISSION", "REGISTRATION NO.", "VALID UNTIL 01/02/2028", "0123456"]);
    expect([fill.lastName, fill.firstName]).toEqual([undefined, undefined]);
    expect(fill.governmentIdType).toBe("PRC ID");
  });

  it.each(["UNIFIED MULTI-PURPOSE ID", "SOCIAL SECURITY SYSTEM", "GOVERNMENT SERVICE INSURANCE SYSTEM"])("reads the sex under a header row on a %s card", (card) => {
    expect(readCard([card, "SEX DATE OF BIRTH", "M 1990/01/02"]).fill.gender).toBe("Male");
  });

  it.each([
    [["POSTAL IDENTITY CARD", "JUAN PEDRO S. CRUZ"]],
    [["PHILHEALTH", "12-345678901-2", "SANTOS, JUAN S."]],
    [["UNIFIED MULTI-PURPOSE ID", "SURNAME", "SANTOS", "GIVEN NAME", "JUAN", "MIDDLE NAME", "S."]],
  ])("only offers a middle initial: %j", (lines) => {
    const { fill, offers } = readCard(lines);
    expect(fill.middleName).toBeUndefined();
    expect(offers).toContain("middleName=S.(middle_initial)");
  });
});
