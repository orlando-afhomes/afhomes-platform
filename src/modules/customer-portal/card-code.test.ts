import { describe, expect, it } from "vitest";
import { formatCardCode, looksLikeCardCode, looksLikePointsCode, looksLikePrintedCode, parseCardCode } from "./card-code";

const accessId = "0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9";
const check = "00112233445566778899aabbccddeeff";
const code = formatCardCode(accessId, check);

describe("card code", () => {
  it("is short, in capitals, and holds only the access id and the check", () => {
    expect(code).toBe("AFH1.0A1B2C3D4E5F60718293A4B5C6D7E8F9.00112233445566778899AABBCCDDEEFF");
    // The bill form accepts at most 100 characters.
    expect(code.length).toBeLessThanOrEqual(100);
    // The database gives ids without dashes.
    expect(formatCardCode(accessId.replaceAll("-", ""), check)).toBe(code);
  });

  it("reads its own code back, also in small letters or with spaces around it", () => {
    for (const text of [code, code.toLowerCase(), ` ${code}`, `${code}\r\n`, `\t${code.toLowerCase()} `]) {
      expect(parseCardCode(text)).toEqual({ accessId, check });
      expect(looksLikeCardCode(text)).toBe(true);
    }
  });

  it("refuses everything else", () => {
    const [, id, mark] = code.split(".");
    for (const text of ["", " ", "Ana Reyes", "24031000001B1C01S", "AFH1", "AFH1.", `AFH2.${id}.${mark}`, `AFH1.${id}`, `AFH1.${id}.`, `AFH1.${id}.${mark.slice(1)}`, `AFH1.${id}.${mark}0`,
      `AFH1.${id.slice(1)}.${mark}`, `AFH1.${id.slice(1)}G.${mark}`, `AFH1 .${id}.${mark}`, `AFH1.${accessId}.${mark}`, `https://afhomes.test/${code}`, `${code} ${code}`, `${code}\n${code}`]) {
      expect(parseCardCode(text), text).toBeNull();
    }
  });

  it("knows the code printed on the card, which is not an app code", () => {
    const printed = `AFVIP-${"0a1b".repeat(8)}`;
    for (const text of [printed, ` ${printed.toLowerCase()}`]) expect(looksLikePrintedCode(text)).toBe(true);
    for (const text of ["", "AFVIP", "Ana AFVIP-1", code]) expect(looksLikePrintedCode(text)).toBe(false);
    expect(parseCardCode(printed)).toBeNull();
  });

  it("knows a points code, which is not a card code", () => {
    for (const text of ["AFPTS-1a2b", " afpts-1a2b"]) expect(looksLikePointsCode(text)).toBe(true);
    for (const text of ["", "AFPTS", "Ana AFPTS-1", code]) expect(looksLikePointsCode(text)).toBe(false);
    expect(parseCardCode("AFPTS-1a2b")).toBeNull();
  });

  it("knows a damaged scan from a name, so the search box never looks it up as one", () => {
    for (const text of ["AFH1.", "afh1.123", "  AFH1.not-a-code"]) expect(looksLikeCardCode(text)).toBe(true);
    for (const text of ["", "AFH1", "AFH2.1", "Ana AFH1.", "24031000001B1C01S"]) expect(looksLikeCardCode(text)).toBe(false);
  });
});
