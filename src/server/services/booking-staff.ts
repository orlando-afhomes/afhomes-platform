import "server-only";
import { plannablePoints, stayStatus, tableStatus, waitStatus, freeUnit } from "@/modules/booking/rules";
import type { BookingAction, BookingMember, BookingMemberPlan, StaffBookings, StaffHolder, WaitRow } from "@/modules/booking/types";
import { portalNotice } from "@/modules/customer-portal/access";
import type { Membership } from "@/modules/membership/types";
import { hasModuleAction, hasOperationPermission } from "@/modules/identity/permissions";
import { addDaysToDate, addMonthsToDate } from "@/shared/lib/dates";
import { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { requireOperation } from "@/server/auth/authorize";
import { listAll } from "@/server/db";
import { loadBookingSetup, loadNightClaims, STAY_FIELDS, TABLE_FIELDS, takenUnits, toStay, toTable, toWait, WAIT_FIELDS } from "@/server/repositories/booking";
import { tellMember } from "@/server/services/booking-email";
import { acceptStay, approveStayPayment, cancelStay, cardFacts, cardStopped, checkInStay, completeStay, declineStay, moneyToSettle, paymentLate, recordNoShow, requestStay, settleStayMoney, usableCard } from "@/server/services/booking-stays";
import { cancelTable, completeTable, confirmTable, declineTable, missTable, requestTable } from "@/server/services/booking-tables";
import { cardCanWait, leaveWaitingList, offerRoom } from "@/server/services/booking-waits";
import { roomName } from "@/server/services/booking-write";
import { invalid, today } from "@/server/services/common";

/** Ended bookings stay on the staff page this long; the records themselves are kept. */
const KEEP_DAYS = 90;

/** People who book, and people whose role may view the area (Finance checks the money part). */
export function requireBookingView(actor: Actor): void {
  if (!hasOperationPermission(actor.identity, "redemption.book") && !hasModuleAction(actor.identity, "redemption", "view")) throw new ApiError(403, "forbidden", "You do not have permission to do this.");
}

const PEOPLE = "membership { id status financialHold validityEndDate cardId } customer { id displayName profile }";
type People = { membership: { id: string; status: string; financialHold: boolean; validityEndDate: string | null; cardId: string | null }; customer: { id: string; displayName: string; profile: Record<string, unknown> | null } };
const widen = (fields: string) => fields.replace("membership { id } customer { id }", PEOPLE);

export async function listBookings(actor: Actor): Promise<StaffBookings> {
  requireBookingView(actor);
  const asOf = today();
  const nowMs = Date.now();
  const since = { variableDefinitions: "$since: Date!", variables: { since: addDaysToDate(asOf, -KEEP_DAYS)! } };
  const [setup, stayRows, tableRows, waitRows, claims] = await Promise.all([
    loadBookingSetup(),
    listAll<Parameters<typeof toStay>[0] & People>("stayBookings", widen(STAY_FIELDS), { ...since, where: '{ _or: [{ checkOut: { ge: $since } }, { status: { in: ["confirmed", "checked_in"] } }, { moneyReference: { isNull: false }, moneySettledAt: { isNull: true } }] }' }),
    listAll<Parameters<typeof toTable>[0] & People>("tableBookings", widen(TABLE_FIELDS), { ...since, where: '{ _or: [{ date: { ge: $since } }, { status: { eq: "confirmed" } }] }' }),
    listAll<Parameters<typeof toWait>[0] & People>("stayWaits", widen(WAIT_FIELDS), { where: '{ status: { in: ["waiting", "offered"] } }' }),
    loadNightClaims(asOf, addMonthsToDate(asOf, 2)!, nowMs),
  ]);
  const holderOf = ({ membership, customer }: People): StaffHolder => {
    const phone = customer.profile?.mobileNumber;
    return {
      membershipId: membership.id, customerName: customer.displayName, vipNumber: membership.cardId, phone: typeof phone === "string" && phone ? phone : null,
      cardStopped: membership.status === "cancelled" ? "cancelled" : portalNotice(membership as Membership, asOf),
    };
  };
  const venueName = (key: string) => setup.venues.find((venue) => venue.key === key)?.name ?? key;
  const waits = waitRows.map((row) => ({ row, wait: { ...toWait(row), status: waitStatus(toWait(row), asOf, nowMs) } })).filter(({ wait }) => wait.status === "waiting" || wait.status === "offered")
    .sort((a, b) => a.wait.date.localeCompare(b.wait.date) || a.wait.roomKey.localeCompare(b.wait.roomKey) || a.wait.createdAt.localeCompare(b.wait.createdAt) || a.wait.id.localeCompare(b.wait.id));
  const inLine = waits.filter(({ row, wait }) => wait.status === "waiting" && cardCanWait(row.membership, asOf)).map(({ wait }) => wait);
  const placeOf = (wait: WaitRow) => {
    const place = inLine.filter((item) => item.roomKey === wait.roomKey && item.date === wait.date).findIndex((item) => item.id === wait.id);
    return place < 0 ? null : place + 1;
  };
  return {
    setup: { venues: setup.venues, rooms: setup.rooms, holidays: setup.holidays },
    stays: stayRows.map((row) => {
      const stay = toStay(row);
      return { ...stay, status: stayStatus(stay, asOf), card: holderOf(row), venueName: venueName(stay.venueKey), late: nowMs > Date.parse(stay.cutoffAt), moneyToSettle: moneyToSettle(stay), paymentLate: paymentLate(stay, asOf) };
    }),
    tables: tableRows.map((row) => {
      const table = toTable(row);
      return { ...table, status: tableStatus(table, asOf), card: holderOf(row), venueName: venueName(table.venueKey) };
    }),
    waits: waits.map(({ row, wait }) => {
      const room = setup.rooms.find((item) => item.key === wait.roomKey);
      return { ...wait, card: holderOf(row), roomName: roomName(wait.roomKey), venueName: venueName(room?.venueKey ?? ""), place: placeOf(wait), roomFree: Boolean(room) && freeUnit(room!.units, [wait.date], takenUnits(claims, wait.roomKey)) !== null };
    }),
  };
}

/** Cards that can be booked for, for staff who may book but cannot open the membership area. Only the name and card number. */
export async function listBookingMembers(actor: Actor): Promise<BookingMember[]> {
  requireOperation(actor, "redemption.book");
  const asOf = today();
  const rows = await listAll<Pick<Membership, "id" | "status" | "cardId" | "cardClaimDate" | "financialHold" | "validityEndDate"> & { customer: { displayName: string } }>(
    "memberships", "id status cardId cardClaimDate financialHold validityEndDate customer { displayName }", { where: '{ status: { eq: "active" }, cardClaimDate: { isNull: false } }' });
  return rows.filter((row) => usableCard(row as unknown as Membership, asOf)).map((row) => ({ membershipId: row.id, customerName: row.customer.displayName, vipNumber: row.cardId! }))
    .sort((a, b) => a.customerName.localeCompare(b.customerName) || a.vipNumber.localeCompare(b.vipNumber));
}

/** What the New Booking form needs to show the points and price before staff save. The server works them out again on saving. */
export async function bookingMemberPlan(actor: Actor, membershipId: string): Promise<BookingMemberPlan> {
  requireOperation(actor, "redemption.book");
  const { membership, contract, ledger, bookings, asOf } = await cardFacts(membershipId);
  if (!usableCard(membership, asOf)) throw cardStopped();
  const { weekday, weekend, firstStay } = plannablePoints({ ledger, stays: bookings.stays, contract, asOf });
  return { validityEndDate: membership.validityEndDate ?? null, discountPercent: contract?.benefits?.vipDiscountPercent ?? 0, points: { weekday, weekend, firstStay } };
}

/** The receipt number as printed, in capitals and with single spaces. */
function receiptReference(typed: string): string {
  const value = typed.trim().replace(/\s+/g, " ").toUpperCase();
  if (value.length > 40 || !/\d/.test(value)) throw invalid("Enter the number on the receipt.", { reference: "Enter the number on the receipt." });
  return value;
}

/** Every staff action on a booking. */
export async function actOnBooking(actor: Actor, input: BookingAction): Promise<void> {
  // The money part is Finance's step (doc 10 sections 9.3 and 16).
  requireOperation(actor, input.action === "stay-payment" ? "finance.verify" : input.action === "stay-settled" ? "finance.refund" : "redemption.book");
  requireBookingView(actor);
  await runAction(actor, input);
  await tellMember(actor, input);
}

async function runAction(actor: Actor, input: BookingAction): Promise<void> {
  switch (input.action) {
    case "stay-accept": return acceptStay(actor, input.id, input.moneyCentavos, input.reason);
    case "stay-decline": return declineStay(actor, input.id, input.reason);
    case "stay-payment": return approveStayPayment(actor, input.id, receiptReference(input.reference));
    case "stay-settled": return settleStayMoney(actor, input.id, input.note);
    case "stay-cancel": return cancelStay({ actor, canUndoCheckIn: hasOperationPermission(actor.identity, "redemption.configure") }, input.id, input);
    case "stay-check-in": return checkInStay(actor, input.id, input.holder);
    case "stay-complete": return completeStay(actor, input.id, input.nightsStayed);
    case "stay-no-show": return recordNoShow(actor, input.id, input.reason);
    case "table-confirm": return confirmTable(actor, input.id);
    case "table-decline": return declineTable(actor, input.id, input.reason);
    case "table-cancel": return cancelTable({ actor }, input.id, input.reason);
    case "table-came": return completeTable(actor, input.id);
    case "table-missed": return missTable(actor, input.id);
    case "wait-offer": return offerRoom(actor, input.id);
    case "wait-end": return leaveWaitingList({ actor }, input.id);
    case "stay-new": return void (await requestStay({ actor, membershipId: input.membershipId }, input));
    case "table-new": return void (await requestTable({ actor, membershipId: input.membershipId }, input));
  }
}
