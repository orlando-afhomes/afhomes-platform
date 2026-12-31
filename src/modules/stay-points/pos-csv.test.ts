import { describe, expect, it } from "vitest";
import { parsePosCsv, pesosToCentavos, posDate } from "./pos-csv";

const header = "receipt_no,date,vip_number,outlet,gross_amount,excluded_amount,points_amount";

describe("POS CSV", () => {
  it("reads exact amounts, quoted cells and a byte order mark", () => {
    const [row] = parsePosCsv(`﻿${header}\r\nH-1,2026-01-05,26a,"Restaurant, Main","1,500.50",0.10,\r\n`, "2026-12-27");
    expect(row).toMatchObject({ receiptNo: "H-1", vipNumber: "26A", outlet: "Restaurant, Main", grossCentavos: 150_050, excludedCentavos: 10, pointsCentavos: 0, holder: "primary", error: null });
    expect(pesosToCentavos("1e3")).toBeNull();
    expect(pesosToCentavos("-5")).toBeNull();
  });

  it("reads month-first dates only when that format is chosen", () => {
    const file = `${header}\nH-1,01/02/2026,A,Spa,100,0,0\nH-2,13/02/2026,A,Spa,100,0,0\nH-3,2026-01-05,A,Spa,100,0,0`;
    expect(parsePosCsv(file, "2026-12-27", "MM/DD/YYYY").map((row) => [row.date, Boolean(row.error)])).toEqual([["2026-01-02", false], ["13/02/2026", true], ["2026-01-05", false]]);
    expect(parsePosCsv(file, "2026-12-27").map((row) => Boolean(row.error))).toEqual([true, true, false]);
    expect(posDate("2/30/2026", "MM/DD/YYYY")).toBeNull();
  });

  it("marks wrong rows and a repeated receipt, and refuses a file without the columns", () => {
    const rows = parsePosCsv(`${header}\nH-1,2026-01-05,A,Spa,100,0,0\nh-1,2026-01-05,A,Spa,100,0,0\nH-2,2027-01-01,A,Spa,100,0,0\nH-3,2026-01-05,A,Spa,100,0,100`, "2026-12-27");
    expect(rows.map((row) => Boolean(row.error))).toEqual([false, true, true, true]);
    expect(() => parsePosCsv("Card No,Date,Gross Amount\n1,2026-01-05,5", "2026-12-27")).toThrow(/receipt_no/);
  });
});
