// @vitest-environment node
/** The Postal ID steps on made-up cards: positions follow the card's layout, every value is fictional. */
import { describe, expect, it } from "vitest";
import { addCardNumber } from "./card-number";
import { Gray } from "./image";
import { scanAll, tesseract, type Engine } from "./pipeline";
import { agree, printedName, printedNumber, readPostalAddress, readPostalName, readPostalNumber, type NumberRead } from "./postal-card";
import { Box, Line, type Fields } from "./types";

const at = (text: string, x: number, y: number, width = 300, height = 34) => new Line(text, 90, new Box(x, y, x + width, y + height));
const texts = (...rows: string[]) => rows.map((text) => new Line(text, 90));
const review = (value: string) => ({ value, state: "review" as const, reason: "generic_read" });

const NAME = at("JUAN PEDRO REYES SANTOS", 480, 250, 900);
const card = (change: Partial<Record<"name" | "label" | "birth" | "row1" | "row2" | "nationality", Line | null>> = {}) => {
  const lines = {
    header: at("POSTAL IDENTITY CARD", 820, 45, 500), label: at("First Name, Middle Name, Surname, Suffix", 457, 214, 380), name: NAME as Line | null,
    row1: at("BRGY. DILA LG40021", 470, 360, 800) as Line | null, row2: at("SANTA ROSA LAGUNA", 470, 422, 480) as Line | null,
    birthLabel: at("Date of Birth", 784, 527, 130), birth: at("02 Jan 91", 793, 579, 220) as Line | null,
    nationality: at("Nationality", 782, 623, 106, 22) as Line | null, office: at("Issuing Post Office", 783, 707, 189), valid: at("Valid Until", 780, 806, 110),
    until: at("17 Sep 29", 784, 867, 223), ...change,
  };
  return Object.values(lines).filter((line): line is Line => !!line);
};
const read = (lines: Line[], fields: Fields = {}) => { addCardNumber(fields, lines); return fields; };

describe("Postal ID rows", () => {
  it("names the card by its post office label when the header was not read", () => {
    expect(read([at("Issuing Post Office", 783, 707)]).id_type?.value).toBe("Postal ID");
  });

  it("names the card by its column of values when the header is out of the picture and the labels are too small to read", () => {
    const values = [NAME, at("BRGY. DILA LG40021", 470, 360, 800), at("SANTA ROSA LAGUNA", 470, 422, 480), at("02 Jan 91", 793, 579, 220), at("PHL", 790, 677, 76), at("MNL.QC", 786, 768, 140), at("17 Sep 29", 784, 867, 223)];
    const f = read(values);
    expect([f.id_type?.value, f.birth_date?.value, f.surname?.value]).toEqual(["Postal ID", "1991-01-02", "SANTOS"]);
    // Without the later date, or with rows at other distances or out of line, it could be another card.
    expect(read(values.slice(0, -1)).id_type).toBeUndefined();
    expect(read([...values.slice(0, -1), at("17 Sep 29", 784, 1100, 223)]).id_type).toBeUndefined();
    expect(read([...values.slice(0, -1), at("17 Sep 29", 984, 867, 223)]).id_type).toBeUndefined();
  });

  it("takes the name and the address by their place, over a label or noise read as either", () => {
    for (const wrong of [{}, { surname: review("VEL"), given_names: review("VES"), address: review("First Name, Middle Name") }] as Fields[]) {
      const f = read(card(), wrong);
      expect([f.given_names?.value, f.middle_name?.value, f.surname?.value]).toEqual(["JUAN PEDRO", "REYES", "SANTOS"]);
      expect(f.address?.value).toBe("BRGY. DILA LG40021 SANTA ROSA LAGUNA");
    }
  });

  it("never takes an address row for the name, nor a name that lost its first word", () => {
    expect(read(card({ name: null })).surname).toBeUndefined();
    expect(read(card({ name: null, row1: at("SITIO MALINIS", 470, 360), row2: at("DILA", 470, 422) })).surname).toBeUndefined();
    expect(read(card({ name: at("PEDRO REYES SANTOS", 640, 250, 700) })).surname).toBeUndefined();
  });

  it("takes no name from half a row, or from a row with a mark where a letter was not read", () => {
    expect(read([...card({ name: at("JUAN PEDRO", 480, 250, 300) }), at("SANTOS", 1000, 252, 260)]).surname).toBeUndefined();
    expect(read(card({ name: at("JUAN P/DRO REYES SANTOS", 480, 250, 900) })).surname).toBeUndefined();
  });

  it("leaves the address alone when the step to the next row is too long: a row between was not read", () => {
    const far = card({ row1: at("12 SAMPLE ST", 470, 360, 400), row2: at("SANTA ROSA LAGUNA", 470, 468, 480) });
    expect(read(far).address?.value ?? "").not.toBe("12 SAMPLE ST SANTA ROSA LAGUNA");
  });

  it("keeps the reader's longer address when a row was not found by its place", () => {
    const whole = "12 SAMPLE ST BRGY. DILA LG40021 SANTA ROSA LAGUNA";
    expect(read(card(), { address: review(whole) }).address?.value).toBe(whole);
  });
});

describe("Postal ID birth date", () => {
  it.each([["02 Jan 9l", "1991-01-02"], ["O2 Jan 0l", "2001-01-02"], ["02 Jan 1991", "1991-01-02"]])("reads %j, not the validity date", (text, iso) => {
    expect(read(card({ birth: at(text, 793, 579) }), { birth_date: review("2021-09-17") }).birth_date?.value).toBe(iso);
  });

  it("takes no date from the validity row", () => {
    expect(read(card({ birth: null })).birth_date).toBeUndefined();
  });
});

describe("Postal ID name and address, read on their own", () => {
  const photo = new Gray(1600, 920, new Uint8Array(1600 * 920).fill(128));
  const names = (fields: Fields) => ["given_names", "surname"].map((key) => fields[key]?.value);
  const page = (): Fields => ({ given_names: review("JUEN PEDRO"), middle_name: review("REYES"), surname: review("SANTOS") });
  const run = async (fields: Fields, eng: string, spa: string, third = "", lines = card()) => {
    let calls = 0;
    await readPostalName(fields, photo, lines, async (_image, lang) => { calls++; return texts(lang === "spa" ? spa : calls > 2 ? third : eng); });
    return fields;
  };

  it("fills the name both language data agree on, over a letter the page read got wrong", async () => {
    const fields = await run(page(), "JUAN PEDRO REYES SANTOS", "| JUAN PEDRO REYES SANTOS");
    expect(names(fields)).toEqual(["JUAN PEDRO REYES", "SANTOS"]);
    expect(fields.surname?.reason).toBe("generic_read");
  });

  it("takes one that a third read or the page read backs, and only offers a name nothing backs", async () => {
    expect(names(await run(page(), "JUEN PEDRO REYES SANTOS", "JUAN PEDRO REYES SANTOS", "JUAN PEDRO REYES SANTOS"))).toEqual(["JUAN PEDRO REYES", "SANTOS"]);
    expect((await run(page(), "JUEN PEDRO REYES SANTOS", "")).surname?.reason).toBe("generic_read");
    const doubted = await run(page(), "JUAN PEDRO REYES SANTOS", "JUIN PEDRO REYES SANTOS");
    for (const key of ["given_names", "middle_name", "surname"]) expect(doubted[key]?.reason).toBe("name_misread");
    expect((await run({}, "JUAN PEDRO REYES SANTOS", "")).surname).toMatchObject({ value: "SANTOS", reason: "name_misread" });
  });

  it("keeps a surname's particles and puts a suffix with the given names", async () => {
    const row = "JUAN REYES DELA CRUZ JR.";
    expect(names(await run({}, row, row))).toEqual(["JUAN REYES JR.", "DELA CRUZ"]);
  });

  it("finds no name in labels, address rows or two rows that could both be one", () => {
    for (const rows of [["FIRST NAME MIDDLE NAME"], ["BRGY. DILA"], ["Juan Santos"], ["JUAN SANTOS", "PEDRO REYES"], ["SANTOS"], ["JUAN SANTOS |"], ["MALINIS SUBDIVISION"]]) expect(printedName(texts(...rows))).toBeNull();
  });

  it("finds no name in one piece of a row read in two", () => {
    expect(printedName([at("JUAN PEDRO REYES", 480, 250, 600), at("SANTOS", 1150, 252, 200)])).toBeNull();
    expect(printedName([at("JUAN PEDRO REYES SANTOS", 480, 250, 900), at("TES", 480, 320, 60), at("ey", 1400, 250, 60)])).toBe("JUAN PEDRO REYES SANTOS");
    expect(printedName([at("AN PEDRO REYES SANTOS", 90, 10, 500)], 63)).toBeNull();
  });

  it("finds no name where a mark or digit stands for a letter or a suffix, and drops specks", () => {
    for (const row of ["JUAN REYES CRU2", "|SABEL REYES CRUZ", "0SCAR REYES CRUZ", "JUAN REYES SANTOS 1!", "JUAN REYES SANTOS 111"]) expect(printedName(texts(row))).toBeNull();
    for (const [row, name] of [["\"JUAN REYES CRUZ", "JUAN REYES CRUZ"], ["| JUAN REYES CRUZ.", "JUAN REYES CRUZ"], ["MA. TERESA REYES CRUZ", "MA. TERESA REYES CRUZ"], ["ANA. LIZA CRUZ JR.", "ANA LIZA CRUZ JR."], ["_JUAN REYEs CRUZ", "JUAN REYES CRUZ"]]) expect(printedName(texts(row!))).toBe(name);
  });

  it("corrects a middle name or an Ñ the page read got wrong, and keeps an Ñ only the page read has", async () => {
    const wrong = (): Fields => ({ ...page(), given_names: review("JUAN PEDRO"), middle_name: review("REVES") });
    expect(names(await run(wrong(), "JUAN PEDRO REYES SANTOS", "JUAN PEDRO REYES SANTOS"))).toEqual(["JUAN PEDRO REYES", "SANTOS"]);
    const cruz = (surname: string): Fields => ({ given_names: review("JUAN"), surname: review(surname) });
    expect(names(await run(cruz("NUNEZ"), "JUAN NUNEZ", "JUAN NUÑEZ"))).toEqual(["JUAN", "NUÑEZ"]);
    expect(names(await run(cruz("NUÑEZ"), "JUAN NUNEZ", "JUAN NUNEZ"))).toEqual(["JUAN", "NUÑEZ"]);
    // The page read backs a strip read only with the same middle name.
    expect((await run(wrong(), "JUAN PEDRO REYES SANTOS", "JUAN PEDRO RETES SANTOS", "JUAN PEDRO RENES SANTOS")).surname?.reason).toBe("name_misread");
  });

  it("only offers a name and an address with glare on their strip, though the reads agree", async () => {
    const lit = (y: number) => {
      const data = new Uint8Array(1600 * 920).fill(128);
      for (let row = y; row < y + 40; row++) data.fill(255, row * 1600 + 900, row * 1600 + 980);
      return new Gray(1600, 920, data);
    };
    const row = "JUAN PEDRO REYES SANTOS";
    for (const [y, reason] of [[250, "name_misread"], [700, "generic_read"]] as const) {
      const fields = page();
      await readPostalName(fields, lit(y), card(), async () => texts(row));
      expect(fields.surname?.reason).toBe(reason);
    }
    const fields: Fields = {};
    await readPostalAddress(fields, lit(422), card(), async () => texts("BRGY. DILA LG40021", "SANTA ROSA LAGUNA"));
    expect(fields.address?.reason).toBe("conflict");
  });

  it("replaces the address only when no row is missing", async () => {
    const fields: Fields = { address: review("Address DERGY- DILA") };
    await readPostalAddress(fields, photo, card(), async () => texts("BRGY. DILA LG40021", "SANTA ROSA LAGUNA", "small print"));
    expect(fields.address).toEqual(review("BRGY. DILA LG40021 SANTA ROSA LAGUNA"));
    await readPostalAddress(fields, photo, card({ row1: at("12 SAMPLE ST", 470, 355), row2: at("BRGY. DILA", 470, 400) }), async () => texts("SANTA ROSA LAGUNA"));
    expect(fields.address?.value).toBe("BRGY. DILA LG40021 SANTA ROSA LAGUNA");
  });

  it("only offers an address the page read has otherwise, or that may miss a row", async () => {
    const street = [...card({ row1: at("12 SAMPLE ST", 470, 345, 400), row2: at("BRGY. DILA LG40021", 470, 385, 800) }), at("SANTA ROSA LAGUNA", 470, 425, 480)];
    const reason = async (...rows: string[]) => {
      const fields: Fields = {};
      await readPostalAddress(fields, photo, street, async () => rows.flatMap((row, i) => (row ? [at(row, 20, 10 + 40 * i, 400, 30)] : [])));
      return fields.address?.reason;
    };
    // The post office code is not part of the address, and a small letter beside a capital is a capital.
    expect(await reason("12 SAMPLE sT", "BRGY. DILA LG40O2l", "SANTA ROSA LAGUNA")).toBe("generic_read");
    expect(await reason("42 SAMPLE ST", "BRGY. DILA LG40021", "SANTA ROSA LAGUNA")).toBe("street_misread");
    expect(await reason("12 SAMPLE ST", "BRGY. DILA LG40021", "r~ 4b", "SANTA ROSA LAGUNA")).toBe("conflict");
    // Fewer rows than the page has: the page's address stays.
    expect(await reason("12 SAMPLE ST", "", "SANTA ROSA LAGUNA")).toBeUndefined();
    const fields: Fields = {};
    await readPostalAddress(fields, photo, card({ row1: at("12 SAMPLE ST", 470, 345, 400), row2: null }), async () => [at("12 SAMPLE ST", 20, 10, 400, 30), at("SANTA ROSA LAGUNA", 20, 100, 400, 30)]);
    expect(fields.address?.reason).toBe("conflict");
  });

  it("offers the page's name and number, and keeps the rest, when the separate reads fail", async () => {
    const lines = [...card(), at("PRN G31706482950 P", 80, 800, 380)];
    const engine: Engine = { NAME: tesseract.NAME, readLines: async () => lines, orientation: async () => [0, 0], readStrip: async () => { throw new Error("no reader"); } };
    const { fields } = await scanAll(photo, null, engine);
    expect(fields.surname?.reason).toBe("name_misread");
    expect(fields.id_number?.reason ?? "number_misread").toBe("number_misread");
    expect(fields.birth_date?.value).toBe("1991-01-02");
  });
});

describe("Postal ID number", () => {
  it.each([
    ["PRN G317OL482950 P|", "G31706482950P"], // 0 read as O, the card's 6 as L
    ["PRN 100141234567 P", "100141234567P"],
    ["PRN A31706482950 BP", "A31706482950P"],
    ["PRN G317OL4829950 P", null], // 13 characters
    ["PRN G317OL48295 P", null],
    ["HOLDER'S SIGNATURE", null],
  ])("reads %j as %j", (text, number) => expect(printedNumber([text, "| f"])).toBe(number));

  const reads = (...list: [string, string][]): NumberRead[] => list.map(([number, cut]) => ({ number, cut }));
  const good = "G31706482950P", bad = "G31704482950P";
  it("is sure only when every read agrees, reads of two different cuts among them", () => {
    expect(agree(reads([good, "near"], [good, "deep"]))).toEqual({ number: good, sure: true });
    expect(agree(reads([good, "near"], [good, "near"]))?.sure).toBe(false);
    expect(agree(reads([good, "near"], [good, "deep"], [good, "deep"], [bad, "near"]))).toEqual({ number: good, sure: false });
    expect(agree(reads([good, "near"], [bad, "deep"]))).toBeNull();
  });

  it("is not sure of a last letter only one read shows, or that reads differ on", () => {
    expect(agree(reads([good, "near"], [good.slice(0, 12), "deep"]))?.sure).toBe(false);
    expect(agree(reads([good, "near"], [`${good.slice(0, 12)}F`, "deep"], [good, "deep"]))?.sure).toBe(false);
  });

  it("reads a leading 6 or C as the G most reads saw, and is not sure of a digit that may be a letter", () => {
    expect(agree(reads(["631706482950P", "near"], [good, "deep"]))).toEqual({ number: good, sure: false });
    expect(agree(reads(["631706482950P", "near"], [good, "deep"], [good, "near"]))).toEqual({ number: good, sure: true });
    for (const lead of "C60258") expect(agree(reads([`${lead}31706482950P`, "near"], [`${lead}31706482950P`, "deep"]))?.sure).toBe(false);
  });

  it("is not sure of an 8 or 6 on an older card, whose zeros have a stroke through them, nor of a last F", () => {
    const both = (number: string) => agree(reads([number, "near"], [number, "deep"]))?.sure;
    expect(both("188143254397P")).toBe(false);
    expect(both("100143254397P")).toBe(true);
    expect(both("A08143254367P")).toBe(true);
    // An I or T read as a 1: the older numbers have two zeros after theirs.
    expect(both("531706482951P")).toBe(false);
    expect(both("A01143254397F")).toBe(false);
  });

  const photo = new Gray(1600, 920, new Uint8Array(1600 * 920).fill(128));
  const run = async (rows: string[], probe = false, fields: Fields = {}) => {
    let calls = 0;
    await readPostalNumber(fields, photo, card(), async () => texts(rows[calls++ % rows.length]!), probe);
    return { field: fields.id_number, calls };
  };
  it("stops when the cuts agree, and offers a number they do not settle", async () => {
    expect(await run([`PRN ${good}`])).toMatchObject({ calls: 2, field: { value: good, reason: "generic_read" } });
    expect((await run([`PRN ${good}`, `PRN ${bad}`, "", `PRN ${good}`, `PRN ${good}`, `PRN ${good}`])).field).toMatchObject({ value: good, reason: "number_misread" });
    expect(await run([`PRN ${good}`, `PRN ${bad}`], true)).toEqual({ calls: 2, field: undefined });
    // A live frame without a number in either cut goes on at once; a photo gets every read.
    expect([(await run([""], true)).calls, (await run([""])).calls]).toEqual([2, 6]);
  });

  it("checks the number the page read found, whatever it starts with", async () => {
    expect(await run([`PRN ${good}`], false, { id_number: review(good) })).toMatchObject({ calls: 1, field: { value: good, reason: "generic_read" } });
    expect((await run([""], false, { id_number: review(good) })).field?.reason).toBe("number_misread");
    expect((await run([`PRN ${bad}`], true, { id_number: review(good) })).field?.reason).toBe("number_misread");
  });

  it("looks around the page's own number when the labels do not show where it is", async () => {
    const lines = [at(`PRN ${good}`, 80, 800)];
    const fields: Fields = { id_number: review(good) };
    await readPostalNumber(fields, photo, lines, async () => texts(`PRN ${good}`), false);
    expect(fields.id_number?.reason).toBe("generic_read");
    const unread: Fields = {};
    await readPostalNumber(unread, photo, [at("PREMIUM", 80, 800)], async () => { throw new Error("no strip to read"); }, false);
    expect(unread).toEqual({});
  });

  it("runs in a scan of a Postal ID only", async () => {
    let strips = 0;
    const engine = (lines: Line[]): Engine => ({ NAME: tesseract.NAME, readLines: async () => lines, orientation: async () => [0, 0], readStrip: async () => { strips++; return texts(`PRN ${good}`); } });
    expect((await scanAll(photo, null, engine(card()))).fields.id_number?.value).toBe(good);
    expect(strips).toBeGreaterThan(0);
    strips = 0;
    await scanAll(photo, null, engine([at("UNIFIED MULTI-PURPOSE ID", 400, 40), at("Date of Birth", 784, 527), at("Valid Until", 780, 806)]));
    expect(strips).toBe(0);
  });
});
