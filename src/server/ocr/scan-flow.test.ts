// @vitest-environment node
/** One real read of each enabled fictional card through the engine, then the form mapper (no network, nothing stored). */
import { readFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import { toCustomerDraftPatch } from "@/modules/ocr/draft-patch";
import { checkRead, frontEvidence, readSignature } from "@/modules/ocr/scan-messages";
import { listBarangays, listCities, listProvinces } from "@/shared/data/philippine-locations";
import { OCR_PROFILES } from "@/server/services/ocr";
import { scan, shutdown } from "./index";
import { today } from "./text";

const card = (name: string) => new Uint8Array(readFileSync(new URL(`./samples/${name}`, import.meta.url)));
const places = { listProvinces, listCities, listBarangays };

afterAll(() => shutdown());

describe("reading fictional cards", () => {
  it("reads the National ID specimen into the empty primary form", async () => {
    const result = await scan(card("nid01-clean.jpg"), "image/jpeg", { enabled: OCR_PROFILES });
    expect(result.verification).toBe("not_performed");
    const patch = toCustomerDraftPatch(result, { holder: "primary", places, today: "2026-12-17" });
    const offered = { ...patch.fill, ...Object.fromEntries(patch.suggestions.map((s) => [s.field, s.value])) } as Record<string, unknown>;
    expect(offered.firstName).toBe("ANA MARIA");
    expect(offered.middleName).toBe("REYES");
    expect(offered.dateOfBirth).toBe("1995-06-21");
    expect(offered.governmentIdType).toBe("Philippine National ID");
    // DELA CRUZ is a spacing-sensitive surname: it is offered for checking, never filled silently.
    expect(patch.fill.lastName).toBeUndefined();
    expect(patch.suggestions.find((s) => s.field === "lastName")?.value).toBe("DELA CRUZ");
  }, 60_000);

  it("fills only the supplementary holder's keys for the extra cardholder", async () => {
    const result = await scan(card("passport02-clean.jpg"), "image/jpeg", { enabled: OCR_PROFILES });
    const patch = toCustomerDraftPatch(result, { holder: "supplementary", places, today: "2026-12-17" });
    const keys = [...Object.keys(patch.fill), ...patch.suggestions.map((s) => s.field)];
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every((key) => key.startsWith("sec"))).toBe(true);
  }, 60_000);

  it("fills from a clear photo or a glared real ID front, and blocks the back of a card", async () => {
    const opts = { holder: "primary" as const, places, today: "2026-12-17", autoFill: true };
    const evidence = (r: Awaited<ReturnType<typeof scan>>) => frontEvidence(r, toCustomerDraftPatch(r, opts).fill, "primary");

    const clear = await scan(card("lto02-clean.jpg"), "image/jpeg", { enabled: OCR_PROFILES });
    expect(checkRead(clear, evidence(clear))).toEqual({ clear: true, caution: null });
    expect(Object.keys(toCustomerDraftPatch(clear, opts).fill).length).toBeGreaterThanOrEqual(4);

    // Glare, but the licence layout was recognised: fill with caution; the doubted address is only offered.
    const glare = await scan(card("lto11-glare.jpg"), "image/jpeg", { enabled: OCR_PROFILES });
    const glareCheck = checkRead(glare, evidence(glare));
    expect(glareCheck.clear && glareCheck.caution).toMatch(/glare/i);
    const cautious = toCustomerDraftPatch(glare, { ...opts, cautious: true });
    expect(cautious.fill).toMatchObject({ lastName: "ABAD-SANTOS", dateOfBirth: "1958-04-23" });
    expect(cautious.fill.address).toBeUndefined();

    // Glare without a recognised layout, but a valid National ID number: still a real front.
    const nid = await scan(card("nid04-glare.jpg"), "image/jpeg", { enabled: OCR_PROFILES });
    expect(checkRead(nid, evidence(nid)).clear).toBe(true);

    // The back of a card reads words but has no ID front evidence: nothing is filled.
    const back = await scan(card("neg-backside.jpg"), "image/jpeg", { enabled: OCR_PROFILES });
    expect(checkRead(back, evidence(back)).clear).toBe(false);
  }, 180_000);

  it("accepts a soft webcam read with the whole licence front, and still refuses a partial one", () => {
    // The shape of a real laptop-webcam licence read: blurry, no layout recognised, every field unsure.
    const field = (value: string, reason = "generic_read") => ({ value, state: "review" as const, reason, confidence: 70 });
    const soft = {
      verification: "not_performed" as const, quality: ["blur" as const], readability: { level: "good" as const, reasons: ["blur"] }, mode: "label_demo" as const,
      fields: {
        surname: field("SAMPLE"), given_names: field("ANA MARIA", "ambiguous_split"),
        birth_date: field("1990-01-02"), id_number: field("N01-23-456789"), address: field("1 SAMPLE ST QUEZON CITY"),
      },
    };
    const opts = { holder: "primary" as const, places, today: "2026-12-17", autoFill: true };
    const read = soft as unknown as Awaited<ReturnType<typeof scan>>;
    const check = checkRead(read, frontEvidence(read, toCustomerDraftPatch(read, opts).fill, "primary"));
    expect(check.clear && check.caution).toMatch(/blurry/i);

    const partial = { ...soft, fields: { surname: soft.fields.surname, birth_date: soft.fields.birth_date } } as unknown as Awaited<ReturnType<typeof scan>>;
    expect(checkRead(partial, frontEvidence(partial, toCustomerDraftPatch(partial, opts).fill, "primary")).clear).toBe(false);
  });

  it("reads nationality and sex from the LTO values row", async () => {
    const { addLtoRow } = await import("./lto-row");
    const fields = {} as Record<string, { value: string | null }>;
    addLtoRow(fields as never, [{ text: "Nationality Sex Date of Birth Weight (kg) Height(m)" }, { text: "PHL M 1990/01/02 70 1.70" }]);
    expect(fields.nationality?.value).toBe("FILIPINO");
    expect(fields.sex?.value).toBe("M");
    const kept = { sex: { value: "F" } } as Record<string, { value: string | null }>;
    addLtoRow(kept as never, [{ text: "PHL M 1990/01/02 70 1.70" }]);
    expect(kept.sex?.value).toBe("F");
  });

  it("reads the licence values row when the photo adds noise around PHL", async () => {
    const { addLtoRow } = await import("./lto-row");
    for (const text of ["| PHL M 1990/01/02 70 1.70", "PHI M 1990-01-02", "PH1. F 1990 / 01 / 02 55", "~PHL  M  1990/1/2"]) {
      const fields = {} as Record<string, { value: string | null }>;
      addLtoRow(fields as never, [{ text }]);
      expect(fields.nationality?.value, text).toBe("FILIPINO");
    }
    const none = {} as Record<string, { value: string | null }>;
    addLtoRow(none as never, [{ text: "PHILIPPINES M 1990/01/02" }, { text: "ALPHL M" }]);
    expect(none.nationality).toBeUndefined();
  });

  const cardFields = (kind: string, extra: Record<string, unknown> = {}) =>
    ({ id_type: { value: kind }, ...extra }) as Record<string, { value: string | null; state?: string }>;
  const run = async (fields: Record<string, unknown>, texts: string[]) => {
    const { addCardNumber } = await import("./card-number");
    addCardNumber(fields as never, texts.map((text) => ({ text })));
    return fields as Record<string, { value: string | null; state?: string; reason?: string | null } | undefined>;
  };

  it.each([
    ["PhilHealth ID", "12 345678901-2", "12-345678901-2"],
    ["PhilHealth ID", "1234 5678 9012 NHTS-PR", "1234-5678-9012"],
    ["UMID", "CRN 0000 1234567 8", "0000-1234567-8"],
    ["SSS ID", "SS No. 34 1234567 8", "34-1234567-8"],
    // The form's TIN is the 9-digit number; the branch code printed after it is left out.
    ["TIN ID", "TIN 123 456 789 000", "123-456-789"],
    ["TIN ID", "123.456.789", "123-456-789"],
    ["Pag-IBIG ID", "MID No. 1234 5678 9012", "1234-5678-9012"],
    ["SSS ID", "SSS 34 1234567 8", "34-1234567-8"],
    ["Postal ID", "PRN: 1001 4123 4567 P", "100141234567P"],
    ["Postal ID", "prn 1234 5678 9012 3456", "1234567890123456"],
    ["PRC ID", "REGISTRATION NO. 0123456", "0123456"],
    ["Voter's ID", "VIN 7501-0019A-C1490BCD", "7501-0019A-C1490BCD"],
    ["Voter's ID", "VIN 7501–0019A–C1490BCD", "7501-0019A-C1490BCD"],
    ["Voter's ID", "VIN 7501 — 0019A — C1490BCD", "7501-0019A-C1490BCD"],
  ])("reads a %s number printed as %j", async (kind, line, expected) => {
    const fields = await run(cardFields(kind), [line]);
    expect(fields.id_number?.value).toBe(expected);
    expect(fields.id_number?.state).toBe("review");
  });

  it("reads a PRC registration number printed on the line under its label", async () => {
    const fields = await run(cardFields("PRC ID"), ["REGISTRATION NO.", "0123456", "REGISTRATION DATE"]);
    expect(fields.id_number?.value).toBe("0123456");
  });

  it("does not take part of a longer card number, another card's number, or two disagreeing numbers", async () => {
    expect((await run(cardFields("Pag-IBIG ID"), ["1234 5678 9012 3456"])).id_number).toBeUndefined();
    expect((await run(cardFields("Senior Citizen ID"), ["PRN 100141234567"])).id_number).toBeUndefined();
    expect((await run(cardFields("PhilHealth ID"), ["12-345678901-2", "98-765432109-8"])).id_number).toBeUndefined();
    expect((await run(cardFields("Postal ID", { id_number: { value: "X1" } }), ["PRN 100141234567"])).id_number?.value).toBe("X1");
    expect((await run(cardFields("PRC ID"), ["REGISTRATION DATE 01/02/2020"])).id_number).toBeUndefined();
  });

  it.each([
    ["PRN 1001 4123 4567 P BASIC", "100141234567P"],
    ["PRN 100141234567 PHL", "100141234567"],
    ["PRN 1001 4123 4567 JUAN", "100141234567"],
    ["PRN 100141234567P VALID UNTIL 01/02/2030", "100141234567P"],
    ["PRN 1001-4123-4567-P", "100141234567P"],
  ])("reads only the Postal PRN's digits and one lone letter from %j", async (line, expected) => {
    expect((await run(cardFields("Postal ID"), [line])).id_number?.value).toBe(expected);
  });

  it("reads a Postal PRN printed under its label, and never more than 16 digits or a number run into a word", async () => {
    expect((await run(cardFields("Postal ID"), ["PRN", "1001 4123 4567 P", "VALID UNTIL"])).id_number?.value).toBe("100141234567P");
    expect((await run(cardFields("Postal ID"), ["PRN:", "JUAN DELA CRUZ"])).id_number).toBeUndefined();
    expect((await run(cardFields("Postal ID"), ["PRN 1001 4123 4567 8901 2"])).id_number).toBeUndefined();
    expect((await run(cardFields("Postal ID"), ["PRN 100141234567PBASIC"])).id_number).toBeUndefined();
  });

  it("reads one unlabelled 12-digit-and-letter PRN on a Postal ID, and no other number printed on it", async () => {
    const front = ["POSTAL IDENTITY CARD", "JUAN DELA CRUZ", "12 SAMPLE ST DILA SANTA ROSA LAGUNA 4026", "DATE OF BIRTH 02 JAN 1990",
      "1990-01-02", "VALID UNTIL 01/02/2030", "09171234567", "202601021234"];
    // OCR garbled the PRN label: the number's own shape is still unmistakable.
    expect((await run(cardFields("Postal ID"), [...front, "P8N 100141234567P"])).id_number?.value).toBe("100141234567P");
    expect((await run(cardFields("Postal ID"), front)).id_number).toBeUndefined();
    expect((await run(cardFields("Postal ID"), [...front, "100141234567P", "100141234568Q"])).id_number).toBeUndefined();
    // A PRN label was read but not its number: nothing is guessed from elsewhere on the card.
    expect((await run(cardFields("Postal ID"), [...front, "PRN", "VALID", "100141234567P"])).id_number).toBeUndefined();
    expect((await run(cardFields("SSS ID"), ["100141234567P"])).id_number).toBeUndefined();
  });

  it("does not take 12 digits of a 16-digit card number whose other group was misread", async () => {
    for (const line of ["1234 5678 9012 O456", "1234 5678 9012 - 3456", "3456 - 1234 5678 9012", "1234 5678 9012 | 3456", "B9O1 | 1234 5678 9012"]) {
      expect((await run(cardFields("Pag-IBIG ID"), [line])).id_number, line).toBeUndefined();
      expect((await run(cardFields("PhilHealth ID"), [line])).id_number, line).toBeUndefined();
    }
    expect((await run(cardFields("UMID"), ["CRN 0000 1234567 8 – 1234"])).id_number).toBeUndefined();
  });

  it("reads the sex PhilHealth prints after the birth date and UMID prints after SEX", async () => {
    expect((await run(cardFields("PhilHealth ID"), ["Mar. 07, 1985 - Female"])).sex?.value).toBe("F");
    expect((await run(cardFields("UMID"), ["SEX M"])).sex?.value).toBe("M");
    expect((await run(cardFields("Postal ID"), ["Mar. 07, 1985 - Female"])).sex).toBeUndefined();
    expect((await run(cardFields("UMID", { sex: { value: "F" } }), ["SEX M"])).sex?.value).toBe("F");
  });

  it("reads the UMID sex printed after a dash, or alone on the row under a SEX header", async () => {
    expect((await run(cardFields("UMID"), ["SEX-M. DATE OFBIRTH 1990/01/02"])).sex).toEqual({ value: "M", state: "review", reason: "generic_read" });
    expect((await run(cardFields("UMID"), ["SEX – F"])).sex?.value).toBe("F");
    expect((await run(cardFields("UMID"), ["SEX—M"])).sex?.value).toBe("M");
    expect((await run(cardFields("UMID"), ["SEX DATE OF BIRTH", "M 1990/01/02"])).sex?.value).toBe("M");
    expect((await run(cardFields("UMID"), ["SEX DATE OF BIRTH", "1990/01/02"])).sex).toBeUndefined();
    expect((await run(cardFields("UMID"), ["SEX DATE OF BIRTH", "M F 1990/01/02"])).sex).toBeUndefined();
  });

  it("reads a UMID surname the label reader missed after a stray mark before its label", async () => {
    // The shape of a real UMID read, with fictional values: a stray mark before SURNAME, and a junk fragment
    // just under the label that the box reader takes for the value. Given and middle names are still read.
    const { analyse } = await import("./pipeline");
    const { Box, Line } = await import("./types");
    const at = (text: string, x0: number, y0: number, x1: number, y1: number) => new Line(text, 90, new Box(x0, y0, x1, y1));
    const lines = [
      at("REPUBLIC OF THE PHILIPPINES", 300, 20, 900, 50), at("UNIFIED MULTI-PURPOSE ID", 300, 55, 900, 85),
      at("CRN=-(0000-1234567-8", 300, 100, 700, 130), at("\"ja", 330, 172, 370, 190), at("——SURNAME", 300, 150, 420, 168),
      at("DELA CRUZ", 330, 200, 600, 235), at("GIVEN NAME", 330, 245, 450, 263), at("JUAN PEDRO", 330, 268, 600, 303),
      at("MIDDLE NAME", 330, 313, 460, 331), at("LUNA", 330, 336, 450, 371), at("SEX-M. DATE OFBIRTH 1990/01/02", 330, 381, 800, 399),
      at("ADDRESS", 330, 409, 450, 427), at("12 SAMPLE ST DILA SANTA ROSA LAGUNA", 330, 432, 900, 467),
    ];
    const result = analyse(lines, 1000, "tesseract", OCR_PROFILES);
    expect(result.fields.surname?.value ?? null).toBeNull();
    expect(result.fields.sex?.value ?? null).toBeNull();
    const { addCardNumber } = await import("./card-number");
    addCardNumber(result.fields, lines);
    expect(result.fields.surname).toEqual({ value: "DELA CRUZ", state: "review", reason: "generic_read" });
    expect(result.fields.sex).toEqual({ value: "M", state: "review", reason: "generic_read" });
    expect(result.fields).toMatchObject({ given_names: { value: "JUAN PEDRO" }, middle_name: { value: "LUNA" } });
  });

  it("reads a name printed on the line under its own label on UMID, SSS and GSIS cards only", async () => {
    expect((await run(cardFields("UMID"), ["——SURNAME", "DELA CRUZ"])).surname).toEqual({ value: "DELA CRUZ", state: "review", reason: "generic_read" });
    expect(await run(cardFields("SSS ID"), ["GIVEN NAME:", "JUAN PEDRO", "MIDDLE NAME", "DELA PEÑA"]))
      .toMatchObject({ given_names: { value: "JUAN PEDRO", state: "review" }, middle_name: { value: "DELA PEÑA", state: "review" } });
    expect((await run(cardFields("GSIS ID"), ["LAST NAME", "O'NEIL-SY"])).surname?.value).toBe("O'NEIL-SY");
    expect((await run(cardFields("UMID"), ["SURNAME", "NG"])).surname?.value).toBe("NG");
    for (const next of ["\"JD", "\"ja", "GIVEN NAME", "DATE OF BIRTH", "DELA CRUZ 1990", "Dela Cruz", "X", "—", `JUAN ${"A".repeat(40)}`]) {
      expect((await run(cardFields("UMID"), ["SURNAME", next])).surname, next).toBeUndefined();
    }
    expect((await run(cardFields("UMID"), ["SURNAME DELA", "CRUZ"])).surname).toBeUndefined();
    expect((await run(cardFields("UMID", { surname: { value: "SANTOS" } }), ["SURNAME", "DELA CRUZ"])).surname?.value).toBe("SANTOS");
    expect((await run(cardFields("UMID", { middle_name: { value: null, state: "absent" } }), ["MIDDLE NAME", "LUNA"])).middle_name?.value).toBeNull();
    expect((await run(cardFields("Postal ID"), ["SURNAME", "DELA CRUZ"])).surname).toBeUndefined();
  });

  it("offers any date read from a PRC card as another date on it, never as the birth date", async () => {
    const prefill = await run(cardFields("PRC ID", { birth_date: { value: "2020-01-02", state: "prefill", reason: null } }), []);
    expect(prefill.birth_date).toEqual({ value: "2020-01-02", state: "review", reason: "other_date" });
    const read = await run(cardFields("PRC ID", { birth_date: { value: "1990-01-02", state: "review", reason: "generic_read" } }), []);
    expect(read.birth_date).toEqual({ value: "1990-01-02", state: "review", reason: "other_date" });
    const other = await run(cardFields("UMID", { birth_date: { value: "1990-01-02", state: "review", reason: "generic_read" } }), []);
    expect(other.birth_date?.reason).toBe("generic_read");
  });

  it("fills a PRC card front without its other date, and auto capture can still keep it", async () => {
    const field = (value: string, reason = "generic_read") => ({ value, state: "review", reason });
    const fields = await run({ id_type: field("PRC ID"), surname: field("DELA CRUZ"), given_names: field("JUAN", "ambiguous_split"),
      birth_date: field("2019-03-04") }, ["REGISTRATION NO.", "0123456", "REGISTRATION DATE 03/04/2019"]);
    const result = { verification: "not_performed", quality: [], readability: { level: "good", reasons: [] }, fields } as unknown as Awaited<ReturnType<typeof scan>>;
    const patch = toCustomerDraftPatch(result, { holder: "primary", places, today: "2026-12-17", autoFill: true });
    expect(patch.fill.dateOfBirth).toBeUndefined();
    expect(patch.suggestions).toContainEqual({ field: "dateOfBirth", value: "2019-03-04", reason: "other_date" });
    expect(patch.fill).toMatchObject({ lastName: "DELA CRUZ", firstName: "JUAN", governmentIdType: "PRC ID", governmentIdNumber: "0123456" });
    const evidence = frontEvidence(result, patch.fill, "primary");
    expect(checkRead(result, evidence).clear).toBe(true);
    expect(readSignature(patch.fill, "primary", evidence)).toBe(JSON.stringify(["DELA CRUZ", "JUAN", null, "0123456"]));
  });

  it("reads a TIN printed with a 5-digit branch code, and a PRN run into its label", async () => {
    expect((await run(cardFields("TIN ID"), ["TIN 123 456 789 00000"])).id_number?.value).toBe("123-456-789");
    expect((await run(cardFields("TIN ID"), ["TIN 123 456 789 000000"])).id_number).toBeUndefined();
    expect((await run(cardFields("Postal ID"), ["PRN100141234567P"])).id_number?.value).toBe("100141234567P");
    expect((await run(cardFields("Postal ID"), ["PRNX 100141234567P", "PRN"])).id_number).toBeUndefined();
  });

  it("names a GSIS card the reader left untyped, and reads its stacked name and spaced CRN", async () => {
    const lines = ["REPUBLIC OF THE PHILIPPINES", "GOVERNMENT SERVICE INSURANCE SYSTEM", "CRN 0000 1234567 8", "SURNAME", "DELA CRUZ"];
    const fields = await run({}, lines);
    expect(fields.id_type).toEqual({ value: "GSIS ID", state: "review", reason: "generic_read" });
    expect(fields.id_number?.value).toBe("0000-1234567-8");
    expect(fields.surname?.value).toBe("DELA CRUZ");
    expect((await run({}, ["GSIS", "JUAN DELA CRUZ"])).id_type?.value).toBe("GSIS ID");
    // A type the reader found is kept; other cards are not named GSIS.
    expect((await run(cardFields("UMID"), ["UNIFIED MULTI-PURPOSE ID", "GSIS"])).id_type?.value).toBe("UMID");
    expect((await run({}, ["SOCIAL SECURITY SYSTEM", "GSISX 1234"])).id_type).toBeUndefined();
    const patch = toCustomerDraftPatch({ verification: "not_performed", quality: [], fields } as never, { holder: "primary", places, today: "2026-12-17", autoFill: true });
    expect(patch.fill.governmentIdType).toBe("GSIS ID");
  });

  it("gives a TIN card's 9-digit TIN, which the form takes as the TIN number", async () => {
    const fields = await run({ id_type: { value: "TIN ID", state: "review", reason: "generic_read" } }, ["TIN 123 456 789 000"]);
    const result = { verification: "not_performed", quality: [], fields } as unknown as Awaited<ReturnType<typeof scan>>;
    const patch = toCustomerDraftPatch(result, { holder: "primary", places, today: "2026-12-17", autoFill: true });
    expect(patch.fill.tinNumber).toBe("123-456-789");
    expect(patch.fill).toMatchObject({ governmentIdType: "TIN ID", governmentIdNumber: "123-456-789" });
  });

  it("masks every value in the layout log and keeps only label words", async () => {
    const { maskLine } = await import("./layout-log");
    expect(maskLine("Date of Birth: 23 SEP 1990")).toBe("DATE OF BIRTH: 99 xxx 9999");
    expect(maskLine("PRN 1001 4123 4567 P")).toBe("PRN 9999 9999 9999 x");
    expect(maskLine("JUAN DELA CRUZ, Purok 3 Dila")).toBe("xxxx xxxx xxxx, PUROK 9 xxxx");
  });

  it("masks words in the layout log that can be a name part or show the holder's sex", async () => {
    const { maskLine } = await import("./layout-log");
    expect(maskLine("NG, JUAN")).toBe("xx, xxxx");
    expect(maskLine("Mar. 07, 1985 - Female")).not.toMatch(/FEMALE/i);
    expect(maskLine("TIN PAG MID PIN CODE MALE")).toBe("xxx xxx xxx xxx xxxx xxxx");
  });
});

/** Rules taken from the issuers' published specimens; every value here is fictional. */
describe("card layouts", () => {
  type Read = Record<string, { value: string | null; state?: string; reason?: string | null } | undefined>;
  type Printed = string | [text: string, x0: number, y0: number, x1: number, y1: number];
  const read = (value: string, reason = "generic_read") => ({ value, state: "review", reason });
  const typed = (kind: string, extra: Record<string, unknown> = {}) => ({ id_type: read(kind), ...extra });
  const toLines = async (printed: readonly Printed[]) => {
    const { Box } = await import("./types");
    return printed.map((p) => (typeof p === "string" ? { text: p } : { text: p[0], box: new Box(p[1], p[2], p[3], p[4]) }));
  };
  const run = async (fields: Record<string, unknown>, printed: readonly Printed[]): Promise<Read> => {
    const { addCardNumber } = await import("./card-number");
    addCardNumber(fields as never, await toLines(printed));
    return fields as Read;
  };
  const value = async (field: string, fields: Record<string, unknown>, printed: readonly Printed[]) => (await run(fields, printed))[field]?.value ?? null;

  describe("card type", () => {
    it.each([
      ["PRC ID", ["PROFESSIONAL REGULATIÓN COMMISSION"]],
      ["PRC ID", ["9) PROFESSIONAL. REGULATION COMMISSION"]],
      ["PRC ID", ["PROFESSIONAL IDENTIFICATION CARD"]],
      ["GSIS ID", ["PB  GSISID sv"]],
      ["TIN ID", ["DURALAU OF INTERNAL REVEMUE", "123-456-789"]],
      ["PhilSys ID", ["PCN: 1234-5678-9012-3456"]],
      ["SSS ID", ["MySSS CARD"]],
    ])("names a %s whose printed words were misread: %j", async (kind, lines) => {
      expect((await run({}, lines)).id_type).toEqual(read(kind));
    });

    it("leaves other cards untyped and never replaces a type that was read", async () => {
      for (const lines of [["NON-PROFESSIONAL DRIVER LICENSE"], ["GSISX 1234"], ["1234-5678-9012-3456"], ["INTERNAL AFFAIRS"]]) {
        expect((await run({}, lines)).id_type, lines[0]).toBeUndefined();
      }
      expect(await value("id_type", typed("UMID"), ["PCN 1234-5678-9012-3456"])).toBe("UMID");
    });

    it("names a Pag-IBIG card by its MID number together with its own words", async () => {
      const mid = () => ({ id_number: read("1234-5678-9012") });
      for (const words of ["MID No. 1234-5678-9012", "g-BIG 2D)", "LOYALTY CARD", "Pag-BIG Df", "o ag-BIG", "Pag-IB"]) {
        expect(await value("id_type", mid(), [words, "1234-5678-9012"]), words).toBe("Pag-IBIG ID");
      }
      expect(await value("id_type", mid(), ["SAMPLE CARD", "BIG SALE", "1234-5678-9012"])).toBeNull();
      expect(await value("id_type", {}, ["LOYALTY CARD"])).toBeNull();
    });
  });

  describe("PRC", () => {
    const profession = () => ({ surname: read("TECHNICIAN"), given_names: read("SAMPLE THERAPY", "ambiguous_split") });

    it("reads the three names from the arrow column, not the profession under them", async () => {
      const f = await run(typed("PRC ID", profession()), ["LAST NAME > DELA CRUZ", "» JUAN", "FIRST NAME", "p» SANTOS", "MIDDLE MAME",
        "REGISTRATION NO, P 0012345", "REGISTRATION DATE » 01/02/2019", "THERAPY TECHNICIAN"]);
      expect(f).toMatchObject({ surname: read("DELA CRUZ"), given_names: read("JUAN"), middle_name: read("SANTOS"), id_number: { value: "0012345" } });
      const misread = await run(typed("PRC ID"), ["> DELA CRUZ", "P JUAN", "A! » SANTOS", "nos » 0012345"]);
      expect(misread).toMatchObject({ surname: { value: "DELA CRUZ" }, given_names: { value: "JUAN" }, middle_name: { value: "SANTOS" }, id_number: { value: "0012345" } });
    });

    it("gives no name when the column does not hold three, and drops the profession and label words", async () => {
      const two = await run(typed("PRC ID", profession()), ["LAST NAME > DELA CRUZ", "FIRST NAME » JUAN", "REGISTRATION DATE » 01/02/2019"]);
      expect([two.surname?.value ?? null, two.given_names?.value ?? null]).toEqual([null, null]);
      expect(await value("middle_name", typed("PRC ID", { middle_name: read("REGISTRATION No.") }), ["MIDDLE NAME", "REGISTRATION No."])).toBeNull();
      // Names read under their own labels stay.
      expect(await value("surname", typed("PRC ID", { surname: read("DELA CRUZ") }), ["LAST NAME", "DELA CRUZ"])).toBe("DELA CRUZ");
    });

    it("reads the number after its arrow when the label was misread, and no address: the card prints none", async () => {
      expect(await value("id_number", typed("PRC ID"), ["recisrrarion no. > 0012345"])).toBe("0012345");
      expect(await value("id_number", typed("PRC ID"), ["» 01/02/2019"])).toBeNull();
      expect((await run(typed("PRC ID", { address: read("This is to certify that the person") }), [])).address).toBeUndefined();
    });
  });

  describe("GSIS digital ID", () => {
    it("reads the 10-digit member number printed alone on its line", async () => {
      const f = await run({}, ["GSIS ID", "MEIBER MO.", "2001234567"]);
      expect(f.id_number).toEqual(read("2001234567"));
      expect(await value("id_number", typed("GSIS ID"), ["2001234567", "2007654321"])).toBeNull();
      expect(await value("id_number", typed("GSIS ID"), ["20012345678"])).toBeNull();
      expect(await value("id_number", typed("GSIS ID"), ["CALL 2001234567"])).toBeNull();
      expect(await value("id_number", typed("Voter's ID"), ["2001234567"])).toBeNull();
    });
  });

  describe("names stacked under their labels (UMID, SSS, GSIS)", () => {
    it("reads past stray marks around the label and one stray fragment before the name", async () => {
      expect((await run(typed("UMID"), ["5 b ——SURNAME", "am DELA CRUZ"])).surname).toEqual(read("DELA CRUZ", "unclear_characters"));
      expect((await run(typed("UMID"), ["fos SURNAME", "DELA CRUZ"])).surname).toEqual(read("DELA CRUZ"));
      expect(await value("surname", typed("GSIS ID"), ["SURMAME", "DELA CRUZ"])).toBe("DELA CRUZ");
      expect(await value("given_names", typed("UMID"), ["GIVEN NAME", "ul", "505", "JUAN"])).toBe("JUAN");
    });

    it("does not guess: a surname particle, junk, or a name after an unread line gives nothing", async () => {
      expect(await value("surname", typed("UMID"), ["SURNAME", "de LEON"])).toBeNull();
      expect(await value("given_names", typed("UMID"), ["GIVEN NAME", "o ES"])).toBeNull();
      expect(await value("surname", typed("UMID"), ["SURNAME", "S4NT0S", "JUAN"])).toBeNull();
      expect(await value("middle_name", typed("UMID"), ["GIVEN NAME MIDDLE NAME", "LUNA"])).toBeNull();
    });

    it("takes the line under the label, not the chip beside it", async () => {
      const label: Printed = ["GIVEN NAME", 550, 390, 677, 406];
      const chip: Printed = ["EB", 963, 424, 1127, 558];
      expect(await value("given_names", typed("UMID", { given_names: read("EB") }), [label, chip, ["JUAN", 554, 440, 633, 464]])).toBe("JUAN");
      expect(await value("given_names", typed("UMID", { given_names: read("EB") }), [label, chip])).toBeNull();
      expect(await value("given_names", typed("UMID", { given_names: read("JUAN") }), [label, ["JUAN", 554, 418, 633, 442]])).toBe("JUAN");
    });

    it("drops lowercase junk read as a name on cards that print names in capitals", async () => {
      expect(await value("given_names", typed("UMID", { given_names: { value: "o Es", state: "review" } }), ["GIVEN NAME", "o Es", "MIDDLE NAME"])).toBeNull();
      expect(await value("middle_name", typed("LTO Driver's License", { middle_name: read("a", "mixed_case") }), [])).toBeNull();
      expect(await value("surname", typed("UMID", { surname: read("SANTOs") }), [])).toBe("SANTOs");
      expect(await value("surname", typed("Senior Citizen ID", { surname: read("dela Cruz") }), [])).toBe("dela Cruz");
    });
  });

  describe("MySSS card", () => {
    it("keeps only an SS number, and reads the given name printed above the MIDDLE NAME label", async () => {
      const phone = await run({ id_number: read("000-1234-5678"), address: read("12 SAMPLE ST") }, ["MySSS CARD", "CALL 000-1234-5678"]);
      expect(phone).toMatchObject({ id_type: { value: "SSS ID" } });
      expect([phone.id_number, phone.address]).toEqual([undefined, undefined]);
      expect(await value("id_number", typed("SSS ID", { id_number: read("000-1234-5678") }), ["MySSS CARD", "34 1234567 8"])).toBe("34-1234567-8");
      const names = ["MIDDLE NAME", "LUNA", "SURNAME", "DELA CRUZ"];
      expect(await value("given_names", typed("SSS ID"), ["MySSS CARD", "OS", "JUAN PEDRO", ...names])).toBe("JUAN PEDRO");
      expect(await value("given_names", typed("SSS ID", { given_names: read("f") }), ["MySSS CARD", "GIVEN NAME", "f", "JUAN PEDRO", ...names])).toBe("JUAN PEDRO");
      expect(await value("given_names", typed("SSS ID"), ["MySSS CARD", "JUAN PEDRO", "a", ...names])).toBe("JUAN PEDRO");
      expect(await value("given_names", typed("SSS ID"), ["MySSS CARD", ...names])).toBeNull();
      // UMID prints the surname first, so the line above MIDDLE NAME is only used on the MySSS card.
      expect(await value("given_names", typed("SSS ID"), ["JUAN PEDRO", ...names])).toBeNull();
    });

    it("does not split one name line into a given name and a surname", async () => {
      const guess = () => typed("SSS ID", { surname: read("PEDRO"), given_names: read("JUAN", "ambiguous_split") });
      const f = await run(guess(), ["MySSS CARD", "JUAN PEDRO"]);
      expect([f.surname?.value ?? null, f.given_names?.value ?? null]).toEqual([null, null]);
      expect(await value("surname", guess(), ["SOCIAL SECURITY SYSTEM", "JUAN PEDRO"])).toBe("PEDRO");
    });
  });

  describe("PhilHealth and Pag-IBIG", () => {
    const pair = (surname: string, given: string) => ({ surname: read(surname), given_names: read(given, "ambiguous_split") });

    it("names a PhilHealth card by its number and refuses a name that is not printed SURNAME, GIVEN", async () => {
      const f = await run({ id_number: read("12-345678901-2"), ...pair("LEA", "SAD PRATS PELI") }, ["SAD PRATS PELI LEA", "12-345678901-2"]);
      expect(f.id_type).toEqual(read("PhilHealth ID"));
      expect([f.surname?.value ?? null, f.given_names?.value ?? null]).toEqual([null, null]);
      expect(await value("surname", { id_number: read("12-345678901-2"), ...pair("DELA CRUZ", "JUAN") }, ["DELA CRUZ, JUAN", "12-345678901-2"])).toBe("DELA CRUZ");
    });

    it("reads the Pag-IBIG cardholder line above the number past a stray mark", async () => {
      const f = await run(typed("Pag-IBIG ID", { id_number: read("1234-5678-9012") }), ["=> JUAN PEDRO A. SANTOS", "1234-5678-9012"]);
      expect(f).toMatchObject({ surname: { value: "SANTOS" }, given_names: { value: "JUAN PEDRO A." } });
      expect(await value("surname", typed("Pag-IBIG ID"), ["- JUAN SANTOS", "VALID THRU", "1234-5678-9012"])).toBeNull();
    });
  });

  describe("Voter's ID", () => {
    it.each([
      ["ESMA-0000A-D0400JDC10000", "ESMA-0000A-D0400JDC10000"],
      ["ESMA-0000A-D0400JDC 10000", "ESMA-0000A-D0400JDC10000"],
      ["ESMA-0000A-DO400JDC10000", "ESMA-0000A-D0400JDC10000"],
      ["VIN: 7501-0019A-C1490BCD20000", "7501-0019A-C1490BCD20000"],
      ["ESMA-0000A-D0400JDC 1000", null],
    ])("reads the voter number %j", async (line, expected) => {
      expect(await value("id_number", typed("Voter's ID"), [line])).toBe(expected);
    });

    it("offers a registration date as another date, never as the birth date", async () => {
      const f = await run(typed("Voter's ID", { birth_date: read("2023-01-02") }), ["Date of Registration as an Overseas Voter", "02 January 2023"]);
      expect(f.birth_date).toEqual(read("2023-01-02", "other_date"));
      const birth = await run(typed("Voter's ID", { birth_date: read("1990-01-02") }), ["Petsa ng Kapanganakan/Date of Birth", "02 January 1990"]);
      expect(birth.birth_date).toEqual(read("1990-01-02"));
    });

    it("does not take the place under COMMISSION ON ELECTIONS as the name", async () => {
      const place = () => typed("Voter's ID", { surname: read("SAMPLE TOWN"), given_names: read("SAMPLE") });
      const top = ["COMMISSION ON ELECTIONS", "SAMPLE TOWN, SAMPLE"];
      expect(await value("surname", place(), [...top, "ApelyidolLast Name.", "DELA CRUZ"])).toBe("DELA CRUZ");
      const none = await run(place(), top);
      expect([none.surname?.value ?? null, none.given_names?.value ?? null]).toEqual([null, null]);
      expect(await value("surname", typed("Voter's ID", { surname: read("DELA CRUZ") }), [...top, "DELA CRUZ, JUAN"])).toBe("DELA CRUZ");
    });

    it("reads a middle name of one letter under its label, and no address made of labels", async () => {
      expect(await value("middle_name", typed("Voter's ID"), ["Panggitnang Apelyido/Middle Name", "D"])).toBe("D");
      expect(await value("middle_name", typed("Voter's ID"), ["Panggitnang Apelyido/Middle Name", "Petsa ng Kapanganakan/Date of Birth"])).toBeNull();
      expect(await value("address", typed("Voter's ID", { address: read("Middle Name Petsa ng Kapanganakan Date of Birth") }), [])).toBeNull();
      expect(await value("address", typed("Voter's ID", { address: read("12 SAMPLE ST DILA SANTA ROSA LAGUNA") }), [])).toBe("12 SAMPLE ST DILA SANTA ROSA LAGUNA");
    });
  });

  describe("TIN card", () => {
    const tin: Printed = ["123-456-789", 200, 100, 560, 140];

    it("reads the name printed in the TIN's own column", async () => {
      const side: Printed = ["SCAN TO VALIDATE INFO", 700, 60, 1000, 80];
      expect(await run(typed("TIN ID"), [side, tin, ["LUNA", 900, 150, 990, 180], ["JUAN D. DELA CRUZ", 200, 170, 580, 200]]))
        .toMatchObject({ surname: { value: "DELA CRUZ" }, given_names: { value: "JUAN D." } });
      expect(await run(typed("TIN ID"), [["Dela Cruz, Juan", 118, 242, 380, 275], ["TIN: 123-456-789-000", 117, 327, 520, 365]]))
        .toMatchObject({ surname: { value: "DELA CRUZ" }, given_names: { value: "JUAN" } });
      expect(await run(typed("TIN ID"), [tin, ["Juan Santos", 200, 170, 420, 200]])).toMatchObject({ surname: { value: "SANTOS" }, given_names: { value: "JUAN" } });
    });

    it("takes no other print for the name, and keeps a name that was read", async () => {
      for (const text of ["SCAN TO VALIDATE INFO", "JUAN PEDRO DELA", "DATE OF ISSUE"]) {
        expect(await value("surname", typed("TIN ID"), [tin, [text, 200, 170, 580, 200]]), text).toBeNull();
      }
      expect(await value("surname", typed("TIN ID", { surname: read("LUNA") }), [tin, ["JUAN SANTOS", 200, 170, 580, 200]])).toBe("LUNA");
      expect(await value("surname", typed("Senior Citizen ID"), [tin, ["JUAN SANTOS", 200, 170, 580, 200]])).toBeNull();
      const header = await run(typed("TIN ID", { surname: read("REVENUE"), given_names: read("BURTAU OF INTERNAL", "ambiguous_split") }), []);
      expect([header.surname?.value ?? null, header.given_names?.value ?? null]).toEqual([null, null]);
    });

    it("reads a birth date printed in numbers, and says when the day and month could be swapped", async () => {
      const birth = async (line: string) => (await run(typed("TIN ID"), [line])).birth_date;
      expect(await birth("Birth Date: 01/01/1990")).toEqual(read("1990-01-01"));
      expect(await birth("DATE OF BIRTH: 01/02/1990")).toEqual(read("1990-01-02", "date_order"));
      expect(await birth("DATE OF ISSUE: 01/01/2017")).toBeUndefined();
      expect(await birth("DATE OF BIRTH: 00/02/1990")).toBeUndefined();
      expect(await birth("DATE OF BIRTH: 01/02/2090")).toBeUndefined();
    });
  });

  describe("Postal ID", () => {
    it.each([
      ["PAN 100141234567 P", "100141234567P"],
      ["PAN 100141234567 PUPOSTAL", "100141234567"],
      ["P8N: 1001 4123 4567 P", "100141234567P"],
      ["PAN 1001412345 P", null],
      ["PAN 1001 4123 4567 8901", null],
    ])("reads the PRN after a misread label: %j", async (line, expected) => {
      expect(await value("id_number", typed("Postal ID"), [line])).toBe(expected);
    });

    it("refuses two different PRNs, and other cards", async () => {
      expect(await value("id_number", typed("Postal ID"), ["PAN 100141234567 P", "PAN 100141234568 P"])).toBeNull();
      expect(await value("id_number", typed("SSS ID"), ["PAN 100141234567 P"])).toBeNull();
    });

    it("offers a recent date as another date: the validity date is printed apart from its label", async () => {
      const birth = async (kind: string, date: string) => (await run(typed(kind, { birth_date: read(date) }), [])).birth_date?.reason;
      expect(await birth("Postal ID", "2024-12-01")).toBe("other_date");
      expect(await birth("Postal ID", "1990-01-02")).toBe("generic_read");
      expect(await birth("UMID", "2024-12-01")).toBe("generic_read");
      // The youngest holder's birth year still counts as one: fifteen years back.
      const year = Number(today().slice(0, 4));
      expect(await birth("Postal ID", `${year - 15}-01-02`)).toBe("generic_read");
      expect(await birth("Postal ID", `${year - 14}-01-02`)).toBe("other_date");
    });

    it("splits the middle name the card prints before the surname", async () => {
      const split = async (kind: string, given: string) => {
        const f = await run(typed(kind, { surname: read("DELA CRUZ"), given_names: read(given, "ambiguous_split") }), []);
        return [f.given_names?.value, f.middle_name?.value ?? null];
      };
      expect(await split("Postal ID", "JUAN REYES")).toEqual(["JUAN", "REYES"]);
      expect(await split("Postal ID", "JUAN PEDRO DELA PEÑA")).toEqual(["JUAN PEDRO", "DELA PEÑA"]);
      expect(await split("Postal ID", "JUAN REYES JR")).toEqual(["JUAN JR", "REYES"]);
      expect(await split("Postal ID", "JUAN")).toEqual(["JUAN", null]);
      expect(await split("Postal ID", "JUAN JR")).toEqual(["JUAN JR", null]);
      expect(await split("PRC ID", "JUAN REYES")).toEqual(["JUAN REYES", null]);
    });

    it("does not take the card's header for a name", async () => {
      const f = await run(typed("Postal ID", { surname: read("LPOSTO"), given_names: read("POSTAL", "ambiguous_split"), middle_name: read("ID", "ambiguous_split") }), []);
      expect([f.surname?.value ?? null, f.given_names?.value ?? null, f.middle_name?.value ?? null]).toEqual([null, null, null]);
    });
  });

  describe("National ID given names on two lines", () => {
    const label: Printed = ["Mga Pangalan/Given Names", 730, 450, 1180, 490];
    const first: Printed = ["co : a JUAN PEDRO %", 500, 495, 1480, 535];
    const next: Printed = ["Gitnang Apelyido/Middle Name", 734, 622, 1242, 659];
    const fields = (given: string | null = "MIGUEL") => typed("PhilSys National ID", { given_names: { value: given, state: "prefill" } });

    it("joins both lines, for checking", async () => {
      expect((await run(fields(), [label, first, ["MIGUEL", 730, 566, 1000, 611], next])).given_names).toEqual(read("JUAN PEDRO MIGUEL"));
    });

    it("leaves one line, a value beside it, the middle name, and other cards alone", async () => {
      expect((await run(fields(), [label, ["MIGUEL", 730, 495, 1000, 540], next])).given_names).toEqual({ value: "MIGUEL", state: "prefill" });
      expect(await value("given_names", fields(), [label, ["MIGUEL", 730, 495, 1000, 540], ["REYES", 1300, 500, 1450, 540], next])).toBe("MIGUEL");
      // The middle name's label was misread: the line under it is still not a given name.
      expect(await value("given_names", fields(), [label, ["MIGUEL", 730, 495, 1000, 540], ["Gitnang Apelyido Middle Name", 734, 550, 1242, 580], ["REYES", 734, 585, 900, 620]])).toBe("MIGUEL");
      expect(await value("given_names", { ...fields(), middle_name: read("REYES") }, [label, ["MIGUEL", 730, 495, 1000, 540], ["REYES", 734, 550, 900, 590]])).toBe("MIGUEL");
      expect(await value("given_names", typed("UMID", { given_names: read("MIGUEL") }), [label, first, ["MIGUEL", 730, 566, 1000, 611], next])).toBe("MIGUEL");
    });
  });

  describe("passport code line with stray filler letters", () => {
    const passport = () => typed("Philippine Passport", { given_names: { value: null, state: "review", reason: "unclear_characters" } });
    const line = (given: string, tail: string) => `P<PHLDELA<CRUZ<<${given}<<${tail}`;

    it("reads the given name two reads agree on", async () => {
      expect((await run(passport(), [line("JUAN<PEDRO", "<<<<<<EE EE ELE LLL"), line("JUAN<PEDRO", "<<<<<<S<<K<<")])).given_names).toEqual(read("JUAN PEDRO", "mrz_only"));
    });

    it("refuses one read, two that disagree, and real words in the filler", async () => {
      expect(await value("given_names", passport(), [line("JUAN", "<<<<S<<")])).toBeNull();
      expect(await value("given_names", passport(), [line("JUAN", "<<<<S<<"), line("JUAM", "<<<<S<<")])).toBeNull();
      expect(await value("given_names", passport(), [line("JUAN", "PEDRO<<<"), line("JUAN", "PEDRO<<<")])).toBeNull();
    });
  });

  describe("second read in the other page mode", () => {
    /** Stands in for Tesseract: `first` in the default page mode, `second` in page mode 6. */
    const scanWith = async (first: string[], second: string[], probe = false) => {
      const { scanAll, SECOND_PSM, tesseract } = await import("./pipeline");
      const { Gray } = await import("./image");
      const { Line } = await import("./types");
      const modes: (number | undefined)[] = [];
      const readLines = async (_image: unknown, psm?: number) => {
        modes.push(psm);
        return (psm === SECOND_PSM ? second : first).map((text) => new Line(text, 90));
      };
      const engine = { NAME: tesseract.NAME, readLines, orientation: async (): Promise<[number, number]> => [0, 0] };
      const result = await scanAll(new Gray(320, 200, new Uint8Array(320 * 200).fill(128)), null, engine, { probe });
      return { fields: result.fields as Read, secondReads: modes.filter((mode) => mode === SECOND_PSM).length };
    };
    const philHealth = ["12-345678901-2", "DELA CRUZ, JUAN LUNA"];

    it("reads a glossy card the default page mode cannot, as low confidence", async () => {
      const { fields } = await scanWith([], philHealth);
      expect(fields).toMatchObject({ id_type: read("PhilHealth ID", "low_confidence"), id_number: read("12-345678901-2", "low_confidence"),
        surname: read("DELA CRUZ", "low_confidence"), given_names: read("JUAN", "low_confidence"), middle_name: read("LUNA", "low_confidence") });
    });

    it("is skipped on a camera probe and when nothing is missing", async () => {
      expect((await scanWith([], philHealth, true)).secondReads).toBe(0);
      expect((await scanWith([...philHealth, "January 02, 1990"], philHealth)).secondReads).toBe(0);
    });

    it("keeps every value of the first read", async () => {
      const { fields } = await scanWith(["UNIFIED MULTI-PURPOSE ID", "CRN 0000-1234567-8"], ["UNIFIED MULTI-PURPOSE ID", "CRN 0000-1234567-3", "1990/01/02"]);
      expect(fields.id_number?.value).toBe("0000-1234567-8");
      expect(fields.birth_date).toEqual(read("1990-01-02", "low_confidence"));
    });

    it("uses no name, type or number from a read without a number in the issuer's format", async () => {
      expect((await scanWith([], ["SOCIAL SECURITY SYSTEM", "JUAN SANTOS"])).fields).toEqual({});
      const { fields } = await scanWith(["UNIFIED MULTI-PURPOSE ID"], ["UNIFIED MULTI-PURPOSE ID", "D024-121511", "JUAN SANTOS"]);
      expect([fields.id_number, fields.surname]).toEqual([undefined, undefined]);
      // Another card type in the second read: the two reads do not agree on what the card is.
      expect((await scanWith(["UNIFIED MULTI-PURPOSE ID"], philHealth)).fields.surname).toBeUndefined();
    });
  });

  describe("driver's licence", () => {
    const licence = async (printed: string[], extra: Record<string, unknown> = {}): Promise<Read> => {
      const { addLtoRow } = await import("./lto-row");
      const fields = typed("LTO Driver's License", extra);
      addLtoRow(fields as never, printed.map((text) => ({ text })));
      return fields as Read;
    };

    it("reads the sex when PHL was read apart from its row", async () => {
      expect((await licence(["M 1990/01/02 70", "PHL"])).sex).toEqual(read("M"));
      expect((await licence(["M 1990/01/02 70", "F 1991/01/02 70"])).sex).toBeUndefined();
    });

    it("drops a birth date no licence holder can have: it is the issue or expiry date", async () => {
      expect((await licence([], { birth_date: read("2022-01-02") })).birth_date?.value ?? null).toBeNull();
      expect((await licence([], { birth_date: read("1990-01-02") })).birth_date?.value).toBe("1990-01-02");
      // A holder is at least 16: kept on that birthday, dropped a year later.
      const [year, day] = [Number(today().slice(0, 4)), today().slice(4)];
      expect((await licence([], { birth_date: read(`${year - 16}${day}`) })).birth_date?.value).toBe(`${year - 16}${day}`);
      expect((await licence([], { birth_date: read(`${year - 15}${day}`) })).birth_date?.value ?? null).toBeNull();
    });

    it("offers a number whose zeros were read as the letter O", async () => {
      expect((await licence(["NO1-23-456789|, | 2030/01/02"])).id_number).toEqual(read("N01-23-456789", "number_misread"));
      expect((await licence(["N0O1-23-456789"])).id_number).toBeUndefined();
      expect((await licence(["NO1-23-456789"], { id_number: read("N01-23-456780") })).id_number?.value).toBe("N01-23-456780");
    });

    it("leaves other cards alone", async () => {
      const { addLtoRow } = await import("./lto-row");
      const fields: Read = typed("Postal ID", { birth_date: read("2022-01-02") });
      addLtoRow(fields as never, [{ text: "M 1990/01/02 70" }, { text: "NO1-23-456789" }]);
      expect(fields).toEqual({ id_type: read("Postal ID"), birth_date: read("2022-01-02") });
    });
  });
});
