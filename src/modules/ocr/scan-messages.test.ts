import { describe, expect, it } from "vitest";
import { checkRead, frontEvidence, readSignature, reasonText } from "./scan-messages";
import type { ScanResult } from "./types";

describe("reasonText", () => {
  it("explains a date that may be a registration or validity date", () => {
    expect(reasonText("other_date")).toBe("This may be another date on the card, not the birth date. Check it against the card.");
    expect(reasonText("date_order")).toBe("The card prints this date in numbers only. Check which is the month and which is the day.");
  });
});

describe("readSignature", () => {
  const front = { lastName: "SAMPLE", firstName: "ANA", dateOfBirth: "1990-01-02", governmentIdNumber: "N01-23-456789" };

  it("returns the main details when a name, birth date and valid ID number were read", () => {
    expect(readSignature(front, "primary", { validIdNumber: true })).toBe(JSON.stringify(["SAMPLE", "ANA", "1990-01-02", "N01-23-456789"]));
  });

  it("differs when one letter of the name differs, so two reads must agree", () => {
    const other = readSignature({ ...front, firstName: "NA" }, "primary", { validIdNumber: true });
    expect(other).not.toBe(readSignature(front, "primary", { validIdNumber: true }));
  });

  it("returns null without a birth date, a name, or an ID number or full front", () => {
    expect(readSignature({ ...front, dateOfBirth: undefined }, "primary", { validIdNumber: true })).toBeNull();
    expect(readSignature({ dateOfBirth: "1990-01-02" }, "primary", { validIdNumber: true })).toBeNull();
    expect(readSignature(front, "primary", { validIdNumber: false, fullFront: false })).toBeNull();
    expect(readSignature(front, "primary", { validIdNumber: false, fullFront: true })).not.toBeNull();
  });

  it("reads the supplementary holder's keys", () => {
    const sec = { secLastName: "SAMPLE", secDateOfBirth: "1990-01-02" };
    expect(readSignature(sec, "supplementary", { validIdNumber: false, fullFront: true })).not.toBeNull();
    expect(readSignature(sec, "primary", { validIdNumber: false, fullFront: true })).toBeNull();
  });

  it("keeps a PRC or SSS card front without a printed birth date when a name and a valid ID number were read", () => {
    const prc = { lastName: "DELA CRUZ", firstName: "JUAN", governmentIdType: "PRC ID", governmentIdNumber: "0123456" };
    expect(readSignature(prc, "primary", { validIdNumber: true })).toBe(JSON.stringify(["DELA CRUZ", "JUAN", null, "0123456"]));
    const sss = { firstName: "JUAN", governmentIdType: "SSS ID", governmentIdNumber: "34-1234567-8" };
    expect(readSignature(sss, "primary", { validIdNumber: true })).toBe(JSON.stringify([null, "JUAN", null, "34-1234567-8"]));
    // Two frames must still agree on the number.
    expect(readSignature({ ...prc, governmentIdNumber: "0123457" }, "primary", { validIdNumber: true })).not.toBe(readSignature(prc, "primary", { validIdNumber: true }));
    const sec = { secLastName: "DELA CRUZ", secGovernmentIdType: "PRC ID", secGovernmentIdNumber: "0123456" };
    expect(readSignature(sec, "supplementary", { validIdNumber: true })).not.toBeNull();
  });

  it("still needs a birth date without a valid number, a name, or a PRC or SSS card", () => {
    const prc = { lastName: "DELA CRUZ", firstName: "JUAN", governmentIdType: "PRC ID", governmentIdNumber: "0123456" };
    expect(readSignature(prc, "primary", { validIdNumber: false, fullFront: true })).toBeNull();
    expect(readSignature({ governmentIdType: "PRC ID", governmentIdNumber: "0123456" }, "primary", { validIdNumber: true })).toBeNull();
    for (const type of ["UMID", "Postal ID", "Philippine National ID", "Other", undefined]) {
      expect(readSignature({ ...prc, governmentIdType: type }, "primary", { validIdNumber: true }), String(type)).toBeNull();
    }
    expect(readSignature({ secLastName: "DELA CRUZ", governmentIdType: "PRC ID", secGovernmentIdNumber: "0123456" }, "supplementary", { validIdNumber: true })).toBeNull();
  });
});

describe("frontEvidence", () => {
  const read = (fields: ScanResult["fields"], level: "good" | "partial" = "good"): ScanResult =>
    ({ verification: "not_performed", quality: ["glare"], readability: { level, reasons: ["glare"] }, fields });
  const R = (value: string | null) => ({ value, state: "review" as const, reason: "generic_read" });
  const names = { lastName: "DELA CRUZ", firstName: "JUAN" };

  it("counts a TIN the form accepts, and a TIN card needs no birth date", () => {
    const evidence = frontEvidence(read({}), { ...names, tinNumber: "123-456-789" }, "primary");
    expect(evidence.validIdNumber).toBe(true);
    expect(frontEvidence(read({}), { secTinNumber: "123-456-789" }, "supplementary").validIdNumber).toBe(true);
    expect(readSignature({ ...names, tinNumber: "123-456-789" }, "primary", evidence)).toBe(JSON.stringify(["DELA CRUZ", "JUAN", null, "123-456-789"]));
    expect(readSignature({ tinNumber: "123-456-789" }, "primary", evidence)).toBeNull();
  });

  it("counts a Pag-IBIG number in the issuer's format, though the form has no such ID type", () => {
    const card = (number: string) => read({ id_type: R("Pag-IBIG ID"), surname: R("DELA CRUZ"), given_names: R("JUAN"), id_number: R(number) });
    const evidence = frontEvidence(card("1234-5678-9012"), names, "primary");
    expect(checkRead(card("1234-5678-9012"), evidence).clear).toBe(true);
    expect(readSignature(names, "primary", evidence)).toBe(JSON.stringify(["DELA CRUZ", "JUAN", null, "1234-5678-9012"]));
    // Two frames must still agree on the number.
    expect(readSignature(names, "primary", frontEvidence(card("1234-5678-9013"), names, "primary"))).not.toBe(readSignature(names, "primary", evidence));
    expect(checkRead(card("1234-5678"), frontEvidence(card("1234-5678"), names, "primary")).clear).toBe(false);
  });

  it("counts a PhilHealth number, and still needs the birth date the card prints", () => {
    const card = read({ id_type: R("PhilHealth ID"), id_number: R("12-345678901-2") });
    const evidence = frontEvidence(card, names, "primary");
    expect(checkRead(card, evidence).clear).toBe(true);
    expect(readSignature(names, "primary", evidence)).toBeNull();
    expect(readSignature({ ...names, dateOfBirth: "1990-01-02" }, "primary", evidence)).toBe(JSON.stringify(["DELA CRUZ", "JUAN", "1990-01-02", "12-345678901-2"]));
    expect(frontEvidence(read({ id_type: R("Senior Citizen ID"), id_number: R("12-345678901-2") }), names, "primary").validIdNumber).toBe(false);
  });

  it("counts a Postal ID name that is only offered as a front, but captures nothing by itself on it", () => {
    const card = read({ surname: { ...R("SANTOS"), reason: "name_misread" }, id_number: R("G31706482950P"), address: R("BRGY. DILA SANTA ROSA LAGUNA") });
    const fill = { dateOfBirth: "1990-01-02" };
    const evidence = frontEvidence(card, fill, "primary");
    expect(checkRead(card, evidence).clear).toBe(true);
    expect(readSignature(fill, "primary", evidence)).toBeNull();
  });

  it("needs a number that was read, not only a place for one", () => {
    const fill = { lastName: "DELA CRUZ", dateOfBirth: "1990-01-02" };
    expect(frontEvidence(read({ id_number: R(null), address: R("1 SAMPLE ST") }), fill, "primary").fullFront).toBe(false);
    expect(frontEvidence(read({ id_number: R("1234"), address: R("1 SAMPLE ST") }), fill, "primary").fullFront).toBe(true);
  });
});
