import { MAX_PARTY } from "@/modules/booking/rules";
import type { BookingWindow, MemberBookings, VenueKey } from "@/modules/booking/types";
import { weekdayOf } from "@/modules/redemption/rules";
import { nightBucket } from "@/modules/vip-work/rules";
import type { Place } from "./places";

/** What a member can tick before a visit. */
export const PLAN_TICKS = ["card", "id", "asked"] as const;
export type PlanTick = (typeof PLAN_TICKS)[number];
/** The member's own plan. It stays on the phone and is never sent. */
export type SavedPlan = { day: string; people: number; ticks: PlanTick[] };

/** soon: not open yet. call: open, but the app cannot tell if there is room. many: no single room is big enough. */
export type PlaceState = "soon" | "call" | "closed" | "many" | "full" | "open";
export type VisitPlan = {
  dayKind: "weekday" | "weekend" | "holiday";
  holiday: string | null;
  /** The card's points for a night of this kind. */
  points: number;
  places: Array<{ key: VenueKey; state: PlaceState; ask: "room" | "table" | null }>;
};

/** What a day looks like for a visit, from the same records and rules as the booking pages. It promises and keeps nothing. */
export function planVisit(bookings: MemberBookings, day: string, people: number, places: readonly Pick<Place, "key" | "open">[]): VisitPlan {
  const holiday = bookings.holidays.find((item) => item.date === day)?.name ?? null;
  const dayKind = holiday !== null ? "holiday" : nightBucket(day, []);
  return {
    dayKind, holiday, points: dayKind === "weekday" ? bookings.points.weekday : bookings.points.weekend,
    places: places.map(({ key, open }) => {
      const state = placeState(bookings, day, people, key, open);
      const kind = bookings.venues.find((venue) => venue.key === key)?.kind;
      return { key, state, ask: state !== "open" ? null : kind === "tables" ? "table" : "room" };
    }),
  };
}

function placeState(bookings: MemberBookings, day: string, people: number, key: VenueKey, open: boolean): PlaceState {
  const venue = bookings.venues.find((item) => item.key === key);
  if (!venue?.open) return open ? "call" : "soon";
  if (venue.closedDates.includes(day) || (venue.kind === "tables" && venue.closedWeekdays.includes(weekdayOf(day)))) return "closed";
  if (venue.kind === "tables") return venue.tableTimes.length ? "open" : "call";
  const rooms = bookings.rooms.filter((room) => room.venueKey === key);
  // The last day that can be booked may only be a day to leave, and its night is not known.
  if (!rooms.length || !bookings.window || day >= bookings.window.to) return "call";
  const fitting = rooms.filter((room) => room.maxGuests >= people);
  if (!fitting.length) return "many";
  return fitting.every((room) => room.fullNights.includes(day)) ? "full" : "open";
}

/** Reads what the phone kept. Anything damaged is ignored, and a day that can no longer be chosen is emptied. */
export function readPlan(text: string | null, window: BookingWindow): SavedPlan | null {
  try {
    const saved = JSON.parse(text ?? "null") as Partial<Record<keyof SavedPlan, unknown>> | null;
    if (!saved || typeof saved !== "object") return null;
    const { day, people, ticks } = saved;
    return {
      day: typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= window.from && day <= window.lastDay ? day : "",
      people: Number.isInteger(people) && (people as number) >= 1 && (people as number) <= MAX_PARTY ? (people as number) : 1,
      ticks: PLAN_TICKS.filter((tick) => Array.isArray(ticks) && ticks.includes(tick)),
    };
  } catch {
    return null;
  }
}
