import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { bookingWindow, MAX_OPEN_TABLES, OPEN_TABLES, placeClosed, tableProblem, tableStatus, type TableProblem } from "@/modules/booking/rules";
import type { TableRequest, TableRow } from "@/modules/booking/types";
import type { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { dbRead } from "@/server/db";
import { loadBookingSetup, loadCardBookings, loadTable } from "@/server/repositories/booking";
import { loadMembership } from "@/server/repositories/records";
import { cardStopped, closedNow, usableCard, type Requester } from "@/server/services/booking-stays";
import { add, bookingReference, draft, guardCard, ONE, retrying, save, tableAudit } from "@/server/services/booking-write";
import { conflict, invalid, newId, notFound, today } from "@/server/services/common";

const PROBLEMS: Record<TableProblem, () => ApiError> = {
  closed: () => conflict("place_closed", "The restaurant is not open for booking on this day."),
  date: () => invalid("Choose another day.", { date: "Choose another day." }),
  time: () => invalid("Choose a time.", { time: "Choose a time." }),
  people: () => invalid("Too many people for one table booking.", { people: "Too many people for one table booking." }),
  note: () => invalid("The note is too long.", { note: "The note is too long." }),
};
const alreadyAsked = () => conflict("already_booked", "This table was already asked for.");

/** Asks for a restaurant table. It takes no points and no money (owner decision, 2026-11-23). */
export const requestTable = (who: Requester, request: TableRequest): Promise<{ id: string; reference: string }> => retrying(async () => {
  const membership = await loadMembership(who.membershipId);
  if (!membership) throw notFound("Membership");
  const asOf = today();
  if (!usableCard(membership, asOf) || (who.customerId && membership.customerId !== who.customerId)) throw cardStopped();
  // The setup carries the counter of the restaurant, so it is read before the seats are counted.
  const [setup, { tables }] = await Promise.all([loadBookingSetup(), loadCardBookings(membership.id)]);
  const venue = setup.venues.find((item) => item.key === request.venueKey);
  if (!venue) throw notFound("Restaurant");
  const note = request.note?.trim() || undefined;
  const problem = tableProblem({ ...request, note }, venue, bookingWindow(asOf, membership.validityEndDate));
  if (problem) throw PROBLEMS[problem]();
  const openKey = `${membership.id}:${venue.key}:${request.date}:${request.time}`;
  const open = tables.filter((table) => OPEN_TABLES.includes(tableStatus(table, asOf)) && table.date >= asOf);
  if (open.some((table) => table.venueKey === venue.key && table.date === request.date && table.time === request.time)) throw alreadyAsked();
  if (open.length >= MAX_OPEN_TABLES) throw conflict("too_many_tables", `A card can have ${MAX_OPEN_TABLES} open table bookings at a time.`);
  const { tableBookings } = await dbRead<{ tableBookings: Array<{ people: number }> }>(
    'query($venue: String!, $date: Date!, $time: String!) { tableBookings(where: { venueKey: { eq: $venue }, date: { eq: $date }, time: { eq: $time }, status: { in: ["requested", "confirmed", "completed"] } }, limit: 1000) { people } }',
    { venue: venue.key, date: request.date, time: request.time });
  if (tableBookings.reduce((sum, row) => sum + row.people, request.people) > venue.tableSeats) throw conflict("table_full", "Not enough seats are free at this time.");

  const id = newId();
  const reference = bookingReference("RSV");
  const result = draft();
  guardCard(result, membership, { usable: true });
  // Every table booking moves the counter, so two people never take the same last seats.
  add(result, "$place: String!, $placeVersion: Int!, $sequence: Int!, $table: TableBooking_Data!",
    `place: bookingVenue_updateMany(where: { key: { eq: $place }, version: { eq: $placeVersion }, tableSequence: { eq: $sequence }, status: { eq: "open" } }, data: { tableSequence_update: { inc: 1 } }) ${ONE}
     table: tableBooking_insert(data: $table)`, {
      place: venue.key, placeVersion: venue.version, sequence: setup.tableSequence[venue.key] ?? 0,
      table: {
        id, membershipId: membership.id, customerId: membership.customerId, reference, venueKey: venue.key, date: request.date, time: request.time, people: request.people,
        occasion: request.occasion ?? null, note: note ?? null, status: "requested", openKey, createdVia: who.actor ? "staff" : "member",
      },
    });
  result.audits.push(tableAudit(BUSINESS_AUDIT_ACTIONS.TABLE_REQUESTED, { id, reference, membershipId: membership.id, status: "requested" }, "requested"));
  await save(who.actor, result, alreadyAsked());
  return { id, reference };
});

type Move = { from: TableRow["status"][]; to: TableRow["status"]; action: string; reason?: string; check?: (table: TableRow, asOf: string) => ApiError | null; /** The restaurant must still be open on that day. */ needsOpen?: boolean };

const moveTable = (who: { actor: Actor | null; customerId?: string }, id: string, move: Move): Promise<void> => retrying(async () => {
  const table = await loadTable(id);
  const asOf = today();
  if (!table) throw notFound("Table booking");
  if (who.customerId && table.customerId !== who.customerId) throw notFound("Table booking");
  if (!move.from.includes(tableStatus(table, asOf))) throw conflict("already_decided", "This table booking was already changed. Reload the page.");
  const problem = move.check?.(table, asOf);
  if (problem) throw problem;
  const result = draft();
  if (move.needsOpen) {
    const venue = (await loadBookingSetup()).venues.find((item) => item.key === table.venueKey);
    if (!venue || placeClosed(venue, [table.date])) throw closedNow();
    add(result, "$place: String!, $placeVersion: Int!", `place: bookingVenue_updateMany(where: { key: { eq: $place }, version: { eq: $placeVersion }, status: { eq: "open" } }, data: { version: $placeVersion }) ${ONE}`, { place: venue.key, placeVersion: venue.version });
  }
  const open = OPEN_TABLES.includes(move.to);
  add(result, "$id: UUID!, $version: Int!, $status: String!, $next: String!, $reason: String, $by: String",
    `table: tableBooking_updateMany(where: { id: { eq: $id }, version: { eq: $version }, status: { eq: $status } }, data: { status: $next, endReason: $reason, decidedById: $by, decidedAt_expr: "request.time"${open ? "" : ", openKey: null"}, version_update: { inc: 1 } }) ${ONE}`,
    { id, version: table.version, status: table.status, next: move.to, reason: move.reason ?? null, by: who.actor?.userId ?? null });
  result.audits.push(tableAudit(move.action, table, move.to, move.reason));
  await save(who.actor, result);
});

export const tableStart = (table: Pick<TableRow, "date" | "time">): number => Date.parse(`${table.date}T${table.time}:00+08:00`);
const notYet = (table: TableRow) => (Date.now() < tableStart(table) ? conflict("too_early", "The table time has not come yet.") : null);

export const confirmTable = (actor: Actor, id: string) => moveTable({ actor }, id, { from: ["requested"], to: "confirmed", action: BUSINESS_AUDIT_ACTIONS.TABLE_CONFIRMED, needsOpen: true });
export const declineTable = (actor: Actor, id: string, reason: string) => moveTable({ actor }, id, { from: ["requested"], to: "declined", action: BUSINESS_AUDIT_ACTIONS.TABLE_DECLINED, reason });
export const completeTable = (actor: Actor, id: string) => moveTable({ actor }, id, { from: ["confirmed"], to: "completed", action: BUSINESS_AUDIT_ACTIONS.TABLE_COMPLETED, check: notYet });
export const missTable = (actor: Actor, id: string) => moveTable({ actor }, id, { from: ["confirmed"], to: "missed", action: BUSINESS_AUDIT_ACTIONS.TABLE_MISSED, check: notYet });
export const cancelTable = (who: { actor: Actor | null; customerId?: string }, id: string, reason?: string) => moveTable(who, id, {
  from: ["requested", "confirmed"], to: "cancelled", action: BUSINESS_AUDIT_ACTIONS.TABLE_CANCELLED, reason,
  check: (table) => (!who.actor && Date.now() >= tableStart(table) ? conflict("too_late", "The time of this table has passed.") : null),
});
