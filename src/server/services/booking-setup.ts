import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { ADOPTED_HOLIDAYS } from "@/modules/booking/catalog";
import type { BookingSetupAction } from "@/modules/booking/types";
import { MAX_PARTY } from "@/modules/booking/rules";
import { parseManilaDateOnly } from "@/shared/lib/dates";
import type { Actor } from "@/server/auth/actor";
import { requireOperation } from "@/server/auth/authorize";
import { failedCheck, uniqueViolation } from "@/server/db";
import { loadBookingSetup } from "@/server/repositories/booking";
import { conflict, invalid, notFound, today, transact, type AuditSpec } from "@/server/services/common";

const changed = () => conflict("retry", "Someone else changed this at the same moment. Reload and try again.");
const audit = (action: string, id: string, displayReference: string, newValue: unknown): AuditSpec => ({ action, entityType: "redemption-config", entityId: id, details: { module: "stay-points", displayReference, newValue: typeof newValue === "string" ? newValue : JSON.stringify(newValue) } });

/** Places, rooms and holidays (Administrator, Super Administrator; doc 10 section 16). Stays already booked never change here. */
export async function changeSetup(actor: Actor, input: BookingSetupAction): Promise<void> {
  requireOperation(actor, "redemption.configure");
  const setup = await loadBookingSetup();
  switch (input.action) {
    case "venue": {
      const venue = setup.venues.find((item) => item.key === input.key);
      if (!venue) throw notFound("Place");
      if (input.closedDates.some((date) => !parseManilaDateOnly(date))) throw invalid("Check the closed days.", { closedDates: "Check the closed days." });
      if (input.open && venue.kind === "rooms" && !setup.rooms.some((room) => room.venueKey === venue.key && room.units > 0)) throw invalid("Enter the number of rooms first.", { open: "Enter the number of rooms first." });
      if (input.open && venue.kind === "tables" && (!input.tableTimes.length || input.tableSeats < 1)) throw invalid("Enter the table times and the number of seats first.", { open: "Enter the table times and the number of seats first." });
      const data = {
        status: input.open ? "open" : "closed", closedDates: [...new Set(input.closedDates)].sort(), cutoffHours: input.cutoffHours, checkInTime: input.checkInTime,
        closedWeekdays: [...new Set(input.closedWeekdays)].sort(), tableTimes: [...new Set(input.tableTimes)].sort(), tableSeats: input.tableSeats,
      };
      return saveRow(actor, "bookingVenue", input.key, input.version, venue.version, data, audit(BUSINESS_AUDIT_ACTIONS.BOOKING_PLACE_CHANGED, input.key, venue.name, data));
    }
    case "room": {
      const room = setup.rooms.find((item) => item.key === input.key);
      if (!room) throw notFound("Room");
      const venue = setup.venues.find((item) => item.key === room.venueKey)!;
      if (venue.open && input.units === 0 && !setup.rooms.some((item) => item.key !== room.key && item.venueKey === room.venueKey && item.units > 0)) throw invalid("Close the place before you take away its last rooms.", { units: "Close the place first." });
      if (input.maxGuests > MAX_PARTY) throw invalid("Too many guests.", { maxGuests: "Too many guests." });
      const data = { units: input.units, maxGuests: input.maxGuests };
      return saveRow(actor, "bookingRoom", input.key, input.version, room.version, data, audit(BUSINESS_AUDIT_ACTIONS.BOOKING_ROOM_CHANGED, input.key, room.name, data), {
        definitions: "$units: Int!, $from: Date!, $now: Timestamp!",
        // Room numbers above the new count must not be promised to anyone.
        fields: 'query @redact { inUse: stayNightClaims(where: { _and: [{ roomKey: { eq: $key }, unit: { gt: $units }, date: { ge: $from } }, { _or: [{ heldUntil: { isNull: true } }, { heldUntil: { gt: $now } }] }] }, limit: 1) @check(expr: "size(this) == 0", message: "ROOM_IN_USE") { unit } }',
        variables: { units: input.units, from: today(), now: new Date().toISOString() },
      });
    }
    case "holiday-add": {
      if (!parseManilaDateOnly(input.date)) throw invalid("Enter a valid date.", { date: "Enter a valid date." });
      if (setup.holidays.some((item) => item.date === input.date)) throw conflict("holiday_exists", "This date is already a holiday.");
      return upsertHoliday(actor, input.date, input.name.trim(), false);
    }
    case "holiday-remove": {
      const holiday = setup.holidays.find((item) => item.date === input.date);
      if (!holiday) throw notFound("Holiday");
      return upsertHoliday(actor, input.date, holiday.name, true);
    }
  }
}

/** A removed day keeps its row, so an adopted holiday stays removed. */
const upsertHoliday = (actor: Actor, date: string, name: string, removed: boolean): Promise<void> => transact(actor, {
  variableDefinitions: "$d: BookingHoliday_Data!", fields: "day: bookingHoliday_upsert(data: $d)", variables: { d: { date, name, removed } },
  audit: [audit(removed ? BUSINESS_AUDIT_ACTIONS.BOOKING_HOLIDAY_REMOVED : BUSINESS_AUDIT_ACTIONS.BOOKING_HOLIDAY_ADDED, date, `${name}, ${date}`, removed ? "removed" : `added${ADOPTED_HOLIDAYS.some((item) => item.date === date) ? " again" : ""}`)],
});

async function saveRow(actor: Actor, entity: "bookingVenue" | "bookingRoom", key: string, seen: number, current: number, data: Record<string, unknown>, entry: AuditSpec, guard?: { definitions: string; fields: string; variables: Record<string, unknown> }): Promise<void> {
  if (seen !== current) throw changed();
  const type = entity === "bookingVenue" ? "BookingVenue_Data" : "BookingRoom_Data";
  const write = current === 0 ? `row: ${entity}_insert(data: $d)`
    : `row: ${entity}_updateMany(where: { key: { eq: $key }, version: { eq: $version } }, data: $d) @check(expr: "this == 1", message: "STALE_ROW")`;
  try {
    await transact(actor, {
      variableDefinitions: [`$d: ${type}!`, ...(current === 0 && !guard ? [] : ["$key: String!"]), ...(current === 0 ? [] : ["$version: Int!"]), guard?.definitions].filter(Boolean).join(", "),
      fields: `${write}\n${guard?.fields ?? ""}`,
      variables: { d: { ...data, ...(current === 0 ? { key } : {}), version: current + 1 }, ...(current === 0 && !guard ? {} : { key }), ...(current === 0 ? {} : { version: current }), ...guard?.variables },
      audit: [entry],
    });
  } catch (error) {
    if (uniqueViolation(error)) throw changed();
    if (failedCheck(error, "ROOM_IN_USE")) throw conflict("rooms_in_use", "Some of these rooms are already booked. Cancel or finish those stays first.");
    throw error;
  }
}
