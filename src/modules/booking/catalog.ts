import { createRedemptionSeed } from "@/modules/redemption/sample-seed";
import type { BookingHoliday, BookingRoom, BookingSetup, BookingVenue, PublishedHotel, VenueKey } from "./types";

/**
 * The places and room types AFhomes has. A saved row in the database replaces these values, and a place with no saved row is
 * closed, so a new installation can never take a booking by accident.
 */
const venue = (key: VenueKey, kind: BookingVenue["kind"], name: string, cutoffHours = 0): BookingVenue =>
  ({ key, kind, name, open: false, closedDates: [], cutoffHours, checkInTime: "14:00", closedWeekdays: [], tableTimes: [], tableSeats: 0, version: 0 });

export const DEFAULT_VENUES: readonly BookingVenue[] = [
  venue("alm", "tables", "ALM Japanese Restaurant"),
  venue("hotel", "rooms", "AFhomes Smart Wellness Hotel", 48),
  venue("resort", "rooms", "AFhomes Hotspring & Ecofarm Resort", 72),
];

const room = (key: string, venueKey: VenueKey, name: string, maxGuests: number): BookingRoom =>
  ({ key, venueKey, name, units: 0, maxGuests, prices: [], version: 0 });

/** No number of rooms or guest limit here is official: an Administrator sets them before opening the place. Prices come from VIP Settings. */
export const DEFAULT_ROOMS: readonly BookingRoom[] = [
  room("hotel-standard", "hotel", "Standard Room", 2),
  room("hotel-deluxe", "hotel", "Deluxe Room", 2),
  room("resort-villa-1", "resort", "1 Bedroom Deluxe Villa", 2),
  room("resort-villa-2", "resort", "2 Bedroom Deluxe Villa", 4),
  room("resort-villa-3", "resort", "3 Bedroom Deluxe Villa", 6),
  room("resort-queen", "resort", "Queen Villa", 8),
  room("resort-king", "resort", "King Villa", 10),
  room("resort-aframe-premier", "resort", "Premier A-Frame", 2),
  room("resort-aframe-deluxe", "resort", "Deluxe A-Frame", 2),
  room("resort-glamping-premier", "resort", "Premier Glamping", 2),
  room("resort-glamping-deluxe", "resort", "Deluxe Glamping", 2),
];

/** The holidays the owner adopted on 2026-11-22 (doc 10). */
export const ADOPTED_HOLIDAYS: readonly BookingHoliday[] = createRedemptionSeed().holidays.map(({ date, name }) => ({ date, name, added: false }));

const plainName = (name: string) => name.trim().toLowerCase();
/** The room type that a room name in VIP Settings stands for; both booking desks then share its rooms and prices. */
export const roomNamed = (rooms: readonly BookingRoom[], name: string): BookingRoom | undefined => rooms.find((item) => plainName(item.name) === plainName(name));

export type SavedHoliday = { date: string; name: string; removed: boolean };

/** The saved rows laid over the defaults, with the prices and holidays of VIP Settings. Rows for a place or room that no longer exists are ignored. */
export function mergeSetup(venues: ReadonlyArray<Omit<BookingVenue, "kind" | "name">>, rooms: ReadonlyArray<Omit<BookingRoom, "venueKey" | "name" | "prices">>, holidays: readonly SavedHoliday[], hotel: PublishedHotel | null): BookingSetup {
  const days = new Map(ADOPTED_HOLIDAYS.map((item) => [item.date, item]));
  for (const date of hotel?.holidays ?? []) if (!days.has(date)) days.set(date, { date, name: "Holiday", added: true });
  for (const item of holidays) {
    if (item.removed) days.delete(item.date);
    else days.set(item.date, { date: item.date, name: item.name, added: true });
  }
  return {
    venues: DEFAULT_VENUES.map((item) => ({ ...item, ...venues.find((row) => row.key === item.key) })),
    rooms: DEFAULT_ROOMS.map((item) => ({
      ...item, ...rooms.find((row) => row.key === item.key),
      prices: (hotel?.rooms ?? []).filter((price) => plainName(price.name) === plainName(item.name)).map(({ priceCentavos, from }) => ({ priceCentavos, from })),
    })),
    holidays: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}
