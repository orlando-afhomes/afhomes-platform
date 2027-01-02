// @vitest-environment node
import { describe, expect, it } from "vitest";
import { checkPosLines } from "@/modules/vip-work/rules";
import { collectedLate, hotelFindings, hotelSlips, unpaidStays, type DeskStay } from "./hotel-payment";

const night = { date: "2026-12-29", bucket: "weekday" as const, points: 0, cashCentavos: 90_000, priceCentavos: 100_000, parts: [] };
const stay = (status: string, change: Partial<DeskStay> = {}) => ({ status, data: { room: "R", guest: "G", slip: "HS-1", checkIn: "2026-12-29", customerId: "c", nights: [night], ...change } as DeskStay });
const paidOn = (on: string) => ({ payment: { centavos: 90_000, method: "cash" as const, by: "x", on } });
const withPoints = [{ ...night, points: 1_000, cashCentavos: 0 }];
const other = { number: "VS-9", amountCentavos: 1_000, voided: false, points: false, date: "", optional: true };
/** What the check says about the hotel slip, when the file of that day does not name it. */
const missing = (item: ReturnType<typeof stay>, date: string) => checkPosLines([{ line: 2, date, time: "", counter: "C", billNo: "B", cashier: "A", officer: "V", type: "VIP Discount", amountCentavos: 1_000, reference: "VS-9", cardNo: "X" }], [...hotelSlips([item]), { ...other, date }], [], []).join(" ");

describe("hotel stays in the daily checks", () => {
  it("expects a paid stay in the file of the day it was paid, before or after check-in", () => {
    for (const on of ["2026-12-28", "2026-12-30"]) {
      expect(missing(stay("completed", paidOn(on)), on)).toContain("HS-1");
      expect(missing(stay("completed", paidOn(on)), "2026-12-29")).not.toContain("HS-1");
    }
  });

  it("expects a stay paid only with points on the day of check-in, and never one that is not paid or not used", () => {
    expect(missing(stay("checked_in", { nights: withPoints, arrivedOn: "2026-12-30" }), "2026-12-30")).toContain("HS-1");
    expect(missing(stay("held", { nights: withPoints }), "2026-12-29")).not.toContain("HS-1");
    expect(missing(stay("checked_in"), "2026-12-29")).not.toContain("HS-1");
  });

  it("finds a line for a cancelled stay that nobody paid", () => {
    expect(hotelSlips([stay("cancelled")])[0]).toMatchObject({ voided: true });
    expect(hotelSlips([stay("no_show", paidOn("2026-12-28"))])[0]).toMatchObject({ voided: false });
  });

  it("shows money collected after its day was signed, once, in the next check", () => {
    const late = [stay("held", { payment: { ...paidOn("2026-12-28").payment, at: "2026-12-28T12:00:00.000Z" } })];
    const signed = (on: string, asOf: string) => ({ key: `daily:${on}`, createdAt: asOf, data: { asOf } });
    expect(collectedLate(late, [])).toEqual([]);
    expect(collectedLate(late, [signed("2026-12-28", "2026-12-28T13:00:00.000Z")])).toEqual([]);
    const before = signed("2026-12-28", "2026-12-28T10:00:00.000Z");
    expect(collectedLate(late, [before])).toEqual([expect.stringContaining("Hotel slip HS-1: ₱900.00 Cash was collected after")]);
    expect(collectedLate(late, [before, signed("2026-12-29", "2026-12-29T10:00:00.000Z")])).toEqual([]);
  });

  it("finds money that is missing from the drawer, and guests who did not pay", () => {
    const typed = { cash: 0, card: 0, ewallet: 0 };
    expect(hotelFindings([stay("held", paidOn("2026-12-28"))], "2026-12-28", typed)).toEqual(["Cash is lower than the hotel payments recorded (₱900.00)."]);
    expect(hotelFindings([stay("held", paidOn("2026-12-28"))], "2026-12-28", { ...typed, cash: 500_000 })).toEqual([]);
    expect(unpaidStays([stay("checked_in"), stay("held"), stay("completed", paidOn("2026-12-30"))], ["2026-12-29"])).toEqual(["Hotel slip HS-1: ₱900.00 not collected."]);
  });
});
