import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { allocatePoints, bookingWindow, cancelOutcome, freeUnit, MAX_OPEN_STAYS, movementOf as bookingMovement, OPEN_STAYS, placeClosed, plannablePoints, planStay, splitUsed, stayProblem, stayStatus, type StayProblem } from "@/modules/booking/rules";
import type { BookingRoom, BookingSetup, BookingVenue, MovementRow, StayMovement, StayRequest, StayRow } from "@/modules/booking/types";
import { portalNotice } from "@/modules/customer-portal/access";
import type { Membership } from "@/modules/membership/types";
import { cutoffDeadline, nightsOfStay } from "@/modules/redemption/rules";
import type { PointsBucket } from "@/modules/redemption/types";
import { addMovements } from "@/modules/stay-points/movement";
import type { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { centavosToInt64 } from "@/server/money";
import { loadBookingSetup, loadCardBookings, loadNightClaims, loadStay, takenUnits } from "@/server/repositories/booking";
import { loadContract, loadLedgerEntries, loadMembership, loadMembershipSpends, loadMovements, loadWaiversOfMembership } from "@/server/repositories/records";
import { add, bookingReference, closePoints, draft, guardCard, movementData, ONE, requestHold, retrying, save, stayAudit, type Draft } from "@/server/services/booking-write";
import { PAPER_CLAIM_DEFINITION, PAPER_CLAIM_FIELD, paperNumberClaim } from "@/server/services/paper-numbers";
import { paperNumberTaken } from "@/server/services/payments";
import { assertSecondPerson, conflict, invalid, newId, notFound, nowIso, today } from "@/server/services/common";
import { computeLedger, entryWrites, holdReturned, ledgerOf, unsavedEntries } from "@/server/services/stay-ledger";
import { movementOf, vipWorkMovement } from "@/server/services/vip-work/movement";

export const cardStopped = () => conflict("card_stopped", "The card cannot be used right now.");

export const holidaySet = (setup: BookingSetup) => new Set(setup.holidays.map((item) => item.date));

const PROBLEMS: Record<StayProblem, () => ApiError> = {
  closed: () => conflict("place_closed", "This place is not open for booking on these days."),
  room: () => conflict("room_full", "No room is free on these nights."),
  dates: () => invalid("Choose other dates.", { checkIn: "Choose other dates." }),
  nights: () => invalid("The stay is too long.", { checkOut: "The stay is too long." }),
  guests: () => invalid("Too many guests for this room.", { guests: "Too many guests for this room." }),
  note: () => invalid("The note is too long.", { note: "The note is too long." }),
};

export const findRoom = (setup: BookingSetup, roomKey: string): { room: BookingRoom; venue: BookingVenue } | null => {
  const room = setup.rooms.find((item) => item.key === roomKey);
  const venue = room && setup.venues.find((item) => item.key === room.venueKey);
  return room && venue ? { room, venue } : null;
};

/**
 * Holds the room and the place as they were read until this change is saved. An Administrator who closes the place or takes rooms
 * away at the same moment then comes strictly before or after it.
 */
export function guardRoom(target: Draft, room: BookingRoom, venue: BookingVenue): void {
  add(target, "$room: String!, $roomVersion: Int!, $place: String!, $placeVersion: Int!",
    `place: bookingVenue_updateMany(where: { key: { eq: $place }, version: { eq: $placeVersion }, status: { eq: "open" } }, data: { version: $placeVersion }) ${ONE}
     room: bookingRoom_updateMany(where: { key: { eq: $room }, version: { eq: $roomVersion } }, data: { version: $roomVersion }) ${ONE}`,
    { room: room.key, roomVersion: room.version, place: venue.key, placeVersion: venue.version });
}

/** A card with its points and bookings. The version is read first, so anything saved after it makes the change start again. */
export async function cardFacts(membershipId: string) {
  const membership = await loadMembership(membershipId);
  if (!membership) throw notFound("Membership");
  const asOf = today();
  const [contract, persisted, movements, movement, { spends, refunds }, waivers, bookings] = await Promise.all([
    loadContract(membership.contractId), loadLedgerEntries(membership.id), loadMovements(membership.id), vipWorkMovement(membership.id), loadMembershipSpends(membership.id), loadWaiversOfMembership(membership.id), loadCardBookings(membership.id),
  ]);
  const facts = { persisted, movements, movement, spends, refunds, waivers };
  const ledger = contract ? computeLedger(membership, contract.contract, facts, asOf) : null;
  return { membership, contract: contract?.contract ?? null, facts, ledger, bookings, asOf };
}

export const usableCard = (membership: Membership, asOf: string): boolean => membership.status === "active" && Boolean(membership.cardId && membership.cardClaimDate) && !membership.cardState?.stopped && !portalNotice(membership, asOf);

/** Who asks: the member in the app, or staff for a member at the desk or on the phone. */
export type Requester = { actor: Actor | null; membershipId: string; customerId?: string };

/** Asks for a stay. The room is kept at once; points are reserved when staff accept. */
export const requestStay = (who: Requester, request: StayRequest): Promise<{ id: string; reference: string }> => retrying(async () => {
  const { membership, contract, ledger, bookings, asOf } = await cardFacts(who.membershipId);
  if (!usableCard(membership, asOf) || (who.customerId && membership.customerId !== who.customerId)) throw cardStopped();
  const setup = await loadBookingSetup();
  const place = findRoom(setup, request.roomKey);
  if (!place) throw notFound("Room");
  const { room, venue } = place;
  const note = request.note?.trim() || undefined;
  const problem = stayProblem({ ...request, note }, venue, room, bookingWindow(asOf, membership.validityEndDate));
  if (problem) throw PROBLEMS[problem]();
  const nights = nightsOfStay(request.checkIn, request.checkOut);
  const openKey = `${membership.id}:${room.key}:${request.checkIn}:${request.checkOut}`;
  const open = bookings.stays.filter((stay) => OPEN_STAYS.includes(stayStatus(stay, asOf)));
  if (open.some((stay) => stay.roomKey === room.key && stay.checkIn === request.checkIn && stay.checkOut === request.checkOut)) throw alreadyAsked();
  if (open.length >= MAX_OPEN_STAYS) throw conflict("too_many_stays", `A card can have ${MAX_OPEN_STAYS} open stays at a time.`);
  const points = plannablePoints({ ledger, stays: bookings.stays, contract, asOf });
  const plan = planStay({
    checkIn: request.checkIn, checkOut: request.checkOut, usePoints: request.usePoints, available: points, prices: room.prices,
    holidays: holidaySet(setup), discountPercent: contract?.benefits?.vipDiscountPercent ?? 0,
  });
  const { expected } = request;
  if (plan.weekdayPoints !== expected.weekdayPoints || plan.weekendPoints !== expected.weekendPoints || plan.moneyNights !== expected.moneyNights || plan.moneyCentavos !== expected.moneyCentavos) {
    throw conflict("plan_changed", "The points or the price changed. Check the stay again.");
  }
  const nowMs = Date.now();
  const claims = await loadNightClaims(request.checkIn, request.checkOut, nowMs, room.key);
  const unit = freeUnit(room.units, nights, takenUnits(claims, room.key, membership.id));
  if (unit === null) throw PROBLEMS.room();
  const waits = bookings.waits.filter((wait) => wait.roomKey === room.key && nights.includes(wait.date)).map((wait) => wait.id);

  const id = newId();
  const reference = bookingReference("RDM");
  const usesPoints = plan.weekdayPoints + plan.weekendPoints > 0;
  const result = draft();
  guardCard(result, membership, { usable: true });
  guardRoom(result, room, venue);
  // Holds that ran out, and the room kept for this member from the waiting list, make way for this stay.
  add(result, "$nights: [Date!]!, $now: Timestamp!", "stale: stayNightClaim_deleteMany(where: { roomKey: { eq: $room }, date: { in: $nights }, heldUntil: { le: $now } })", { nights, now: new Date(nowMs).toISOString() });
  if (waits.length) {
    add(result, "$waits: [UUID!]!, $waitIds: [String!]!", `offered: stayNightClaim_deleteMany(where: { waitId: { in: $waitIds } })
      waits: stayWait_updateMany(where: { id: { in: $waits } }, data: { status: "booked", openKey: null })`, { waits, waitIds: waits });
  }
  add(result, "$stay: StayBooking_Data!, $claims: [StayNightClaim_Data!]!", "stay: stayBooking_insert(data: $stay)\nclaims: stayNightClaim_insertMany(data: $claims)", {
    stay: {
      id, membershipId: membership.id, customerId: membership.customerId, reference, vipNumber: membership.cardId, venueKey: venue.key, roomKey: room.key, roomName: room.name,
      checkIn: request.checkIn, checkOut: request.checkOut, guests: request.guests, note: note ?? null, nights: plan.nights,
      weekdayPoints: plan.weekdayPoints, weekendPoints: plan.weekendPoints,
      moneyNights: plan.moneyNights, moneyCentavos: plan.moneyCentavos === null ? null : centavosToInt64(plan.moneyCentavos),
      provisional: usesPoints && points.firstStay, status: "requested", cutoffAt: new Date(cutoffDeadline(venue, request.checkIn)).toISOString(), openKey, createdVia: who.actor ? "staff" : "member", createdById: who.actor?.userId ?? null,
    },
    claims: nights.map((date) => ({ roomKey: room.key, unit, date, membershipId: membership.id, bookingId: id, heldUntil: requestHold(request.checkIn) })),
  });
  result.audits.push(stayAudit(BUSINESS_AUDIT_ACTIONS.STAY_REQUESTED, { id, reference, membershipId: membership.id, status: "requested" }, "requested"));
  await save(who.actor, result, alreadyAsked());
  return { id, reference };
});
const alreadyAsked = () => conflict("already_booked", "This stay was already asked for.");

// ---------------------------------------------------------------- changes of one stay

async function openStay(id: string): Promise<{ stay: StayRow; membership: Membership; movements: MovementRow[]; asOf: string }> {
  // The card first: its version covers everything read after it.
  const found = await loadStay(id);
  if (!found) throw notFound("Stay");
  const membership = await loadMembership(found.membershipId);
  const [stay, movements] = await Promise.all([loadStay(id), loadMovements(found.membershipId)]);
  if (!membership || !stay) throw notFound("Stay");
  return { stay, membership, movements, asOf: today() };
}

const wrongStatus = () => conflict("already_decided", "This stay was already changed. Reload the page.");

/** Moves the stay from the status that was read to the next one, once. */
function moveStay(target: Draft, stay: StayRow, definitions: string, data: string, variables: Record<string, unknown>): void {
  add(target, ["$stayId: UUID!, $stayVersion: Int!, $stayStatus: String!", definitions].filter(Boolean).join(", "),
    `stay: stayBooking_updateMany(where: { id: { eq: $stayId }, version: { eq: $stayVersion }, status: { eq: $stayStatus } }, data: { ${data}, version_update: { inc: 1 } }) ${ONE}`,
    { stayId: stay.id, stayVersion: stay.version, stayStatus: stay.status, ...variables });
}
const freeRoom = (target: Draft, stay: StayRow) => add(target, "$claimOf: String!", "claims: stayNightClaim_deleteMany(where: { bookingId: { eq: $claimOf } })", { claimOf: stay.id });
const keepRoom = (target: Draft, stay: StayRow) => add(target, "$claimOf: String!", "claims: stayNightClaim_updateMany(where: { bookingId: { eq: $claimOf } }, data: { heldUntil: null })", { claimOf: stay.id });

function reservePoints(target: Draft, membership: Membership, stay: StayRow, parts: ReadonlyArray<Pick<StayMovement, "tranche" | "bucket" | "points">>, actor: Actor): void {
  if (parts.length) add(target, "$reserves: [StayPointsMovement_Data!]!", "reserves: stayPointsMovement_insertMany(data: $reserves)", { reserves: parts.map((part) => movementData(membership, stay, { ...part, type: "reserve" }, null, actor.userId)) });
}

const need = (stay: StayRow): Record<PointsBucket, number> => ({ weekday: stay.weekdayPoints, weekend: stay.weekendPoints });
const usesPoints = (stay: StayRow) => stay.weekdayPoints + stay.weekendPoints > 0;

/** Staff accept: the points are reserved, and the stay is confirmed or waits for its money part. Points need two people: one asks, another accepts. */
export const acceptStay = (actor: Actor, id: string, staffPrice?: number, reason = ""): Promise<void> => retrying(async () => {
  const { stay, membership, asOf } = await openStay(id);
  if (stayStatus(stay, asOf) !== "requested") throw wrongStatus();
  if (usesPoints(stay)) assertSecondPerson(actor, stay.createdById ?? "", reason);
  if (!usableCard(membership, asOf) || membership.customerId !== stay.customerId) throw cardStopped();
  // The place may have closed after the member asked.
  const place = findRoom(await loadBookingSetup(), stay.roomKey);
  if (!place || placeClosed(place.venue, nightsOfStay(stay.checkIn, stay.checkOut))) throw closedNow();
  const contract = (await loadContract(membership.contractId))!.contract;
  let provisional = stay.provisional;
  let parts: ReturnType<typeof allocatePoints> = [];
  if (usesPoints(stay)) {
    // Saves the gifts that already arrived, so the reservation never rests on a gift the database does not hold yet.
    const ledger = await ledgerOf(actor, membership, contract, asOf);
    if (!ledger) throw shortOfPoints();
    // A first gift that late payments hold back or took away cannot be planned with.
    provisional = stay.provisional && !ledger.padDate && ledger.tranches[0]?.status === "unreleased" && !ledger.balances.spendableWeekday && !ledger.balances.spendableWeekend;
    if (!provisional) parts = allocatePoints(ledger, await movementOf(membership.id), need(stay));
    if (!parts) throw shortOfPoints();
  }
  // The place's own price stands. Staff give one only when the member was told that staff will.
  const price = stay.moneyNights === 0 ? 0 : stay.moneyCentavos ?? staffPrice ?? null;
  if (price === null || !Number.isSafeInteger(price) || (stay.moneyNights > 0 && price <= 0)) throw invalid("Enter the price of the nights paid with money.", { moneyCentavos: "Enter the price." });
  const status = stay.moneyNights > 0 ? "pending_payment" : "confirmed";
  const result = draft();
  guardCard(result, membership, { usable: true });
  guardRoom(result, place.room, place.venue);
  moveStay(result, stay, "$next: String!, $price: Int64!, $first: Boolean!, $by: String!", "status: $next, moneyCentavos: $price, provisional: $first, decidedById: $by, decidedAt_expr: \"request.time\"", { next: status, price: centavosToInt64(price), first: provisional, by: actor.userId });
  reservePoints(result, membership, stay, parts, actor);
  if (status === "confirmed") keepRoom(result, stay);
  result.audits.push(stayAudit(status === "confirmed" ? BUSINESS_AUDIT_ACTIONS.STAY_CONFIRMED : BUSINESS_AUDIT_ACTIONS.STAY_PAYMENT_NEEDED, stay, status, reason.trim() || undefined));
  await save(actor, result);
});
export const closedNow = () => conflict("place_closed", "This place is closed on that day now. Decline the request, or open the place first.");
const shortOfPoints = () => conflict("points_short", "The card does not have enough points for this stay now.");

export const declineStay = (actor: Actor, id: string, reason: string): Promise<void> => retrying(async () => {
  const { stay, membership, asOf } = await openStay(id);
  if (stayStatus(stay, asOf) !== "requested") throw wrongStatus();
  const result = draft();
  guardCard(result, membership, { usable: false });
  moveStay(result, stay, "$reason: String!, $by: String!", 'status: "declined", openKey: null, endedBy: "afhomes", endReason: $reason, decidedById: $by, decidedAt_expr: "request.time"', { reason, by: actor.userId });
  freeRoom(result, stay);
  result.audits.push(stayAudit(BUSINESS_AUDIT_ACTIONS.STAY_DECLINED, stay, "declined", reason));
  await save(actor, result);
});

/** An accepted stay whose arrival day ended before Finance approved its money. */
export const paymentLate = (stay: Pick<StayRow, "status" | "checkIn">, asOf: string): boolean => stay.status === "pending_payment" && stayStatus(stay, asOf) === "lapsed";

/**
 * Finance approved the receipt of the money part; only then is the stay confirmed (doc 10 section 9.3). When the arrival day has
 * already ended, the stay does not come back: the receipt is recorded, and the money waits to be settled with the member.
 */
export const approveStayPayment = (actor: Actor, id: string, reference: string): Promise<void> => retrying(async (attempt) => {
  const { stay, membership, movements, asOf } = await openStay(id);
  const late = paymentLate(stay, asOf);
  if (!late && stayStatus(stay, asOf) !== "pending_payment") throw wrongStatus();
  // One receipt number is used once in the whole system (doc 07 section 9.2).
  const used = conflict("duplicate_number", "This receipt number is already used by another payment.");
  if (await paperNumberTaken(reference)) throw used;
  const result = draft();
  guardCard(result, membership, { usable: false });
  add(result, PAPER_CLAIM_DEFINITION, PAPER_CLAIM_FIELD, { claim: paperNumberClaim(reference, asOf, attempt - 1).data });
  if (late) {
    const reason = "Paid after the arrival day";
    moveStay(result, stay, "$receipt: String!, $by: String!, $reason: String!", 'status: "cancelled", openKey: null, endedBy: "afhomes", endReason: $reason, decidedAt_expr: "request.time", moneyReference: $receipt, moneyApprovedById: $by', { receipt: reference, by: actor.userId, reason });
    closePoints(result, membership, [stay], movements, "return", reason, actor.userId);
    freeRoom(result, stay);
    result.audits.push(stayAudit(BUSINESS_AUDIT_ACTIONS.STAY_PAYMENT_APPROVED, stay, "cancelled", `Receipt ${reference}. ${reason}`));
    return save(actor, result, used);
  }
  moveStay(result, stay, "$receipt: String!, $by: String!", 'status: "confirmed", decidedAt_expr: "request.time", moneyReference: $receipt, moneyApprovedById: $by', { receipt: reference, by: actor.userId });
  keepRoom(result, stay);
  result.audits.push(stayAudit(BUSINESS_AUDIT_ACTIONS.STAY_PAYMENT_APPROVED, stay, "confirmed", `Receipt ${reference}`));
  await save(actor, result, used);
});

/** Finance settled with the member what was paid for a stay that ended. */
export const settleStayMoney = (actor: Actor, id: string, note: string): Promise<void> => retrying(async () => {
  const { stay, membership } = await openStay(id);
  if (!moneyToSettle(stay)) throw wrongStatus();
  const result = draft();
  guardCard(result, membership, { usable: false });
  moveStay(result, stay, "$note: String!, $settled: Timestamp!", "moneySettledAt: $settled, moneySettledNote: $note", { note, settled: nowIso() });
  result.audits.push(stayAudit(BUSINESS_AUDIT_ACTIONS.STAY_MONEY_SETTLED, stay, "settled", note));
  await save(actor, result);
});
export const moneyToSettle = (stay: Pick<StayRow, "moneyReference" | "moneySettledAt" | "status">): boolean =>
  Boolean(stay.moneyReference) && !stay.moneySettledAt && ["cancelled", "late_cancelled", "no_show", "transfer_cancelled"].includes(stay.status);

/**
 * Cancels a stay. The member's own late cancellation loses the reserved points; when AFhomes cancels, they always go back.
 * `expected` is what the person saw before the tap: if the free time ended meanwhile, nothing is cancelled and they are asked again.
 */
export const cancelStay = (who: { actor: Actor | null; customerId?: string; canUndoCheckIn?: boolean }, id: string, input: { by: "member" | "afhomes"; reason: string | null; expected: "free" | "late" }): Promise<void> => retrying(async () => {
  const { stay, membership, movements, asOf } = await openStay(id);
  if (who.customerId && (stay.customerId !== who.customerId || membership.customerId !== who.customerId)) throw notFound("Stay");
  const status = stayStatus(stay, asOf);
  const byAfhomes = input.by === "afhomes";
  const outcome = byAfhomes ? (["requested", "pending_payment", "confirmed"].includes(status) || (status === "checked_in" && who.canUndoCheckIn) ? "free" : null) : cancelOutcome(stay, asOf, Date.now());
  if (!outcome) throw wrongStatus();
  if (outcome !== input.expected) throw conflict("outcome_changed", outcome === "late" ? "The time to cancel for free is over. The points of this stay will not come back." : "This stay can now be cancelled for free.");
  // After a transfer nothing goes back to the former holder's stay (doc 10 section 12).
  const lost = outcome === "late" || membership.customerId !== stay.customerId;
  const next = outcome === "late" ? "late_cancelled" : "cancelled";
  const result = draft();
  guardCard(result, membership, { usable: false });
  moveStay(result, stay, "$next: String!, $endedBy: String!, $reason: String, $by: String", "status: $next, openKey: null, endedBy: $endedBy, endReason: $reason, decidedById: $by, decidedAt_expr: \"request.time\"", { next, endedBy: input.by, reason: input.reason, by: who.actor?.userId ?? null });
  closePoints(result, membership, [stay], movements, lost ? "forfeit" : "return", input.reason ?? "Cancelled by the member", who.actor?.userId ?? null);
  if (!lost) await keepForNewCard(result, who.actor, membership, stay, movements.filter((row) => row.bookingId === stay.id && row.type === "reserve"));
  freeRoom(result, stay);
  result.audits.push(stayAudit(outcome === "late" ? BUSINESS_AUDIT_ACTIONS.STAY_CANCELLED_LATE : BUSINESS_AUDIT_ACTIONS.STAY_CANCELLED, stay, next, input.reason ?? undefined));
  await save(who.actor, result);
});

async function keepForNewCard(target: Draft, actor: Actor | null, membership: Membership, stay: StayRow, returned: readonly MovementRow[]): Promise<void> {
  const held = await holdReturned(actor, membership, returned, `Returned from ${stay.reference}`);
  if (!held) return;
  add(target, held.definition, held.field, held.variables);
  target.audits.push(...held.audits);
}

/**
 * The guest is here and staff checked the ID. A first stay with points sets the Points Activation Date today; its gift, the
 * reservation and the check-in are saved together, or nothing is (doc 10 section 11).
 */
export const checkInStay = (actor: Actor, id: string, holder: "primary" | "supplementary"): Promise<void> => retrying(async () => {
  const { stay, membership, asOf } = await openStay(id);
  if (stay.status !== "confirmed") throw wrongStatus();
  if (asOf < stay.checkIn) throw conflict("too_early", "The stay has not started yet.");
  if (asOf > stay.checkOut) throw conflict("too_late", "The stay is over. Record a no-show, or cancel it.");
  if (!usableCard(membership, asOf) || membership.customerId !== stay.customerId) throw cardStopped();
  const { contract, facts, ledger: before } = await cardFacts(membership.id);
  if (holder === "supplementary" && !contract?.benefits?.supplementaryHolders) throw invalid("This card has no extra cardholder.", { holder: "This card has no extra cardholder." });
  const setsDate = usesPoints(stay) && Boolean(before) && !before!.padDate;
  const ledger = setsDate ? computeLedger(membership, contract!, facts, asOf, asOf) : before;
  const result = draft();
  guardCard(result, membership, { usable: true, ...(setsDate ? { firstStayOn: asOf } : {}) });
  if (stay.provisional) {
    const parts = ledger && allocatePoints(ledger, addMovements(bookingMovement(facts.movements, asOf), facts.movement), need(stay));
    if (!parts) throw conflict("first_stay_short", "The points of this first stay are not ready. The yearly goal needs more approved spending. Nothing was saved.");
    reservePoints(result, membership, stay, parts, actor);
  }
  if (ledger && (setsDate || stay.provisional)) {
    const gifts = entryWrites(membership, unsavedEntries(ledger, facts.persisted));
    if (gifts.fields.length) {
      add(result, gifts.definitions.join(", "), gifts.fields.join("\n"), gifts.variables);
      result.audits.push(...gifts.audits);
    }
  }
  moveStay(result, stay, "$holder: String!", 'status: "checked_in", provisional: false, holder: $holder', { holder });
  result.audits.push(stayAudit(BUSINESS_AUDIT_ACTIONS.STAY_CHECKED_IN, stay, "checked_in"));
  if (setsDate) result.audits.push({ action: BUSINESS_AUDIT_ACTIONS.POINTS_ACTIVATION_FIRST_STAY, entityType: "membership", entityId: membership.id, details: { module: "stay-points", displayReference: membership.cardId, newValue: asOf, reason: stay.reference, relatedRecordIds: [stay.id] } });
  await save(actor, result);
});

/** The guest left. Nights count from the booked arrival, so a missed first night is used; the points of later nights go back, never as money. It works even when the card ended on the departure day. */
export const completeStay = (actor: Actor, id: string, nightsStayed: number): Promise<void> => retrying(async () => {
  const { stay, membership, movements, asOf } = await openStay(id);
  if (stay.status !== "checked_in") throw wrongStatus();
  if (asOf <= stay.checkIn) throw conflict("too_early", "The stay can be completed from the day after arrival.");
  const past = stay.nights.filter((night) => night.date < asOf).length;
  if (nightsStayed < 1 || nightsStayed > past) throw invalid(`Enter the nights used, from 1 to ${past}.`, { nightsStayed: "Check the nights." });
  const nights = stay.nights.slice(0, nightsStayed);
  const used = (bucket: PointsBucket) => nights.reduce((sum, night) => sum + (night.bucket === bucket ? night.points : 0), 0);
  const early = nights.length < stay.nights.length ? `Left after ${nights.length} of ${stay.nights.length} nights` : undefined;
  const result = draft();
  guardCard(result, membership, { usable: false });
  moveStay(result, stay, "$nights: Any!, $usedWeekday: Int!, $usedWeekend: Int!, $early: String", 'status: "completed", openKey: null, nights: $nights, weekdayPoints: $usedWeekday, weekendPoints: $usedWeekend, endReason: $early',
    { nights, usedWeekday: used("weekday"), usedWeekend: used("weekend"), early: early ?? null });
  // After a transfer nothing goes back: the next holder never gets the former holder's points (doc 10 section 12).
  const lost = membership.customerId !== stay.customerId;
  const parts = splitUsed(stay.nights, nightsStayed, movements.filter((row) => row.bookingId === stay.id)).map((part): MovementRow => (lost && part.type === "return" ? { ...part, type: "forfeit" } : part));
  await keepForNewCard(result, actor, membership, stay, parts.filter((part) => part.type === "return"));
  if (parts.length) add(result, "$moves: [StayPointsMovement_Data!]!", "moves: stayPointsMovement_insertMany(data: $moves)", { moves: parts.map((part) => movementData(membership, stay, part, early ?? null, actor.userId)) });
  // An early departure frees the nights that are left.
  freeRoom(result, stay);
  result.audits.push(stayAudit(BUSINESS_AUDIT_ACTIONS.STAY_COMPLETED, stay, "completed", early));
  await save(actor, result);
});

/** Only staff record a missed stay; a date that passed is never enough (doc 10 section 10). */
export const recordNoShow = (actor: Actor, id: string, reason: string): Promise<void> => retrying(async () => {
  const { stay, membership, movements, asOf } = await openStay(id);
  if (stay.status !== "confirmed") throw wrongStatus();
  if (asOf <= stay.checkIn) throw conflict("too_early", "A missed stay can be recorded from the day after arrival.");
  const result = draft();
  guardCard(result, membership, { usable: false });
  moveStay(result, stay, "$reason: String!, $by: String!", 'status: "no_show", openKey: null, endReason: $reason, decidedById: $by', { reason, by: actor.userId });
  closePoints(result, membership, [stay], movements, "forfeit", reason, actor.userId);
  freeRoom(result, stay);
  result.audits.push(stayAudit(BUSINESS_AUDIT_ACTIONS.STAY_NO_SHOW, stay, "no_show", reason));
  await save(actor, result);
});
