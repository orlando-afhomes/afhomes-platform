import { describe, expect, it } from "vitest";
import type { StayRow, TableRow, WaitRow } from "@/modules/booking/types";
import { sampleOverview } from "@/panels/customer/sample.fixture";
import { buildMessages, MESSAGE_LIMIT, type MessageInput } from "./messages";

const today = "2027-06-01";
const nowMs = Date.parse("2027-06-01T04:00:00Z");
const stay = (change: Partial<StayRow>) => ({ id: "s", venueKey: "hotel", checkIn: "2027-06-15", checkOut: "2027-06-17", status: "confirmed", endedBy: null, decidedAt: "2027-05-30T02:00:00Z", ...change }) as StayRow;
const table = (change: Partial<TableRow>) => ({ id: "t", venueKey: "alm", date: "2027-06-10", time: "18:00", status: "confirmed", decidedById: "staff", decidedAt: "2027-05-30T03:00:00Z", ...change }) as TableRow;
const wait = (change: Partial<WaitRow>) => ({ id: "w", roomKey: "resort-king", date: "2027-06-20", status: "offered", offeredAt: "2027-06-01T01:00:00Z", offeredUntil: "2027-06-02T01:00:00Z", ...change }) as WaitRow;
const build = (change: Partial<MessageInput> = {}) => buildMessages({ overview: sampleOverview({ events: [] }), dates: {}, stays: [], tables: [], waits: [], seen: [], today, nowMs, ...change });
const ids = (change: Partial<MessageInput>) => build(change).map((message) => message.id);

describe("member messages", () => {
  it("tells of an approved bill, a refused receipt and points that arrived, newest first", () => {
    const overview = sampleOverview({
      events: [{ id: "received-2027-05-25-1", date: "2027-05-25", kind: "received", weekday: 7000, weekend: 3000, year: 1 }, { id: "carried", date: "2027-05-26", kind: "carried", weekday: 1, weekend: 1, year: null }],
      receipts: [
        { id: "r1", date: "2027-05-01", place: null, number: "OR 5", grossCentavos: 100, status: "declined", reason: "duplicate" },
        { id: "r2", date: "2027-05-01", place: null, number: "OR 6", grossCentavos: 100, status: "sent", reason: null },
      ],
    });
    // 6 PM UTC on May 28 is already May 29 in Manila.
    expect(build({ overview, dates: { p1: "2027-05-30", p2: "2027-05-20", p3: "2027-05-30", r1: "2027-05-28T18:00:00Z" }, seen: ["bill:p2"] })).toEqual([
      { id: "receipt:r1", on: "2027-05-29", unread: true, fact: { kind: "receipt", number: "OR 5", reason: "duplicate" } },
      { id: "points:received-2027-05-25-1", on: "2027-05-25", unread: true, fact: { kind: "points", points: 10000 } },
      { id: "bill:p2", on: "2027-05-20", unread: false, fact: { kind: "bill", grossCentavos: 2_000_000, place: null } },
    ]);
  });

  it("tells of AFhomes' answers to bookings, and nothing the member did", () => {
    expect(ids({ stays: [
      stay({ id: "ok" }), stay({ id: "pay", status: "pending_payment" }), stay({ id: "no", status: "declined" }), stay({ id: "afhomes", status: "cancelled", endedBy: "afhomes" }),
      stay({ id: "mine", status: "cancelled", endedBy: "member" }), stay({ id: "asked", status: "requested", decidedAt: null }), stay({ id: "past", checkIn: "2027-05-20", checkOut: "2027-05-21" }),
    ] })).toEqual(["stay:cancelled:afhomes", "stay:confirmed:ok", "stay:declined:no", "stay:pending_payment:pay"]);
    expect(ids({ tables: [table({ id: "ok" }), table({ id: "no", status: "declined" }), table({ id: "staff", status: "cancelled" }), table({ id: "mine", status: "cancelled", decidedById: null }), table({ id: "past", date: "2027-05-20" })] }))
      .toEqual(["table:cancelled:staff", "table:confirmed:ok", "table:declined:no"]);
    expect(build({ stays: [stay({})] })[0].fact).toEqual({ kind: "stay", status: "confirmed", place: "AFhomes Smart Wellness Hotel", from: "2027-06-15", to: "2027-06-17" });
  });

  it("makes a new message when a stay moves on", () => {
    const seen = ["stay:pending_payment:s"];
    expect(build({ stays: [stay({ status: "pending_payment" })], seen })[0].unread).toBe(false);
    expect(build({ stays: [stay({})], seen })[0].unread).toBe(true);
  });

  it("says sorry for a request nobody answered, from the day after it", () => {
    const asked = { status: "requested" as const, decidedAt: null, decidedById: null };
    expect(build({ stays: [stay({ ...asked, checkIn: "2027-05-31", checkOut: "2027-06-01" })] })).toEqual([
      { id: "lapsed:s", on: "2027-06-01", unread: true, fact: { kind: "lapsed", place: "AFhomes Smart Wellness Hotel", date: "2027-05-31" } },
    ]);
    expect(build({ tables: [table({ ...asked, date: "2027-05-20" })] })[0]).toMatchObject({ id: "lapsed:t", on: "2027-05-21" });
    expect(ids({ stays: [stay({ ...asked, checkIn: today })], tables: [table({ ...asked, date: today })] })).toEqual([]);
    // AFhomes did answer this one; it was not paid.
    expect(ids({ stays: [stay({ status: "pending_payment", checkIn: "2027-05-31", checkOut: "2027-06-01" })] })).toEqual([]);
  });

  it("tells of a room only while it is kept", () => {
    expect(build({ waits: [wait({})] })[0].fact).toEqual({ kind: "offer", place: "AFhomes Hotspring & Ecofarm Resort", night: "2027-06-20", until: "2027-06-02T01:00:00Z" });
    expect(ids({ waits: [wait({ offeredUntil: "2027-06-01T03:00:00Z" }), wait({ status: "waiting", offeredUntil: null, offeredAt: null })] })).toEqual([]);
  });

  it("warns in the last 90 days of the card, and stops after them", () => {
    const until = (validUntil: string) => ({ overview: sampleOverview({ events: [], member: { ...sampleOverview().member, validUntil } }) });
    expect(build(until("2027-08-30"))).toMatchObject([{ id: "card_ends:2027-08-30", on: "2027-06-01" }]);
    expect(ids(until("2027-08-31"))).toEqual([]);
    expect(ids(until("2027-05-31"))).toEqual([]);
  });

  it("leaves out news older than 90 days and keeps the list short", () => {
    const bill = sampleOverview().purchases[1];
    const many = Array.from({ length: MESSAGE_LIMIT + 5 }, (_, index) => ({ ...bill, id: `b${index}` }));
    const dates = Object.fromEntries(many.map(({ id }) => [id, "2027-05-20"]));
    expect(build({ overview: sampleOverview({ events: [], purchases: many }), dates })).toHaveLength(MESSAGE_LIMIT);
    expect(ids({ dates: { p2: "2027-03-02" } })).toEqual([]);
    expect(ids({ dates: { p2: "2027-03-03" } })).toEqual(["bill:p2"]);
  });
});
