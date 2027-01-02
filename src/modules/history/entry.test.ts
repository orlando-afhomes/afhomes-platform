import { describe, expect, it } from "vitest";
import { buildPaymentSchemes, buildProducts, peso } from "@/data/seed/catalog";
import type { OrgMember } from "@/modules/organization/types";
import { checkRow, dueGifts, findMatches, firstProblem, isReady, officialDifferences, oldSaleStages, oldSchedule, oldTotals, openKeyOf, parseOldAaNumber, saveOrder, settledOn, type OldFacts } from "./entry";
import { METHOD_UNKNOWN, type OldPerson, type OldReceipt, type OldRow, type OldSale, type OldSeller } from "./types";

const member = (id: string, designation: OrgMember["designation"], parentId: string | null = null): OrgMember => ({ id, displayName: `Member ${id}`, designation, branchId: "b", parentId, status: "active" });
const facts = (more: Partial<OldFacts> = {}): OldFacts => ({
  today: "2027-01-02", closedMonths: new Set(), members: [member("svd", "SVD"), member("ssm", "SSM", "svd"), member("sm", "SM", "ssm")], accreditations: [], sellers: [], customers: [], contracts: [], receipts: [],
  numbers: new Map(), slots: new Map(), products: buildProducts(), schemes: buildPaymentSchemes(), ...more,
});
const person = (more: Partial<OldPerson> = {}): OldPerson => ({ firstName: "Ana", middleName: "", lastName: "Reyes", suffix: "", mobile: "", email: "", birthDate: "", ...more });
const receipt = (number: string, amount: number, date = "2025-06-10"): OldReceipt => ({ number, noNumber: false, date, amountCentavos: peso(amount), method: "Cash", purpose: "installment" });
const sale = (more: Partial<OldSale> = {}): OldSale => ({
  different: [], confirmed: [], customerId: "", person: person(), customerNumber: "", vipNumber: "25061000012B1T04S", contractDate: "2025-06-10", productCode: "B1", schemeId: "scheme-installment-4m", classification: "S",
  priceCentavos: peso(72_000), reservationCentavos: peso(10_000), downCentavos: 0, months: 4, dueDates: {}, validityYears: 7, raNumber: "", sellerId: "sm", referrerId: "", receipts: [receipt("OR-1", 10_000)], receiptNote: "",
  card: "none", activationDate: "", claimDate: "", endDate: "", padDate: "", padStay: false, gifts: [], ...more,
});
const seller = (more: Partial<OldSeller> = {}): OldSeller => ({
  different: [], confirmed: [], memberId: "", person: person(), designation: "SM", parentId: "ssm", teamName: "", aaNumber: "AAI25060012", startDate: "2025-06-10", validUntil: "2026-06-10", previous: [], endedOn: "", endReason: "", ...more,
});
const check = (input: OldRow["input"], known = facts(), others: OldRow[] = []) => {
  const row = { id: "r1", input };
  return checkRow(row, [row, ...others], known);
};
const paid = (more: Partial<OldSale> = {}) => sale({ receipts: [receipt("OR-1", 10_000), receipt("OR-2", 62_000, "2025-07-01")], card: "active", activationDate: "2025-07-02", claimDate: "2025-07-05", endDate: "2032-07-05", ...more });

describe("old numbers", () => {
  it("reads the AA forms of the papers and refuses anything else", () => {
    expect(parseOldAaNumber(" ai25060012 ")).toMatchObject({ number: "AI25060012", month: "2506", sequence: 12 });
    expect(parseOldAaNumber("AI25130012")).toBeNull();
    expect(parseOldAaNumber("AI25060000")).toBeNull();
    expect(openKeyOf(seller({ aaNumber: "?" }))).toBeNull();
    expect(openKeyOf(sale())).toBe("sale:25061000012B1T04S");
  });
  it("keeps one record per number", () => {
    expect(check(sale(), facts({ numbers: new Map([["25061000012B1T04S", "held"]]) })).errors).toContain("25061000012B1T04S is already in the system.");
    expect(isReady(check(sale(), facts({ numbers: new Map([["25061000012B1T04S", "free"]]) })))).toBe(true);
    expect(check(sale(), facts(), [{ id: "r2", input: sale({ person: person({ firstName: "Ben" }) }) }]).errors).toContain("25061000012B1T04S is typed more than once in this batch.");
  });
  it("asks about a shared sequence and a number of this month", () => {
    const shared = facts({ slots: new Map([["VIP:2506:12", "25060500012S1C01S"]]) });
    expect(isReady(check(sale(), shared))).toBe(false);
    expect(isReady(check(sale({ confirmed: ["sequence"] }), shared))).toBe(true);
    expect(check(sale({ vipNumber: "27010100009B1T04S" })).asks.map((item) => item.key)).toEqual(["month"]);
    expect(check(sale({ vipNumber: "27010199999B1T04S" })).errors.join()).toContain("uses the last sequence");
  });
  it("compares the card with the number on it", () => {
    expect(check(sale({ productCode: "S1" })).errors).toContain("The VIP Number says card level B1.");
    expect(check(sale({ classification: "N" })).errors).toContain("The VIP Number says Standard.");
    expect(check(sale({ schemeId: "scheme-spot-cash" })).errors).toContain("The VIP Number says T04. Choose the payment plan with that code.");
  });
});

describe("old schedules", () => {
  it("always adds up to the signed price and makes up no due date", () => {
    for (const [price, reservation, down, months] of [[peso(72_000), peso(10_000), 0, 4], [10_000_001, 333, 777, 7], [peso(54_000), peso(10_000), 0, 0], [999, 0, 0, 3]]) {
      const { schedule, error } = oldSchedule(sale({ priceCentavos: price, reservationCentavos: reservation, downCentavos: down, months }), facts());
      expect(error).toBeUndefined();
      expect(schedule.reduce((sum, line) => sum + line.amountCentavos, 0)).toBe(price);
      expect(schedule.every((line) => line.dueDate === null)).toBe(true);
    }
    expect(oldSchedule(sale({ dueDates: { 2: "2025-07-10" } }), facts()).schedule[1].dueDate).toBe("2025-07-10");
    expect(oldSchedule(sale({ reservationCentavos: peso(80_000) }), facts()).error).toBeTruthy();
  });
});

describe("old VIP sales", () => {
  it("is ready when the paper is complete", () => expect(firstProblem(check(sale()))).toBeNull());
  it("refuses wrong receipts", () => {
    expect(check(sale(), facts({ closedMonths: new Set(["2025-06"]) })).errors.join()).toContain("Jun 2025 is already closed");
    expect(check(sale({ receipts: [receipt("OR-1", 1, "2024-12-31")] })).errors.join()).toContain("from January 1, 2025 to today");
    expect(check(sale({ receipts: [receipt("or-1", 5), receipt("OR-1 ", 5)] })).errors).toContain("Receipt 2: the number OR-1 is already used.");
    expect(check(sale({ receipts: [receipt("OR-1", 72_001)] })).errors.length).toBeGreaterThan(0);
    const without = { ...receipt("", 10_000), noNumber: true, method: METHOD_UNKNOWN };
    expect(check(sale({ receipts: [without] })).errors).toEqual(["Write why some receipts have no number."]);
    expect(isReady(check(sale({ receipts: [without], receiptNote: "Lost booklet" })))).toBe(true);
  });
  it("gives a card only to a fully paid sale, and never more points than one year has", () => {
    expect(check(sale({ card: "pending" })).errors).toContain("Only a fully paid sale can have a card.");
    expect(settledOn(paid())).toBe("2025-07-01");
    expect(isReady(check(paid()))).toBe(true);
    expect(check(paid({ activationDate: "2025-06-30" })).errors.join()).toContain("activation date");
    expect(dueGifts(paid(), buildProducts(), "2027-01-02")).toEqual([]);
    expect(dueGifts(paid({ padDate: "2025-08-01" }), buildProducts(), "2027-01-02")).toEqual(["2025-08-01", "2026-08-01"]);
    expect(isReady(check(paid({ padDate: "2025-08-01", gifts: [{ weekday: 0, weekend: 3_000 }] })))).toBe(true);
    expect(check(paid({ padDate: "2025-08-01", gifts: [{ weekday: 7_001, weekend: 0 }] })).errors.join()).toContain("points left");
    expect(check(paid({ padDate: "2025-08-01", gifts: [null, null, { weekday: 0, weekend: 0 }] })).errors.join()).toContain("before it was due");
  });
  it("asks when the same customer may have the same sale twice", () => {
    const known = facts({ customers: [{ id: "c1", displayName: "Ana Reyes", number: "2025-0001", mobile: "", email: "", birthDate: "", lastName: "Reyes", status: "approved" }], contracts: [{ customerId: "c1", productCode: "B1", priceCentavos: peso(72_000) }] });
    expect(check(sale({ customerId: "c1" }), known).asks.map((item) => item.key)).toEqual(["sale"]);
    expect(check(sale({ customerId: "c1", confirmed: ["sale"] }), known).asks[0].confirmed).toBe(true);
  });
  it("lists only stages that changed after the sale was entered", () => {
    const base = { saleStatus: "confirmed", endedOn: null, reached40: "2027-02-01", reached100: null };
    expect(oldSaleStages({ ...base, atEntryBp: 3_000, nowBp: 4_500 }).map((item) => item.stage)).toEqual(["40"]);
    expect(oldSaleStages({ ...base, atEntryBp: 4_000, nowBp: 9_999 })).toEqual([]);
    expect(oldSaleStages({ ...base, atEntryBp: 4_500, nowBp: 3_000 }).map((item) => item.stage)).toEqual(["below40"]);
    expect(oldSaleStages({ ...base, saleStatus: "cancelled", atEntryBp: 10_000, nowBp: 0 }).map((item) => item.stage)).toEqual(["ended"]);
  });
});

describe("old sellers", () => {
  it("accepts a seller under a saved upline or one of the same batch", () => {
    expect(firstProblem(check(seller()))).toBeNull();
    const boss: OldRow = { id: "r2", input: seller({ person: person({ firstName: "Ben" }), designation: "SVD", parentId: "", aaNumber: "AAI25060013" }) };
    expect(firstProblem(check(seller({ designation: "SSM", parentId: "row:r2" }), facts(), [boss]))).toBeNull();
    expect(saveOrder([{ id: "r1", input: seller({ designation: "OST" }) }, boss]).map((row) => row.id)).toEqual(["r2", "r1"]);
  });
  it("refuses a wrong prefix, position or date", () => {
    expect(check(seller({ aaNumber: "AAO25060012" })).errors).toContain("AAO25060012 does not fit the position SM.");
    expect(check(seller({ parentId: "" })).errors.length).toBeGreaterThan(0);
    expect(check(seller({ startDate: "2024-12-31" })).errors.join()).toContain("from January 1, 2025 to today");
    expect(check(seller({ endedOn: "2025-12-01" })).errors).toContain("Write why the accreditation ended.");
  });
});

describe("look-alikes", () => {
  const known = [{ id: "c1", displayName: "REYES, Ana", number: "", mobile: "+63 917 123 4567", email: "ANA@example.test", birthDate: "1990-01-02", lastName: "Reyes" }];
  it("finds the same person by any one detail and never chooses for staff", () => {
    expect(findMatches(person(), known)[0].fields).toEqual(["name"]);
    expect(findMatches(person({ firstName: "Anna", mobile: "09171234567" }), known)[0].fields).toEqual(["mobile number"]);
    expect(findMatches(person({ firstName: "Anna", email: "ana@example.test" }), known)[0].fields).toEqual(["email"]);
    expect(findMatches(person({ firstName: "Anna", birthDate: "1990-01-02" }), known)[0].fields).toEqual(["birth date and last name"]);
    expect(findMatches(person({ firstName: "Carla" }), known)).toEqual([]);
    const open = check(sale(), facts({ customers: [{ ...known[0], status: "approved" }] }));
    expect(firstProblem(open)).toBe("Answer the possible match.");
    expect(isReady(check(sale({ different: ["c1"] }), facts({ customers: [{ ...known[0], status: "approved" }] })))).toBe(true);
  });
  it("needs one answer for two records of one batch", () => {
    const other: OldRow = { id: "r2", input: sale({ vipNumber: "25061000013B1T04S", receipts: [receipt("OR-9", 5)], different: ["row:r1"] }) };
    expect(check(sale(), facts(), [other]).matches).toMatchObject([{ id: "row:r2", answered: true }]);
  });
});

it("compares the typed totals with the official record", () => {
  const totals = oldTotals([{ input: sale() }, { input: paid() }]);
  expect(totals).toMatchObject({ rows: 2, receipts: 3, priceCentavos: peso(144_000), paidCentavos: peso(82_000), months: [{ month: "2025-06", centavos: peso(20_000) }, { month: "2025-07", centavos: peso(62_000) }] });
  expect(officialDifferences(totals, { rows: 2, receipts: 3, priceCentavos: peso(144_000), paidCentavos: peso(82_000), source: "x" })).toEqual([]);
  expect(officialDifferences(totals, { rows: 2, receipts: 4, priceCentavos: peso(144_000), paidCentavos: peso(82_001), source: "x" })).toHaveLength(2);
});
