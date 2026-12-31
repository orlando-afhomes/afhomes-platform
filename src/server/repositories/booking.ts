import "server-only";
import { mergeSetup, type SavedHoliday } from "@/modules/booking/catalog";
import type { BookingSetup, PublishedHotel, StayNight, StayRow, TableRow, VenueKey, WaitRow } from "@/modules/booking/types";
import { dbRead, listAll } from "@/server/db";
import { int64ToCentavos } from "@/server/money";

type Ref = { id: string };
/** Setup lists and the claims of one booking month are far below this; a full page would mean the limit must grow. */
const LIMIT = 1000;

type VenueDbRow = { key: string; status: string; closedDates: string[] | null; cutoffHours: number; checkInTime: string; closedWeekdays: number[] | null; tableTimes: string[] | null; tableSeats: number; tableSequence: number; version: number };
type RoomDbRow = { key: string; units: number; maxGuests: number; version: number };

/** The places, rooms and holidays, the prices and holidays of VIP Settings, and the counter that every table booking of a restaurant moves. */
export async function loadBookingSetup(): Promise<BookingSetup & { tableSequence: Record<string, number> }> {
  const { bookingVenues, bookingRooms, bookingHolidays, vipRecords } = await dbRead<{ bookingVenues: VenueDbRow[]; bookingRooms: RoomDbRow[]; bookingHolidays: SavedHoliday[]; vipRecords: Array<{ data: PublishedHotel }> }>(`query {
    bookingVenues(limit: ${LIMIT}) { key status closedDates cutoffHours checkInTime closedWeekdays tableTimes tableSeats tableSequence version }
    bookingRooms(limit: ${LIMIT}) { key units maxGuests version }
    bookingHolidays(limit: ${LIMIT}) { date name removed }
    vipRecords(where: { key: { eq: "setting:hotel" } }, limit: 1) { data }
  }`);
  const setup = mergeSetup(
    bookingVenues.map(({ key, status, closedDates, closedWeekdays, tableTimes, cutoffHours, checkInTime, tableSeats, version }) => ({
      key: key as VenueKey, open: status === "open", closedDates: closedDates ?? [], closedWeekdays: closedWeekdays ?? [], tableTimes: tableTimes ?? [], cutoffHours, checkInTime, tableSeats, version,
    })),
    bookingRooms,
    bookingHolidays,
    vipRecords[0]?.data ?? null,
  );
  return { ...setup, tableSequence: Object.fromEntries(bookingVenues.map((row) => [row.key, row.tableSequence])) };
}

/** Every holiday, from Bookings and from VIP Settings: weekend points, and the weekend entrance fee. */
export const loadHolidayDates = async (): Promise<string[]> => (await loadBookingSetup()).holidays.map((item) => item.date);

type StayDbRow = Omit<StayRow, "membershipId" | "customerId" | "moneyCentavos" | "nights" | "status" | "venueKey"> & { membership: Ref; customer: Ref; moneyCentavos: string | null; nights: unknown; status: string; venueKey: string };
export const STAY_FIELDS = "id reference vipNumber venueKey roomKey roomName checkIn checkOut guests note nights weekdayPoints weekendPoints moneyNights moneyCentavos moneyReference moneySettledAt provisional status cutoffAt endedBy endReason decidedAt holder createdVia createdById createdAt version membership { id } customer { id }";
export function toStay({ membership, customer, ...row }: StayDbRow): StayRow {
  return {
    ...row, membershipId: membership.id, customerId: customer.id, venueKey: row.venueKey as VenueKey, status: row.status as StayRow["status"],
    nights: row.nights as StayNight[], moneyCentavos: row.moneyCentavos === null ? null : int64ToCentavos(row.moneyCentavos),
  };
}

type TableDbRow = Omit<TableRow, "membershipId" | "customerId" | "status" | "venueKey"> & { membership: Ref; customer: Ref; status: string; venueKey: string };
export const TABLE_FIELDS = "id reference venueKey date time people occasion note status endReason decidedById decidedAt createdAt version membership { id } customer { id }";
export function toTable({ membership, customer, ...row }: TableDbRow): TableRow {
  return { ...row, membershipId: membership.id, customerId: customer.id, venueKey: row.venueKey as VenueKey, status: row.status as TableRow["status"] };
}

type WaitDbRow = Omit<WaitRow, "membershipId" | "customerId" | "status"> & { membership: Ref; customer: Ref; status: string };
export const WAIT_FIELDS = "id roomKey date status offeredUntil offeredAt createdAt membership { id } customer { id }";
export function toWait({ membership, customer, ...row }: WaitDbRow): WaitRow {
  return { ...row, membershipId: membership.id, customerId: customer.id, status: row.status as WaitRow["status"] };
}

/**
 * The bookings of one card that can still matter: everything still open, and the newest ended ones for the member's list.
 * All of it in one read.
 */
export async function loadCardBookings(membershipId: string): Promise<{ stays: StayRow[]; tables: TableRow[]; waits: WaitRow[] }> {
  const card = "membership: { id: { eq: $m } }";
  const newest = "orderBy: [{ createdAt: DESC }]";
  const result = await dbRead<{ openStays: StayDbRow[]; endedStays: StayDbRow[]; openTables: TableDbRow[]; endedTables: TableDbRow[]; stayWaits: WaitDbRow[] }>(`query($m: UUID!) {
    openStays: stayBookings(where: { ${card}, status: { in: ["requested", "pending_payment", "confirmed", "checked_in"] } }, ${newest}, limit: ${LIMIT}) { ${STAY_FIELDS} }
    endedStays: stayBookings(where: { ${card}, status: { nin: ["requested", "pending_payment", "confirmed", "checked_in"] } }, ${newest}, limit: 30) { ${STAY_FIELDS} }
    openTables: tableBookings(where: { ${card}, status: { in: ["requested", "confirmed"] } }, ${newest}, limit: ${LIMIT}) { ${TABLE_FIELDS} }
    endedTables: tableBookings(where: { ${card}, status: { nin: ["requested", "confirmed"] } }, ${newest}, limit: 30) { ${TABLE_FIELDS} }
    stayWaits(where: { ${card}, status: { in: ["waiting", "offered"] } }, ${newest}, limit: ${LIMIT}) { ${WAIT_FIELDS} }
  }`, { m: membershipId });
  return { stays: [...result.openStays, ...result.endedStays].map(toStay), tables: [...result.openTables, ...result.endedTables].map(toTable), waits: result.stayWaits.map(toWait) };
}

export type NightClaim = { roomKey: string; unit: number; date: string; bookingId: string | null; waitId: string | null; heldUntil: string | null; membership: Ref };

/** Rooms in use on each night from `from` to before `to`. A hold that ran out counts as free; the next booking removes it. */
export async function loadNightClaims(from: string, to: string, nowMs: number, roomKey?: string): Promise<NightClaim[]> {
  const rows = await listAll<NightClaim>("stayNightClaims", "roomKey unit date bookingId waitId heldUntil membership { id }", {
    where: `{ date: { ge: $from, lt: $to }${roomKey ? ", roomKey: { eq: $room }" : ""} }`, orderBy: "[{ date: ASC }, { roomKey: ASC }, { unit: ASC }]",
    variableDefinitions: `$from: Date!, $to: Date!${roomKey ? ", $room: String!" : ""}`, variables: { from, to, ...(roomKey ? { room: roomKey } : {}) },
  });
  return rows.filter((row) => !row.heldUntil || Date.parse(row.heldUntil) > nowMs);
}

/** The room numbers in use per night, for one room type. `own` leaves out the rooms kept for one card's waiting-list offers. */
export function takenUnits(claims: readonly NightClaim[], roomKey: string, own?: string): Map<string, Set<number>> {
  const taken = new Map<string, Set<number>>();
  for (const claim of claims) {
    if (claim.roomKey !== roomKey || (own && claim.waitId && claim.membership.id === own)) continue;
    const units = taken.get(claim.date) ?? new Set<number>();
    units.add(claim.unit);
    taken.set(claim.date, units);
  }
  return taken;
}

export async function loadStay(id: string): Promise<StayRow | null> {
  const { stayBooking } = await dbRead<{ stayBooking: StayDbRow | null }>(`query($id: UUID!) { stayBooking(id: $id) { ${STAY_FIELDS} } }`, { id });
  return stayBooking ? toStay(stayBooking) : null;
}
export async function loadTable(id: string): Promise<TableRow | null> {
  const { tableBooking } = await dbRead<{ tableBooking: TableDbRow | null }>(`query($id: UUID!) { tableBooking(id: $id) { ${TABLE_FIELDS} } }`, { id });
  return tableBooking ? toTable(tableBooking) : null;
}
export async function loadWait(id: string): Promise<WaitRow | null> {
  const { stayWait } = await dbRead<{ stayWait: WaitDbRow | null }>(`query($id: UUID!) { stayWait(id: $id) { ${WAIT_FIELDS} } }`, { id });
  return stayWait ? toWait(stayWait) : null;
}

/** Everyone waiting for one room type on one night, first asked first. */
export async function loadQueue(roomKey: string, date: string): Promise<Array<WaitRow & { card: { status: string; financialHold: boolean; validityEndDate: string | null } }>> {
  const rows = await listAll<Omit<WaitDbRow, "membership"> & { membership: Ref & { status: string; financialHold: boolean; validityEndDate: string | null } }>("stayWaits", WAIT_FIELDS.replace("membership { id }", "membership { id status financialHold validityEndDate }"), {
    where: '{ roomKey: { eq: $room }, date: { eq: $date }, status: { in: ["waiting", "offered"] } }', orderBy: "[{ createdAt: ASC }, { id: ASC }]",
    variableDefinitions: "$room: String!, $date: Date!", variables: { room: roomKey, date },
  });
  return rows.map((row) => ({ ...toWait(row), card: row.membership }));
}
