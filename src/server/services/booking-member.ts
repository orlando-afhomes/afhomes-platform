import "server-only";
import { bookingWindow, cancelOutcome, freeUnit, MAX_OPEN_STAYS, OPEN_STAYS, plannablePoints, stayStatus, tableStatus, waitStatus } from "@/modules/booking/rules";
import type { MemberBookings, MemberStay, StayRequest, StayRow, TableRequest, VenueKey } from "@/modules/booking/types";
import { portalNotice } from "@/modules/customer-portal/access";
import { nightsOfStay } from "@/modules/redemption/rules";
import { addDaysToDate, addMonthsToDate } from "@/shared/lib/dates";
import type { PortalSession } from "@/server/auth/portal-session";
import { loadBookingSetup, loadCardBookings, loadNightClaims, takenUnits } from "@/server/repositories/booking";
import { loadMembershipRecord } from "@/server/repositories/records";
import { quotaKey } from "@/server/security/client-identity";
import { cancelStay, requestStay } from "@/server/services/booking-stays";
import { cancelTable, requestTable, tableStart } from "@/server/services/booking-tables";
import { joinWaitingList, leaveWaitingList } from "@/server/services/booking-waits";
import { roomName } from "@/server/services/booking-write";
import { today } from "@/server/services/common";
import { computeLedger } from "@/server/services/stay-ledger";
import { consumeMemberQuota } from "@/server/services/verify-quota";

function memberStay(stay: StayRow, asOf: string, nowMs: number): MemberStay {
  const { id, reference, venueKey, roomKey, roomName: name, checkIn, checkOut, guests, note, nights, weekdayPoints, weekendPoints, moneyNights, moneyCentavos, provisional, cutoffAt, createdAt } = stay;
  return {
    id, reference, venueKey, roomKey, roomName: name, checkIn, checkOut, guests, note, nights, weekdayPoints, weekendPoints, moneyNights, moneyCentavos, provisional, cutoffAt, createdAt,
    status: stayStatus(stay, asOf), moneyPaid: Boolean(stay.moneyReference), endedByStaff: stay.endedBy === "afhomes", cancel: cancelOutcome(stay, asOf, nowMs),
  };
}

/** Everything the booking screens show. One round of reads; it never writes. */
export async function loadMemberBookings(session: PortalSession): Promise<MemberBookings> {
  const { membership, customerId } = session;
  const asOf = today();
  const nowMs = Date.now();
  const window = bookingWindow(asOf, membership.validityEndDate);
  const [record, setup, bookings, claims] = await Promise.all([
    loadMembershipRecord(membership.id, membership.productCode), loadBookingSetup(), loadCardBookings(membership.id),
    loadNightClaims(addDaysToDate(asOf, 1)!, addMonthsToDate(asOf, 1)!, nowMs),
  ]);
  const ledger = record.contract ? computeLedger(membership, record.contract, record, asOf) : null;
  const points = plannablePoints({ ledger, stays: bookings.stays, contract: record.contract, asOf });
  // After a transfer the card's older bookings belong to the former holder.
  const stays = bookings.stays.filter((stay) => stay.customerId === customerId);
  const openStays = stays.filter((stay) => OPEN_STAYS.includes(stayStatus(stay, asOf)));
  const opened = new Set(setup.venues.filter((venue) => venue.open).map((venue) => venue.key));
  const nights = window ? nightsOfStay(window.from, window.to) : [];
  const stopped = Boolean(portalNotice(membership, asOf) || membership.cardState?.stopped) || membership.status !== "active" || !membership.cardClaimDate;
  return {
    blocked: stopped || !window ? "card" : openStays.length >= MAX_OPEN_STAYS ? "limit_stays" : null,
    window,
    venues: setup.venues.map(({ key, kind, name, open, closedDates, closedWeekdays, cutoffHours, checkInTime, tableTimes }) => ({ key, kind, name, open, closedDates: closedDates.filter((date) => date >= asOf), closedWeekdays, cutoffHours, checkInTime, tableTimes })),
    rooms: setup.rooms.filter((room) => room.units > 0 && opened.has(room.venueKey)).map((room) => {
      const taken = takenUnits(claims, room.key, membership.id);
      return {
        key: room.key, venueKey: room.venueKey, name: room.name, maxGuests: room.maxGuests, prices: room.prices, fullNights: nights.filter((night) => freeUnit(room.units, [night], taken) === null),
      };
    }),
    discountPercent: record.contract?.benefits?.vipDiscountPercent ?? 0,
    holidays: setup.holidays.filter((item) => window && item.date >= asOf && item.date <= window.to).map(({ date, name }) => ({ date, name })),
    points: { weekday: points.weekday, weekend: points.weekend, firstStay: points.firstStay },
    firstStayNeedsCentavos: points.needsCentavos,
    stays: stays.map((stay) => memberStay(stay, asOf, nowMs)).sort((a, b) => a.checkIn.localeCompare(b.checkIn) || a.id.localeCompare(b.id)),
    tables: bookings.tables.filter((table) => table.customerId === customerId).map((table) => {
      const status = tableStatus(table, asOf);
      const { id, reference, venueKey, date, time, people, occasion, note, createdAt } = table;
      return { id, reference, venueKey, date, time, people, occasion, note, createdAt, status, canCancel: (status === "requested" || status === "confirmed") && nowMs < tableStart(table) };
    }).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)),
    waits: bookings.waits.flatMap((wait) => {
      const status = waitStatus(wait, asOf, nowMs);
      if (wait.customerId !== customerId || (status !== "waiting" && status !== "offered")) return [];
      return [{ id: wait.id, roomKey: wait.roomKey, roomName: roomName(wait.roomKey), venueKey: setup.rooms.find((room) => room.key === wait.roomKey)?.venueKey ?? "hotel", date: wait.date, status, offeredUntil: wait.offeredUntil }];
    }).sort((a, b) => a.date.localeCompare(b.date)),
  };
}

/** The places where the app takes requests now: open, with a room to give or a table time to choose. */
export async function bookablePlaces(): Promise<VenueKey[]> {
  const { venues, rooms } = await loadBookingSetup();
  return venues.filter((venue) => venue.open && (venue.kind === "tables" ? venue.tableTimes.length > 0 : rooms.some((room) => room.venueKey === venue.key && room.units > 0))).map((venue) => venue.key);
}

const spend = (session: PortalSession) => consumeMemberQuota("member-booking", quotaKey("d", session.accessId, "member-booking:"), null);
const requester = (session: PortalSession) => ({ actor: null, membershipId: session.membership.id, customerId: session.customerId });

export async function memberRequestStay(session: PortalSession, input: StayRequest) {
  await spend(session);
  return requestStay(requester(session), input);
}
export async function memberRequestTable(session: PortalSession, input: TableRequest) {
  await spend(session);
  return requestTable(requester(session), input);
}
/** Cancelling is never held back by the limit: a member must always be able to give a room back in time. */
export const memberCancelStay = (session: PortalSession, id: string, expected: "free" | "late") => cancelStay(requester(session), id, { by: "member", reason: null, expected });
export const memberCancelTable = (session: PortalSession, id: string) => cancelTable(requester(session), id);
export async function memberJoinWait(session: PortalSession, input: { roomKey: string; date: string }) {
  await spend(session);
  return joinWaitingList({ membershipId: session.membership.id, customerId: session.customerId }, input);
}
export const memberLeaveWait = (session: PortalSession, id: string) => leaveWaitingList(requester(session), id);
