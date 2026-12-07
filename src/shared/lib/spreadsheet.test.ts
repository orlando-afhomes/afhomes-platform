import { describe, expect, it } from "vitest";
import { neutralizeFormula } from "./spreadsheet";

describe("neutralizeFormula", () => {
  it.each(["=HYPERLINK(\"http://x\")", "@SUM(A1)", "+cmd|' /C calc'!A0", "-2+3+cmd|' /C calc'!A0", "\tcmd", "\rcmd"])(
    "keeps %j as plain text",
    (value) => {
      expect(neutralizeFormula(value)).toBe(`'${value}`);
    },
  );

  it.each(["Ana Santos", "", "—", "+63 917 123 4567", "-₱1,500.00", "(02) 8550 1000", "09171234567", "-", "mail@x.com"])(
    "leaves %j unchanged",
    (value) => {
      expect(neutralizeFormula(value)).toBe(value);
    },
  );
});
