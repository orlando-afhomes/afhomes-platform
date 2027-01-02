import { stayStatus } from "@/modules/booking/rules";
import type { MovementRow } from "@/modules/booking/types";
import type { PointsSlip, Stay } from "@/modules/stay-points/movement";
import { addDaysToDate, manilaDateOf } from "@/shared/lib/dates";

/** One line of points kept, used, given back or lost. The points are signed, so all lines of a card together are the change of its balance. */
export type PointsUseLine = {
  id: string; date: string; kind: "reserved" | "used" | "returned" | "lost";
  weekday: number; weekend: number;
  /** Booking or slip number. */
  reference: string;
  /** The room or the counter. */
  place: string;
};
/** With the cardholder of that time, when the record has one. */
export type PointsUse = PointsUseLine & { customerId: string | null };

type DeskRecord = { id: string; status: string; date: string; createdAt: string; data: unknown };
type Points = { weekday: number; weekend: number };
type Night = { bucket: keyof Points; parts: readonly { points: number }[] };

const totalOf = (nights: readonly Night[]): Points => {
  const total = { weekday: 0, weekend: 0 };
  for (const night of nights) for (const part of night.parts) total[night.bucket] += part.points;
  return total;
};
const DESK_KIND: Record<string, PointsUseLine["kind"] | undefined> = { held: "reserved", checked_in: "used", completed: "used", no_show: "lost", late_cancel: "lost" };

/** The same records as the balance (movementOf in booking/rules and movementFrom in stay-points/movement), told as dated lines, newest first. */
export function pointsUse(movements: readonly MovementRow[], stays: readonly DeskRecord[], slips: readonly DeskRecord[], today: string): PointsUse[] {
  const lines: PointsUse[] = [];
  const add = (line: Omit<PointsUse, "id" | "weekday" | "weekend">, source: string, sign: 1 | -1, { weekday, weekend }: Points) => {
    if (weekday || weekend) lines.push({ id: `${line.kind}-${source}`, ...line, weekday: weekday ? sign * weekday : 0, weekend: weekend ? sign * weekend : 0 });
  };

  const bookings = new Map<string, MovementRow[]>();
  for (const row of movements) bookings.set(row.bookingId, [...(bookings.get(row.bookingId) ?? []), row]);
  for (const [id, rows] of bookings) {
    const { booking } = rows[0];
    const sum = (type: MovementRow["type"]) => {
      const total = { weekday: 0, weekend: 0 };
      for (const row of rows) if (row.type === type) total[row.bucket] += row.points;
      return total;
    };
    const dateOf = (type: MovementRow["type"]) => rows.find((row) => row.type === type)?.date ?? booking.checkIn;
    const facts = { reference: booking.reference, place: booking.roomName, customerId: booking.customerId };
    const [kept, lost] = [sum("reserve"), sum("forfeit")];
    const stayed = booking.status === "checked_in" || booking.status === "completed";
    add({ kind: stayed ? "used" : "reserved", date: stayed ? booking.checkIn : dateOf("reserve"), ...facts }, id, -1, { weekday: kept.weekday - lost.weekday, weekend: kept.weekend - lost.weekend });
    add({ kind: "lost", date: dateOf("forfeit"), ...facts }, id, -1, lost);
    // A stay that lapsed gives its points back without a record of its own.
    if (stayStatus(booking, today) === "lapsed") add({ kind: "returned", date: addDaysToDate(booking.checkIn, 1)!, ...facts }, id, 1, kept);
    else add({ kind: "returned", date: dateOf("return"), ...facts }, id, 1, sum("return"));
  }

  for (const stay of stays) {
    const { nights, lost = [], slip, room, checkIn, customerId } = stay.data as Stay;
    const kind = DESK_KIND[stay.status];
    if (!kind) continue;
    const facts = { reference: slip, place: room, customerId: customerId ?? null };
    // Only the booking day is on record for a held or late cancelled stay.
    add({ kind, date: stay.status === "held" || stay.status === "late_cancel" ? manilaDateOf(stay.createdAt) : checkIn, ...facts }, stay.id, -1, totalOf(nights));
    add({ kind: "lost", date: checkIn, ...facts }, `${stay.id}-left`, -1, totalOf(lost));
  }

  for (const slip of slips) {
    const { bucket, parts = [], lost, customerId, number = "", counter = "" } = slip.data as PointsSlip & { number?: string; counter?: string };
    if (!bucket) continue;
    const facts = { date: slip.date, reference: number, place: counter, customerId: customerId ?? null };
    const points = totalOf([{ bucket, parts }]);
    const voided = slip.status === "voided";
    add({ kind: voided && lost ? "lost" : "used", ...facts }, slip.id, -1, points);
    if (voided && !lost) add({ kind: "returned", ...facts }, slip.id, 1, points);
  }
  // On one day the points came back after they went out.
  return lines.sort((a, b) => b.date.localeCompare(a.date) || Number(b.kind === "returned") - Number(a.kind === "returned"));
}
