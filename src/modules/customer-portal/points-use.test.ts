import { describe, expect, it } from "vitest";
import { movementOf } from "@/modules/booking/rules";
import type { MovementRow } from "@/modules/booking/types";
import { addMovements, movementFrom } from "@/modules/stay-points/movement";
import { pointsUse, type PointsUse } from "./points-use";

const TODAY = "2027-01-01";
type Booking = { status: MovementRow["booking"]["status"]; rows: [type: MovementRow["type"], points: number, date: string][]; checkIn?: string };
const booked = (id: string, { status, rows, checkIn = "2026-12-10" }: Booking): MovementRow[] => rows.map(([type, points, date]) => ({
  bookingId: id, tranche: 1, bucket: "weekday", type, points, date, booking: { status, checkIn, checkOut: "2026-12-12", roomName: "Standard Room", reference: `RDM-${id}`, customerId: "c1" },
}));
const night = (points: number, bucket: "weekday" | "weekend" = "weekday") => ({ date: "2026-12-10", bucket, priceCentavos: 0, points, cashCentavos: 0, parts: [{ tranche: 1, points }] });
const desk = (id: string, status: string, data: object = {}) => ({ id, status, date: "2026-12-10", createdAt: "2026-12-04T17:00:00.000Z", data: { room: "Deluxe Room", guest: "Ana", checkIn: "2026-12-10", slip: `HS-${id}`, customerId: "c1", nights: [night(1_000), night(500, "weekend")], ...data } });
const slip = (id: string, status: string, data: object = {}) => ({ id, status, date: "2026-12-20", createdAt: "2026-12-20T03:00:00.000Z", data: { bucket: "weekend", parts: [{ tranche: 1, points: 200 }, { tranche: 2, points: 100 }], number: `VS-${id}`, counter: "Spa", customerId: "c1", ...data } });
const short = (lines: PointsUse[]) => lines.map((line) => [line.date, line.kind, line.weekday, line.weekend]);

describe("pointsUse", () => {
  it.each<[string, Booking, unknown[]]>([
    ["an open stay", { status: "confirmed", rows: [["reserve", 2_000, "2026-12-01"]] }, [["2026-12-01", "reserved", -2_000, 0]]],
    ["a guest in the hotel", { status: "checked_in", rows: [["reserve", 2_000, "2026-12-01"]] }, [["2026-12-10", "used", -2_000, 0]]],
    ["a night not stayed", { status: "completed", rows: [["reserve", 2_000, "2026-12-01"], ["return", 500, "2026-12-11"], ["consume", 1_500, "2026-12-11"]] }, [["2026-12-11", "returned", 500, 0], ["2026-12-10", "used", -2_000, 0]]],
    ["a free cancellation", { status: "cancelled", rows: [["reserve", 2_000, "2026-12-01"], ["return", 2_000, "2026-12-01"]] }, [["2026-12-01", "returned", 2_000, 0], ["2026-12-01", "reserved", -2_000, 0]]],
    ["a late cancellation", { status: "cancelled", rows: [["reserve", 2_000, "2026-12-01"], ["forfeit", 2_000, "2026-12-09"]] }, [["2026-12-09", "lost", -2_000, 0]]],
    ["a stay that was never paid", { status: "pending_payment", rows: [["reserve", 2_000, "2026-12-01"]] }, [["2026-12-11", "returned", 2_000, 0], ["2026-12-01", "reserved", -2_000, 0]]],
  ])("tells the points of %s", (_name, booking, expected) => {
    const lines = pointsUse(booked("A", booking), [], [], TODAY);
    expect(short(lines)).toEqual(expected);
    expect(lines[0]).toMatchObject({ reference: "RDM-A", place: "Standard Room", customerId: "c1" });
  });

  it("tells hotel desk stays and counter slips, and both lines of a voided slip", () => {
    const lines = pointsUse([], [desk("1", "held"), desk("2", "completed"), desk("3", "no_show"), desk("4", "late_cancel"), desk("5", "cancelled")], [slip("s1", "approved"), slip("s2", "voided"), slip("s3", "voided", { lost: true }), slip("s4", "approved", { bucket: undefined })], TODAY);
    expect(short(lines)).toEqual([
      ["2026-12-20", "returned", 0, 300], ["2026-12-20", "used", 0, -300], ["2026-12-20", "used", 0, -300], ["2026-12-20", "lost", 0, -300],
      ["2026-12-10", "used", -1_000, -500], ["2026-12-10", "lost", -1_000, -500],
      // 17:00 UTC is already the next day in Manila.
      ["2026-12-05", "reserved", -1_000, -500], ["2026-12-05", "lost", -1_000, -500],
    ]);
    expect(lines[0]).toMatchObject({ reference: "VS-s2", place: "Spa" });
    expect(new Set(lines.map((line) => line.id)).size).toBe(lines.length);
  });

  it("adds up to exactly what the balance counts as kept, used and lost", () => {
    const movements = [
      ...booked("A", { status: "confirmed", rows: [["reserve", 2_000, "2026-12-01"]] }),
      ...booked("B", { status: "completed", rows: [["reserve", 900, "2026-12-01"], ["return", 300, "2026-12-11"], ["consume", 400, "2026-12-11"], ["forfeit", 200, "2026-12-11"]] }),
      ...booked("C", { status: "cancelled", rows: [["reserve", 70, "2026-12-01"], ["return", 70, "2026-12-02"]] }),
      ...booked("D", { status: "requested", rows: [["reserve", 60, "2026-12-01"]] }),
      ...booked("E", { status: "no_show", rows: [["reserve", 50, "2026-12-01"], ["forfeit", 50, "2026-12-11"]] }),
    ];
    const stays = [...["held", "checked_in", "no_show", "late_cancel", "cancelled"].map((status) => desk(status, status)), desk("left", "completed", { lost: [night(40)] })];
    const slips = [slip("1", "approved"), slip("2", "collected"), slip("3", "voided"), slip("4", "voided", { lost: true })];
    const counted = addMovements(movementOf(movements, TODAY), movementFrom(stays, slips));
    const lines = pointsUse(movements, stays, slips, TODAY);
    for (const bucket of ["weekday", "weekend"] as const) {
      const taken = Object.values(counted).flatMap((uses) => Object.values(uses)).reduce((sum, use) => sum + use[bucket], 0);
      expect(taken).toBeGreaterThan(0);
      expect(lines.reduce((sum, line) => sum + line[bucket], 0)).toBe(-taken);
    }
  });
});
