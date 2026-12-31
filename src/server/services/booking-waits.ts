import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { bookingWindow, freeUnit, MAX_WAITS, OFFER_HOURS, waitStatus } from "@/modules/booking/rules";
import type { WaitRow } from "@/modules/booking/types";
import { portalNotice } from "@/modules/customer-portal/access";
import type { Membership } from "@/modules/membership/types";
import { addDaysToDate } from "@/shared/lib/dates";
import type { Actor } from "@/server/auth/actor";
import { loadBookingSetup, loadCardBookings, loadNightClaims, loadQueue, loadWait, takenUnits } from "@/server/repositories/booking";
import { loadMembership } from "@/server/repositories/records";
import { cardStopped, findRoom, guardRoom, usableCard } from "@/server/services/booking-stays";
import { add, draft, guardCard, ONE, retrying, roomName, save, type Draft } from "@/server/services/booking-write";
import { conflict, invalid, newId, notFound, nowIso, today, type AuditSpec } from "@/server/services/common";

const waitAudit = (action: string, wait: Pick<WaitRow, "id" | "roomKey" | "date" | "membershipId">, newValue: string): AuditSpec => ({
  action, entityType: "stay-wait", entityId: wait.id, details: { module: "stay-points", displayReference: `${roomName(wait.roomKey)}, ${wait.date}`, newValue, relatedRecordIds: [wait.membershipId] },
});
const nightAfter = (date: string) => addDaysToDate(date, 1)!;

/** The member asks for a room on a night when every room of the type is taken. */
export const joinWaitingList = (session: { membershipId: string; customerId: string }, input: { roomKey: string; date: string }): Promise<{ id: string }> => retrying(async () => {
  const membership = await loadMembership(session.membershipId);
  const asOf = today();
  if (!membership || !usableCard(membership, asOf) || membership.customerId !== session.customerId) throw cardStopped();
  const nowMs = Date.now();
  const [setup, { waits }] = await Promise.all([loadBookingSetup(), loadCardBookings(membership.id)]);
  const place = findRoom(setup, input.roomKey);
  if (!place) throw notFound("Room");
  const { room, venue } = place;
  const window = bookingWindow(asOf, membership.validityEndDate);
  if (!venue.open || room.units < 1 || venue.closedDates.includes(input.date)) throw conflict("place_closed", "This place is not open for booking on these days.");
  if (!window || input.date < window.from || input.date >= window.to) throw invalid("Choose another day.", { date: "Choose another day." });
  const open = waits.filter((wait) => ["waiting", "offered"].includes(waitStatus(wait, asOf, nowMs)));
  if (open.some((wait) => wait.roomKey === room.key && wait.date === input.date)) throw alreadyWaiting();
  if (open.length >= MAX_WAITS) throw conflict("too_many_waits", `A card can wait for ${MAX_WAITS} nights at a time.`);
  const claims = await loadNightClaims(input.date, nightAfter(input.date), nowMs, room.key);
  if (freeUnit(room.units, [input.date], takenUnits(claims, room.key, membership.id)) !== null) throw conflict("room_free", "A room is free on this night. Book it now.");
  const id = newId();
  const openKey = `${membership.id}:${room.key}:${input.date}`;
  const result = draft();
  guardCard(result, membership, { usable: true });
  // An earlier offer that ran out is closed here, because nothing runs by itself in the background.
  const over = waits.filter((wait) => wait.roomKey === room.key && wait.date === input.date).map((wait) => wait.id);
  if (over.length) add(result, "$over: [UUID!]!, $overIds: [String!]!", `over: stayWait_updateMany(where: { id: { in: $over } }, data: { status: "ended", openKey: null })
    overClaims: stayNightClaim_deleteMany(where: { waitId: { in: $overIds } })`, { over, overIds: over });
  add(result, "$wait: StayWait_Data!", "wait: stayWait_insert(data: $wait)", { wait: { id, membershipId: membership.id, customerId: membership.customerId, roomKey: room.key, date: input.date, status: "waiting", openKey } });
  result.audits.push(waitAudit(BUSINESS_AUDIT_ACTIONS.ROOM_WAIT_JOINED, { id, roomKey: room.key, date: input.date, membershipId: membership.id }, "waiting"));
  await save(null, result, alreadyWaiting());
  return { id };
});
const alreadyWaiting = () => conflict("already_waiting", "You are already on the waiting list for this night.");

/** Takes a member off the list and frees the room kept for them. */
export const leaveWaitingList = (who: { actor: Actor | null; customerId?: string }, id: string): Promise<void> => retrying(async () => {
  const wait = await loadWait(id);
  if (!wait || (who.customerId && wait.customerId !== who.customerId)) throw notFound("Waiting list entry");
  if (wait.status !== "waiting" && wait.status !== "offered") throw conflict("already_decided", "This entry has already ended.");
  const result = draft();
  endWait(result, wait);
  result.audits.push(waitAudit(BUSINESS_AUDIT_ACTIONS.ROOM_WAIT_ENDED, wait, "ended"));
  await save(who.actor, result);
});

function endWait(target: Draft, wait: WaitRow): void {
  add(target, "$wait: UUID!, $waitStatus: String!, $waitId: String!", `wait: stayWait_updateMany(where: { id: { eq: $wait }, status: { eq: $waitStatus } }, data: { status: "ended", openKey: null }) ${ONE}
    waitClaims: stayNightClaim_deleteMany(where: { waitId: { eq: $waitId } })`, { wait: wait.id, waitStatus: wait.status, waitId: wait.id });
}

type QueueCard = { status: string; financialHold: boolean; validityEndDate: string | null };
export const cardCanWait = (card: QueueCard, asOf: string): boolean => card.status === "active" && !portalNotice(card as Membership, asOf);

/** Staff keep a freed room for the member who asked first. It stays theirs for a day, or until the night begins. */
export const offerRoom = (actor: Actor, id: string): Promise<void> => retrying(async () => {
  const wait = await loadWait(id);
  const asOf = today();
  const nowMs = Date.now();
  if (!wait) throw notFound("Waiting list entry");
  if (waitStatus(wait, asOf, nowMs) !== "waiting") throw conflict("already_decided", "This entry has already changed. Reload the page.");
  const membership = await loadMembership(wait.membershipId);
  if (!membership || !usableCard(membership, asOf) || membership.customerId !== wait.customerId) throw cardStopped();
  const [setup, queue, claims] = await Promise.all([loadBookingSetup(), loadQueue(wait.roomKey, wait.date), loadNightClaims(wait.date, nightAfter(wait.date), nowMs, wait.roomKey)]);
  const place = findRoom(setup, wait.roomKey);
  if (!place || !place.venue.open || place.venue.closedDates.includes(wait.date)) throw conflict("place_closed", "This place is not open for booking on this day.");
  const first = queue.find((row) => waitStatus(row, asOf, nowMs) === "waiting" && cardCanWait(row.card, asOf));
  if (first?.id !== wait.id) throw conflict("not_first", "Another member asked first. Offer the room to them.");
  const unit = freeUnit(place.room.units, [wait.date], takenUnits(claims, wait.roomKey));
  if (unit === null) throw conflict("room_full", "No room is free on this night yet.");
  const until = new Date(Math.min(nowMs + OFFER_HOURS * 3_600_000, Date.parse(`${wait.date}T00:00:00+08:00`))).toISOString();
  const result = draft();
  guardCard(result, membership, { usable: true });
  guardRoom(result, place.room, place.venue);
  add(result, "$night: Date!, $now: Timestamp!, $wait: UUID!, $until: Timestamp!, $claim: StayNightClaim_Data!",
    `stale: stayNightClaim_deleteMany(where: { roomKey: { eq: $room }, date: { eq: $night }, heldUntil: { le: $now } })
     wait: stayWait_updateMany(where: { id: { eq: $wait }, status: { eq: "waiting" } }, data: { status: "offered", offeredUntil: $until, offeredAt: $now }) ${ONE}
     claim: stayNightClaim_insert(data: $claim)`,
    { night: wait.date, now: nowIso(), wait: wait.id, until, claim: { roomKey: wait.roomKey, unit, date: wait.date, membershipId: membership.id, waitId: wait.id, heldUntil: until } });
  result.audits.push(waitAudit(BUSINESS_AUDIT_ACTIONS.ROOM_WAIT_OFFERED, wait, "offered"));
  await save(actor, result);
});
