import type { NightReason, PointsBucket } from "@/modules/redemption/types";

/** Booking of rooms and restaurant tables (docs/implementation/member-portal, stage 3). Money is integer centavos. */

export const TABLE_OCCASIONS = ["birthday", "anniversary", "family", "business"] as const;
export type TableOccasion = (typeof TABLE_OCCASIONS)[number];

export type VenueKey = "hotel" | "resort" | "alm";

export type BookingVenue = {
  key: VenueKey;
  kind: "rooms" | "tables";
  name: string;
  /** Nothing can be booked until an Administrator opens the place. */
  open: boolean;
  /** Days on which guests cannot arrive, stay or eat. */
  closedDates: string[];
  /** Rooms: hours before check-in until which cancelling is free. */
  cutoffHours: number;
  /** Rooms: Asia/Manila, HH:MM. */
  checkInTime: string;
  /** Tables: weekdays with no service, 0 = Sunday. */
  closedWeekdays: number[];
  /** Tables: the times guests may choose, HH:MM. */
  tableTimes: string[];
  /** Tables: guests who can sit at one time. */
  tableSeats: number;
  /** 0 until the place is saved for the first time. */
  version: number;
};

export type RoomPrice = { priceCentavos: number; from: string };
/** The part of VIP Settings that both booking desks share. */
export type PublishedHotel = { rooms: (RoomPrice & { name: string; units?: number })[]; holidays: string[] };

export type BookingRoom = {
  key: string;
  venueKey: VenueKey;
  name: string;
  /** Rooms of this type; 0 hides the type from members. */
  units: number;
  maxGuests: number;
  /** Published prices of one night, from VIP Settings. Empty: staff give the price, and points cannot pay. */
  prices: RoomPrice[];
  version: number;
};

export type BookingHoliday = { date: string; name: string; /** Added by an Administrator, not part of the adopted list. */ added: boolean };
export type BookingSetup = { venues: BookingVenue[]; rooms: BookingRoom[]; holidays: BookingHoliday[] };

export type StayStatus =
  | "requested" | "pending_payment" | "confirmed" | "checked_in" | "completed"
  | "cancelled" | "late_cancelled" | "no_show" | "declined" | "lapsed" | "transfer_cancelled";
export type TableStatus = "requested" | "confirmed" | "completed" | "missed" | "cancelled" | "declined" | "lapsed";

/** One night. Points and money may both pay for it (doc 10, 2026-12-27, item 3). The money is null while it has no price. */
export type StayNight = { date: string; reason: NightReason; bucket: PointsBucket; points: number; cashCentavos: number | null };

export type StayPlan = {
  nights: StayNight[];
  weekdayPoints: number;
  weekendPoints: number;
  /** Nights with a money part. */
  moneyNights: number;
  /** After the card discount, which a stay that also uses points does not have. Null when the room has no published price, 0 when points pay everything. */
  moneyCentavos: number | null;
};

export type StayRow = {
  id: string;
  reference: string;
  membershipId: string;
  customerId: string;
  vipNumber: string;
  venueKey: VenueKey;
  roomKey: string;
  roomName: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  note: string | null;
  nights: StayNight[];
  weekdayPoints: number;
  weekendPoints: number;
  moneyNights: number;
  moneyCentavos: number | null;
  moneyReference: string | null;
  moneySettledAt: string | null;
  /** The first gift has not arrived: the room is kept, and the points are taken at check-in (doc 10 section 11 item 4). */
  provisional: boolean;
  status: StayStatus;
  cutoffAt: string;
  endedBy: "member" | "afhomes" | null;
  endReason: string | null;
  /** When AFhomes answered, or when either side cancelled. */
  decidedAt: string | null;
  /** Who stayed, recorded at check-in (doc 10 section 14). */
  holder: "primary" | "supplementary" | null;
  createdVia: "member" | "staff";
  /** The staff member who asked for it; null when the member did. */
  createdById: string | null;
  createdAt: string;
  version: number;
};

export type StayMovement = { bookingId: string; tranche: number; bucket: PointsBucket; type: "reserve" | "return" | "consume" | "forfeit"; points: number; date: string };
export type MovementRow = StayMovement & { booking: Pick<StayRow, "status" | "checkIn" | "checkOut" | "roomName" | "reference" | "customerId"> };

export type TableRow = {
  id: string; reference: string; membershipId: string; customerId: string; venueKey: VenueKey; date: string; time: string; people: number;
  occasion: TableOccasion | null; note: string | null; status: TableStatus; endReason: string | null; createdAt: string; version: number;
  /** The staff member who answered or cancelled; null when the member cancelled. */
  decidedById: string | null; decidedAt: string | null;
};

export type WaitStatus = "waiting" | "offered" | "booked" | "ended";
export type WaitRow = { id: string; membershipId: string; customerId: string; roomKey: string; date: string; status: WaitStatus; offeredUntil: string | null; offeredAt: string | null; createdAt: string };

// ---------------------------------------------------------------- what a member sees

export type MemberRoom = {
  key: string; venueKey: VenueKey; name: string; maxGuests: number;
  /** Published prices of one night, before the card discount. Empty: staff give the price, and points cannot pay. */
  prices: RoomPrice[];
  /** Nights inside the window that no room of this type is free, except nights kept for this member. */
  fullNights: string[];
};
export type MemberVenue = {
  key: VenueKey; kind: "rooms" | "tables"; name: string; open: boolean; closedDates: string[]; closedWeekdays: number[];
  cutoffHours: number; checkInTime: string; tableTimes: string[];
};
export type MemberStay = Pick<StayRow, "id" | "reference" | "venueKey" | "roomKey" | "roomName" | "checkIn" | "checkOut" | "guests" | "note" | "nights" | "weekdayPoints" | "weekendPoints" | "moneyNights" | "moneyCentavos" | "provisional" | "status" | "cutoffAt" | "createdAt"> & {
  moneyPaid: boolean;
  /** AFhomes ended it, not the member. */
  endedByStaff: boolean;
  /** free: nothing is lost. late: the reserved points are lost. null: it can no longer be cancelled in the app. */
  cancel: "free" | "late" | null;
};
export type MemberTable = Pick<TableRow, "id" | "reference" | "venueKey" | "date" | "time" | "people" | "occasion" | "note" | "status" | "createdAt"> & { canCancel: boolean };
export type MemberWait = { id: string; roomKey: string; roomName: string; venueKey: VenueKey; date: string; status: "waiting" | "offered"; offeredUntil: string | null };

/** The first day that can be booked, the last possible departure day, and the last day the card itself can be used. */
export type BookingWindow = { from: string; to: string; lastDay: string };
export type MemberBookings = {
  /** Why nothing new can be booked; null when it can. */
  blocked: "card" | "limit_stays" | null;
  window: BookingWindow | null;
  venues: MemberVenue[];
  rooms: MemberRoom[];
  /** The card discount, for a stay paid fully with money. */
  discountPercent: number;
  holidays: Array<{ date: string; name: string }>;
  /** Points that can still be planned: unused points less those of requests staff have not answered. */
  points: { weekday: number; weekend: number; /** The first gift has not arrived yet; these points come at check-in. */ firstStay: boolean };
  /** For a first stay: approved spending still needed before arrival, 0 when reached. Null when it does not apply. */
  firstStayNeedsCentavos: number | null;
  stays: MemberStay[];
  tables: MemberTable[];
  waits: MemberWait[];
};

export type StayRequest = { roomKey: string; checkIn: string; checkOut: string; guests: number; usePoints: boolean; note?: string; /** The plan the member saw. A different result is refused, never booked silently. */ expected: { weekdayPoints: number; weekendPoints: number; moneyNights: number; moneyCentavos: number | null } };
export type TableRequest = { venueKey: VenueKey; date: string; time: string; people: number; occasion?: TableOccasion; note?: string };

// ---------------------------------------------------------------- what staff see

export type StaffHolder = { membershipId: string; customerName: string; vipNumber: string | null; phone: string | null; cardStopped: "hold" | "suspended" | "expired" | "cancelled" | null };
export type StaffStay = StayRow & { /** Accepted, but not paid before its arrival day ended. A late receipt is recorded so the money can be settled. */ paymentLate: boolean; card: StaffHolder; venueName: string; /** Points are lost if the member cancels now. */ late: boolean; /** Money received for a stay that ended; Finance must settle it with the member. */ moneyToSettle: boolean };
export type StaffTable = TableRow & { card: StaffHolder; venueName: string };
export type StaffWait = WaitRow & { card: StaffHolder; roomName: string; venueName: string; /** 1 is first. Null for members whose card is stopped. */ place: number | null; roomFree: boolean };
/** A card staff may book for, and what a booking of it is planned with. */
export type BookingMember = { membershipId: string; customerName: string; vipNumber: string };
export type BookingMemberPlan = { validityEndDate: string | null; discountPercent: number; points: { weekday: number; weekend: number; firstStay: boolean } };
export type StaffBookings = { setup: BookingSetup; stays: StaffStay[]; tables: StaffTable[]; waits: StaffWait[] };

export type BookingAction =
  | { action: "stay-accept"; id: string; moneyCentavos?: number; /** Only when a Super Administrator accepts their own request. */ reason?: string }
  | { action: "stay-decline"; id: string; reason: string }
  | { action: "stay-payment"; id: string; reference: string }
  | { action: "stay-settled"; id: string; note: string }
  | { action: "stay-cancel"; id: string; by: "member" | "afhomes"; reason: string; expected: "free" | "late" }
  | { action: "stay-check-in"; id: string; holder: "primary" | "supplementary"; idChecked: true }
  | { action: "stay-complete"; id: string; nightsStayed: number }
  | { action: "stay-no-show"; id: string; reason: string }
  | { action: "table-confirm"; id: string }
  | { action: "table-decline"; id: string; reason: string }
  | { action: "table-cancel"; id: string; reason: string }
  | { action: "table-came"; id: string }
  | { action: "table-missed"; id: string }
  | { action: "wait-offer"; id: string }
  | { action: "wait-end"; id: string }
  | ({ action: "stay-new"; membershipId: string } & StayRequest)
  | ({ action: "table-new"; membershipId: string } & TableRequest);

export type VenueSetupInput = { key: VenueKey; version: number; open: boolean; closedDates: string[]; cutoffHours: number; checkInTime: string; closedWeekdays: number[]; tableTimes: string[]; tableSeats: number };
export type RoomSetupInput = { key: string; version: number; units: number; maxGuests: number };
export type BookingSetupAction =
  | ({ action: "venue" } & VenueSetupInput)
  | ({ action: "room" } & RoomSetupInput)
  | { action: "holiday-add"; date: string; name: string }
  | { action: "holiday-remove"; date: string };
