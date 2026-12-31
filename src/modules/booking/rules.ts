import type { Contract } from "@/modules/contracts/types";
import { nightsOfStay, weekdayOf } from "@/modules/redemption/rules";
import type { PointsBucket } from "@/modules/redemption/types";
import { isPointsCredit, trancheAvailable } from "@/modules/stay-points/engine";
import type { PointsLedger, PointsMovement } from "@/modules/stay-points/types";
import { addDaysToDate, addMonthsToDate, parseManilaDateOnly } from "@/shared/lib/dates";
import { nightBucket, priceStay, publishedPrice } from "@/modules/vip-work/rules";
import type { BookingRoom, BookingVenue, BookingWindow, MovementRow, RoomPrice, StayMovement, StayNight, StayPlan, StayRow, StayStatus, TableRow, WaitRow } from "./types";

/** Working limits from the approved prototype. The owner may change them (docs/implementation/member-portal). */
export const MAX_NIGHTS = 7;
export const MAX_PARTY = 20;
export const NOTE_LENGTH = 200;
/** Stays, and tables, one card may have waiting or confirmed at a time. */
export const MAX_OPEN_STAYS = 3;
export const MAX_OPEN_TABLES = 3;
export const MAX_WAITS = 5;
/** How long a freed room is kept for the first member on the waiting list. */
export const OFFER_HOURS = 24;

/** Statuses that keep the room and may still take place. */
export const OPEN_STAYS: readonly StayStatus[] = ["requested", "pending_payment", "confirmed", "checked_in"];
export const OPEN_TABLES: readonly TableRow["status"][] = ["requested", "confirmed"];

/** Bookings run from tomorrow to one month ahead, and end with the card. Its last day is still a night, so a stay may leave the day after. */
export function bookingWindow(today: string, validityEndDate: string | null): BookingWindow | null {
  const from = addDaysToDate(today, 1)!;
  const month = addMonthsToDate(today, 1)!;
  const ends = Boolean(validityEndDate) && validityEndDate! < month;
  const lastDay = ends ? validityEndDate! : month;
  return from <= lastDay ? { from, to: ends ? addDaysToDate(lastDay, 1)! : month, lastDay } : null;
}

export type StayProblem = "dates" | "nights" | "guests" | "closed" | "room" | "note";

/** The first problem with a stay, before the room and the points are looked at. */
export function stayProblem(input: { checkIn: string; checkOut: string; guests: number; note?: string }, venue: BookingVenue, room: BookingRoom, window: BookingWindow | null): StayProblem | null {
  if (!venue.open || venue.kind !== "rooms") return "closed";
  if (room.units < 1) return "room";
  if (!window || !parseManilaDateOnly(input.checkIn) || !parseManilaDateOnly(input.checkOut) || input.checkOut <= input.checkIn || input.checkIn < window.from || input.checkOut > window.to) return "dates";
  const nights = nightsOfStay(input.checkIn, input.checkOut);
  if (nights.length > MAX_NIGHTS) return "nights";
  if (nights.some((night) => venue.closedDates.includes(night))) return "closed";
  if (!Number.isInteger(input.guests) || input.guests < 1 || input.guests > room.maxGuests) return "guests";
  return (input.note?.length ?? 0) > NOTE_LENGTH ? "note" : null;
}

export type TableProblem = "closed" | "date" | "time" | "people" | "note";

export function tableProblem(input: { date: string; time: string; people: number; note?: string }, venue: BookingVenue, window: BookingWindow | null): TableProblem | null {
  if (!venue.open || venue.kind !== "tables") return "closed";
  if (!window || !parseManilaDateOnly(input.date) || input.date < window.from || input.date > window.lastDay) return "date";
  if (venue.closedDates.includes(input.date) || venue.closedWeekdays.includes(weekdayOf(input.date))) return "closed";
  if (!venue.tableTimes.includes(input.time)) return "time";
  if (!Number.isInteger(input.people) || input.people < 1 || input.people > MAX_PARTY || input.people > venue.tableSeats) return "people";
  return (input.note?.length ?? 0) > NOTE_LENGTH ? "note" : null;
}

/** Whether a place is closed now, or on any of these days. A request made before the place closed cannot be accepted. */
export function placeClosed(venue: BookingVenue | undefined, dates: readonly string[]): boolean {
  return !venue?.open || dates.some((date) => venue.closedDates.includes(date) || (venue.kind === "tables" && venue.closedWeekdays.includes(weekdayOf(date))));
}

/**
 * Prices each night by its own date with the rule of the hotel desk: one point pays one peso of the published price, points go to the
 * nights in order, and money pays the rest without the card discount (doc 10, 2026-12-27, items 1 to 3). When the card has no points
 * for any of these nights, the member keeps the discount.
 */
export function planStay(input: {
  checkIn: string; checkOut: string; usePoints: boolean; available: Record<PointsBucket, number>; prices: readonly RoomPrice[];
  holidays: ReadonlySet<string>; discountPercent: number;
}): StayPlan {
  const dates = nightsOfStay(input.checkIn, input.checkOut);
  const holidays = [...input.holidays];
  const reasonOf = (date: string) => (input.holidays.has(date) ? "holiday" : nightBucket(date, []));
  const priceCentavos = publishedPrice(input.prices, input.checkIn);
  if (!priceCentavos) {
    const nights = dates.map((date): StayNight => ({ date, reason: reasonOf(date), bucket: nightBucket(date, holidays), points: 0, cashCentavos: null }));
    return { nights, weekdayPoints: 0, weekendPoints: 0, moneyNights: nights.length, moneyCentavos: null };
  }
  const price = (usePoints: boolean) => priceStay({ checkIn: input.checkIn, nights: dates.length, priceCentavos, holidays, available: input.available, usePoints, discountPercent: input.discountPercent });
  const wanted = price(input.usePoints);
  const { nights, points, cashCentavos } = wanted.points.weekday + wanted.points.weekend ? wanted : price(false);
  return {
    nights: nights.map((night) => ({ date: night.date, reason: reasonOf(night.date), bucket: night.bucket, points: night.points, cashCentavos: night.cashCentavos })),
    weekdayPoints: points.weekday, weekendPoints: points.weekend, moneyNights: nights.filter((night) => night.cashCentavos > 0).length, moneyCentavos: cashCentavos,
  };
}

/** A request, or a stay nobody paid for, ends by itself once its arrival day is over. Nobody has to record it. */
export function stayStatus(stay: Pick<StayRow, "status" | "checkIn">, today: string): StayStatus {
  return (stay.status === "requested" || stay.status === "pending_payment") && stay.checkIn < today ? "lapsed" : stay.status;
}
export function tableStatus(table: Pick<TableRow, "status" | "date">, today: string): TableRow["status"] {
  return table.status === "requested" && table.date < today ? "lapsed" : table.status;
}
/** An offer that ran out is over; the room is free for the next member. */
export function waitStatus(wait: Pick<WaitRow, "status" | "date" | "offeredUntil">, today: string, nowMs: number): WaitRow["status"] {
  if (wait.status !== "waiting" && wait.status !== "offered") return wait.status;
  if (wait.date <= today) return "ended";
  return wait.status === "offered" && wait.offeredUntil && Date.parse(wait.offeredUntil) <= nowMs ? "ended" : wait.status;
}

/**
 * What a member loses by cancelling now. Points are lost only when they were reserved for a confirmed stay and the free time is
 * over (doc 10 section 10). Null: the stay started, ended, or its arrival day has come, so only staff can act on it.
 */
export function cancelOutcome(stay: Pick<StayRow, "status" | "checkIn" | "cutoffAt" | "provisional" | "weekdayPoints" | "weekendPoints">, today: string, nowMs: number): "free" | "late" | null {
  const status = stayStatus(stay, today);
  if (status !== "requested" && status !== "pending_payment" && status !== "confirmed") return null;
  if (stay.checkIn < today) return null;
  const atRisk = status === "confirmed" && !stay.provisional && stay.weekdayPoints + stay.weekendPoints > 0;
  return atRisk && nowMs > Date.parse(stay.cutoffAt) ? "late" : "free";
}

/**
 * What happens to the reserved points when the guest leaves: the nights stayed are used, and the points of the other nights go
 * back, newest gift first (doc 10, 2026-12-27, item 4).
 */
export function splitUsed(nights: readonly StayNight[], stayed: number, movements: readonly MovementRow[]): MovementRow[] {
  const back = { weekday: 0, weekend: 0 };
  for (const night of nights.slice(stayed)) back[night.bucket] += night.points;
  return movements.filter((row) => row.type === "reserve").sort((a, b) => b.tranche - a.tranche).flatMap((row) => {
    const returned = Math.min(back[row.bucket], row.points);
    back[row.bucket] -= returned;
    return [{ ...row, type: "return" as const, points: returned }, { ...row, type: "consume" as const, points: row.points - returned }].filter((part) => part.points > 0);
  });
}

/** The current state of every tranche from the booking movements. Points of a stay that ended unpaid are free again at once; check-in uses them. */
export function movementOf(rows: readonly MovementRow[], today: string): PointsMovement {
  const movement: PointsMovement = { reserved: {}, redeemed: {}, forfeited: {} };
  const add = (kind: keyof PointsMovement, row: StayMovement, points: number) => {
    const use = (movement[kind][row.tranche] ??= { weekday: 0, weekend: 0 });
    use[row.bucket] += points;
  };
  for (const row of rows) {
    if (row.type === "reserve") {
      if (stayStatus(row.booking, today) !== "lapsed") add(row.booking.status === "checked_in" ? "redeemed" : "reserved", row, row.points);
      continue;
    }
    add("reserved", row, -row.points);
    if (row.type === "consume") add("redeemed", row, row.points);
    if (row.type === "forfeit") add("forfeited", row, row.points);
  }
  return movement;
}

/** Takes the points from the oldest gift first. Null when a bucket does not have enough. */
export function allocatePoints(ledger: PointsLedger, movement: PointsMovement, need: Record<PointsBucket, number>): Array<Pick<StayMovement, "tranche" | "bucket" | "points">> | null {
  const taken = new Map<string, Pick<StayMovement, "tranche" | "bucket" | "points">>();
  const left = { ...need };
  const credits = ledger.entries.filter(isPointsCredit).sort((a, b) => a.date.localeCompare(b.date) || a.tranche - b.tranche);
  for (const credit of credits) {
    const points = Math.min(left[credit.bucket], trancheAvailable(credit, ledger.entries, movement));
    if (points <= 0) continue;
    left[credit.bucket] -= points;
    const key = `${credit.tranche}:${credit.bucket}`;
    taken.set(key, { tranche: credit.tranche, bucket: credit.bucket, points: points + (taken.get(key)?.points ?? 0) });
  }
  return left.weekday > 0 || left.weekend > 0 ? null : [...taken.values()];
}

/** A room number free on every night, or null. `taken` lists the numbers in use on each night. */
export function freeUnit(units: number, nights: readonly string[], taken: ReadonlyMap<string, ReadonlySet<number>>, skip: ReadonlySet<number> = new Set()): number | null {
  for (let unit = 1; unit <= units; unit += 1) {
    if (!skip.has(unit) && nights.every((night) => !taken.get(night)?.has(unit))) return unit;
  }
  return null;
}

type Balance = { ledger: PointsLedger | null; stays: readonly StayRow[]; contract: Contract | null; asOf: string };

/**
 * The points that can still be planned. Requests staff have not answered already use some of them, although nothing is reserved yet.
 * Before the first gift arrives, a first stay may be planned with that gift (doc 10 section 11 item 4).
 */
export function plannablePoints({ ledger, stays, contract, asOf }: Balance): { weekday: number; weekend: number; firstStay: boolean; needsCentavos: number | null } {
  if (!ledger) return { weekday: 0, weekend: 0, firstStay: false, needsCentavos: null };
  const spendable = { weekday: ledger.balances.spendableWeekday, weekend: ledger.balances.spendableWeekend };
  const first = ledger.tranches[0];
  const firstStay = !ledger.padDate && !spendable.weekday && !spendable.weekend && ledger.balances.reserved === 0 && first?.status === "unreleased" && Boolean(contract?.benefits);
  const base = firstStay ? { weekday: contract!.benefits!.weekdayPointsPerCycle, weekend: contract!.benefits!.weekendPointsPerCycle } : spendable;
  const planned = stays.filter((stay) => {
    const status = stayStatus(stay, asOf);
    return status === "requested" || (stay.provisional && (status === "pending_payment" || status === "confirmed"));
  });
  const left = (bucket: "weekdayPoints" | "weekendPoints", total: number) => Math.max(0, total - planned.reduce((sum, stay) => sum + stay[bucket], 0));
  return {
    weekday: left("weekdayPoints", base.weekday), weekend: left("weekendPoints", base.weekend), firstStay,
    needsCentavos: firstStay ? Math.max(0, first.minimumCentavos - first.qualifyingCentavos) : null,
  };
}
