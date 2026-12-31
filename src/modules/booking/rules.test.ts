import { describe, expect, it } from "vitest";
import { mergeSetup } from "./catalog";
import { bookingWindow, movementOf, planStay, splitUsed, stayProblem, tableProblem } from "./rules";
import type { MovementRow, StayNight } from "./types";

const prices = [{ from: "2027-01-01", priceCentavos: 300_000 }, { from: "2027-07-01", priceCentavos: 350_050 }];
/** Friday and Saturday nights: one weekday and one weekend, on a card with 25% off. */
const plan = (usePoints: boolean, available: { weekday: number; weekend: number }, change: Partial<Parameters<typeof planStay>[0]> = {}) =>
  planStay({ checkIn: "2027-06-11", checkOut: "2027-06-13", usePoints, available, prices, holidays: new Set(), discountPercent: 25, ...change });

describe("the price of a stay", () => {
  it("takes one point for each peso of the published price, with Friday as a weekday and Saturday and Sunday as weekend", () => {
    expect(plan(true, { weekday: 7000, weekend: 3000 })).toMatchObject({ weekdayPoints: 3000, weekendPoints: 3000, moneyNights: 0, moneyCentavos: 0 });
    const reasons = plan(true, { weekday: 0, weekend: 0 }, { checkOut: "2027-06-15", holidays: new Set(["2027-06-11"]) }).nights.map((night) => `${night.reason} ${night.bucket}`);
    expect(reasons).toEqual(["holiday weekend", "weekend weekend", "weekend weekend", "weekday weekday"]);
  });

  it("lets points and money pay the same night, without the card discount", () => {
    expect(plan(true, { weekday: 1000, weekend: 0 })).toMatchObject({
      weekdayPoints: 1000, weekendPoints: 0, moneyNights: 2, moneyCentavos: 500_000,
      nights: [{ points: 1000, cashCentavos: 200_000 }, { points: 0, cashCentavos: 300_000 }],
    });
  });

  it("takes the card discount when no point is used", () => {
    expect(plan(false, { weekday: 7000, weekend: 3000 })).toMatchObject({ weekdayPoints: 0, weekendPoints: 0, moneyNights: 2, moneyCentavos: 450_000 });
    // Asking for points does not matter when the card has none for these nights.
    expect(plan(true, { weekday: 0, weekend: 0 })).toMatchObject({ moneyNights: 2, moneyCentavos: 450_000 });
  });

  it("uses the price that has started on the arrival day, and never rounds centavos into points", () => {
    expect(plan(true, { weekday: 9000, weekend: 9000 }, { checkIn: "2027-07-01", checkOut: "2027-07-02" })).toMatchObject({ weekdayPoints: 3500, moneyNights: 1, moneyCentavos: 50 });
  });

  it("leaves the price to staff, and uses no points, when no price is published", () => {
    expect(plan(true, { weekday: 9000, weekend: 9000 }, { prices: [] })).toMatchObject({ weekdayPoints: 0, weekendPoints: 0, moneyNights: 2, moneyCentavos: null });
  });
});

describe("the last day of a card", () => {
  it("lets a member sleep on the last valid day and leave the day after, but not eat that day", () => {
    const window = bookingWindow("2027-06-01", "2027-06-10")!;
    expect(window).toEqual({ from: "2027-06-02", to: "2027-06-11", lastDay: "2027-06-10" });
    const [venue, room] = [{ kind: "rooms", open: true, closedDates: [] }, { units: 1, maxGuests: 2 }] as unknown as Parameters<typeof stayProblem> extends [unknown, infer V, infer R, unknown] ? [V, R] : never;
    expect(stayProblem({ checkIn: "2027-06-10", checkOut: "2027-06-11", guests: 1 }, venue, room, window)).toBeNull();
    expect(stayProblem({ checkIn: "2027-06-10", checkOut: "2027-06-12", guests: 1 }, venue, room, window)).toBe("dates");
    const table = { kind: "tables", open: true, closedDates: [], closedWeekdays: [], tableTimes: ["18:00"], tableSeats: 9 } as unknown as Parameters<typeof tableProblem>[1];
    expect(tableProblem({ date: "2027-06-10", time: "18:00", people: 2 }, table, window)).toBeNull();
    expect(tableProblem({ date: "2027-06-11", time: "18:00", people: 2 }, table, window)).toBe("date");
  });
  it("closes when the card has no day left", () => {
    expect(bookingWindow("2027-06-10", "2027-06-10")).toBeNull();
    expect(bookingWindow("2027-06-09", "2027-06-10")).toEqual({ from: "2027-06-10", to: "2027-06-11", lastDay: "2027-06-10" });
  });
});

describe("points of a stay", () => {
  const reserve = (status: string, tranche = 1, points = 3000) => ({ bookingId: "s", tranche, bucket: "weekday", type: "reserve", points, date: "2027-06-01", booking: { status, checkIn: "2027-06-11" } }) as MovementRow;
  it("counts them as used from check-in", () => {
    expect(movementOf([reserve("confirmed")], "2027-06-11")).toMatchObject({ reserved: { 1: { weekday: 3000 } }, redeemed: {} });
    expect(movementOf([reserve("checked_in")], "2027-06-11")).toMatchObject({ reserved: {}, redeemed: { 1: { weekday: 3000 } } });
  });

  it("gives back the points of nights that were not used, from the newest gift", () => {
    const nights = [{ bucket: "weekday", points: 3000 }, { bucket: "weekday", points: 3000 }] as StayNight[];
    const rows = [reserve("checked_in", 1, 4000), reserve("checked_in", 2, 2000)];
    expect(splitUsed(nights, 1, rows)).toEqual([
      expect.objectContaining({ tranche: 2, type: "return", points: 2000 }),
      expect.objectContaining({ tranche: 1, type: "return", points: 1000 }),
      expect.objectContaining({ tranche: 1, type: "consume", points: 3000 }),
    ]);
    expect(splitUsed(nights, 2, rows).map((row) => `${row.type} ${row.points}`)).toEqual(["consume 2000", "consume 4000"]);
  });
});

describe("one setup for both booking desks", () => {
  it("reads the prices and holidays of VIP Settings, whatever the capitals in the room name", () => {
    const setup = mergeSetup([], [], [{ date: "2027-02-02", name: "", removed: true }], { rooms: [{ name: "standard room ", priceCentavos: 1, from: "2027-01-01" }], holidays: ["2027-02-01", "2027-02-02", "2027-12-25"] });
    expect(setup.rooms.find((room) => room.key === "hotel-standard")!.prices).toEqual([{ priceCentavos: 1, from: "2027-01-01" }]);
    expect(setup.rooms.find((room) => room.key === "hotel-deluxe")!.prices).toEqual([]);
    const names = Object.fromEntries(setup.holidays.map((item) => [item.date, item.name]));
    expect(names).toMatchObject({ "2027-02-01": "Holiday", "2027-12-25": "Christmas Day" });
    expect(names).not.toHaveProperty("2027-02-02");
  });
});
