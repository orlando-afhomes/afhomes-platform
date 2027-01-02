import { describe, expect, it } from "vitest";
import type { MemberBookings } from "@/modules/booking/types";
import { sampleBookings } from "@/panels/customer/booking.fixture";
import { planVisit, readPlan } from "./visit-plan";

const places = [{ key: "alm", open: true }, { key: "hotel", open: false }, { key: "resort", open: false }] as const;
const plan = (day: string, people = 2, change: Partial<MemberBookings> = {}) => planVisit(sampleBookings(change), day, people, places);
const state = (key: string, ...input: Parameters<typeof plan>) => plan(...input).places.find((place) => place.key === key)!;
const venues = (change: object) => ({ venues: sampleBookings().venues.map((venue) => ({ ...venue, ...change })) });

describe("planVisit", () => {
  it("names the kind of day and the points that work on it", () => {
    // June 4, 2027 is a Friday, which counts as a weekday night.
    expect(plan("2027-06-04")).toMatchObject({ dayKind: "weekday", holiday: null, points: 20000 });
    expect(plan("2027-06-05")).toMatchObject({ dayKind: "weekend", points: 5000 });
    expect(plan("2027-06-12")).toMatchObject({ dayKind: "holiday", holiday: "Independence Day", points: 5000 });
    expect(plan("2027-06-15", 2, { holidays: [{ date: "2027-06-15", name: "Special day" }] })).toMatchObject({ dayKind: "holiday", points: 5000 });
  });

  it("says what each place can do on that day", () => {
    expect(plan("2027-06-15").places).toEqual([{ key: "alm", state: "open", ask: "table" }, { key: "hotel", state: "open", ask: "room" }, { key: "resort", state: "soon", ask: null }]);
  });

  it("only offers a call for a place that is open but not in the app", () => {
    expect(state("alm", "2027-06-15", 2, venues({ open: false }))).toEqual({ key: "alm", state: "call", ask: null });
    expect(state("hotel", "2027-06-15", 2, venues({ open: false })).state).toBe("soon");
    expect(state("alm", "2027-06-15", 2, venues({ tableTimes: [] })).state).toBe("call");
    expect(state("hotel", "2027-06-15", 2, { rooms: [] }).state).toBe("call");
  });

  it("knows closed days, and the weekly closed day of a restaurant", () => {
    expect(state("alm", "2027-06-14")).toEqual({ key: "alm", state: "closed", ask: null });
    expect(state("hotel", "2027-06-14").state).toBe("open");
    expect(state("hotel", "2027-06-15", 2, venues({ closedDates: ["2027-06-15"] })).state).toBe("closed");
  });

  it("looks only at rooms that are big enough", () => {
    expect(state("hotel", "2027-06-20").state).toBe("full");
    expect(state("hotel", "2027-06-15", 4)).toEqual({ key: "hotel", state: "many", ask: null });
    const [room] = sampleBookings().rooms;
    const rooms = [room, { ...room, key: "hotel-suite", maxGuests: 6, fullNights: ["2027-06-15"] }];
    expect(state("hotel", "2027-06-20", 2, { rooms }).state).toBe("open");
    expect(state("hotel", "2027-06-15", 5, { rooms }).state).toBe("full");
  });

  it("does not offer a room on the last day, which can only be a day to leave", () => {
    expect(state("hotel", "2027-07-01").state).toBe("call");
    // The card ends first: its last day is still a night.
    expect(state("hotel", "2027-06-25", 2, { window: { from: "2027-06-02", to: "2027-06-26", lastDay: "2027-06-25" } }).state).toBe("open");
  });
});

describe("readPlan", () => {
  const window = sampleBookings().window!;
  const read = (value: unknown) => readPlan(JSON.stringify(value), window);

  it("gives back a good plan", () => {
    expect(read({ day: "2027-06-15", people: 4, ticks: ["id", "card"] })).toEqual({ day: "2027-06-15", people: 4, ticks: ["card", "id"] });
  });

  it("empties a day that can no longer be chosen but keeps the list of things to bring", () => {
    expect(read({ day: "2027-06-01", people: 4, ticks: ["card"] })).toEqual({ day: "", people: 4, ticks: ["card"] });
  });

  it("ignores damaged or strange values", () => {
    for (const text of [null, "", "{", "5", "null"]) expect(readPlan(text, window)).toBeNull();
    for (const people of [0, 21, 1.5, "4", null]) expect(read({ day: 5, people, ticks: "card" })).toEqual({ day: "", people: 1, ticks: [] });
    expect(read({ day: "2027-06-15<b>", people: 2, ticks: ["card", "other", 3] })).toEqual({ day: "", people: 2, ticks: ["card"] });
  });
});
