import { DEFAULT_ROOMS, DEFAULT_VENUES } from "@/modules/booking/catalog";
import { stayStatus, tableStatus, waitStatus } from "@/modules/booking/rules";
import type { StayRow, TableRow, VenueKey, WaitRow } from "@/modules/booking/types";
import { addDaysToDate, manilaDateOf } from "@/shared/lib/dates";
import type { ReceiptDeclineReason } from "./receipts";
import { portalDate, portalDateTime, portalTime, type PortalTranslate } from "./text";
import type { PortalLanguage, PortalOverview } from "./types";

/** Older news leaves the list; the bill, the points and the booking stay on their own pages. */
export const MESSAGE_DAYS = 90;
export const MESSAGE_LIMIT = 50;

const STAY_NEWS = { confirmed: "bookMsgStayConfirmed", pending_payment: "bookMsgStayPayment", declined: "bookMsgStayDeclined", cancelled: "bookMsgStayCancelled" } as const;
const TABLE_NEWS = { confirmed: "bookMsgTableConfirmed", declined: "bookMsgTableDeclined", cancelled: "bookMsgTableCancelled" } as const;

/** What AFhomes answered to a booking. */
export type BookingFact =
  | { kind: "stay"; status: keyof typeof STAY_NEWS; place: string; from: string; to: string }
  | { kind: "table"; status: keyof typeof TABLE_NEWS; place: string; date: string; time: string }
  | { kind: "offer"; place: string; night: string; until: string };

type MessageFact =
  | { kind: "bill"; grossCentavos: number; place: string | null }
  | { kind: "receipt"; number: string; reason: ReceiptDeclineReason | null }
  | { kind: "points"; points: number }
  | { kind: "card_ends"; on: string }
  /** A request nobody answered before its day was over. */
  | { kind: "lapsed"; place: string; date: string }
  | BookingFact;

/** `on` is the Manila day it happened. A booking that changes again makes a new message with a new id. */
export type PortalMessage = { id: string; on: string; unread: boolean; fact: MessageFact };

export type MessageInput = {
  overview: PortalOverview;
  /** When each bill was approved and each receipt decided, by id. */
  dates: Readonly<Record<string, string>>;
  /** This member's own bookings only. */
  stays: readonly StayRow[];
  tables: readonly TableRow[];
  waits: readonly WaitRow[];
  seen: readonly string[];
  today: string;
  nowMs: number;
};

const placeName = (key: VenueKey | undefined): string => DEFAULT_VENUES.find((venue) => venue.key === key)?.name ?? "AFhomes";

/** What a member is told about a stay, or null. The member who cancels needs no news about it. */
export function stayNews(stay: StayRow, today: string): Extract<BookingFact, { kind: "stay" }> | null {
  const status = stayStatus(stay, today);
  if (status !== "confirmed" && status !== "pending_payment" && status !== "declined" && status !== "cancelled") return null;
  if (status === "cancelled" ? stay.endedBy !== "afhomes" : status !== "declined" && stay.checkOut < today) return null;
  return { kind: "stay", status, place: placeName(stay.venueKey), from: stay.checkIn, to: stay.checkOut };
}

export function tableNews(table: TableRow, today: string): Extract<BookingFact, { kind: "table" }> | null {
  const status = tableStatus(table, today);
  if (status !== "confirmed" && status !== "declined" && status !== "cancelled") return null;
  if (status === "confirmed" ? table.date < today : status === "cancelled" && table.decidedById === null) return null;
  return { kind: "table", status, place: placeName(table.venueKey), date: table.date, time: table.time };
}

/** A freed room, only while it is kept for the member. */
export function offerNews(wait: WaitRow, today: string, nowMs: number): Extract<BookingFact, { kind: "offer" }> | null {
  if (waitStatus(wait, today, nowMs) !== "offered" || !wait.offeredUntil) return null;
  return { kind: "offer", place: placeName(DEFAULT_ROOMS.find((room) => room.key === wait.roomKey)?.venueKey), night: wait.date, until: wait.offeredUntil };
}

/** The same words in the app and in the email. */
export function bookingWords(fact: BookingFact, t: PortalTranslate, language: PortalLanguage): string {
  const day = (date: string) => portalDate(language, date);
  switch (fact.kind) {
    case "stay": return t(STAY_NEWS[fact.status], fact.place, day(fact.from), day(fact.to));
    case "table": return t(TABLE_NEWS[fact.status], fact.place, day(fact.date), portalTime(fact.time));
    case "offer": return t("bookMsgOffer", fact.place, day(fact.night), portalDateTime(language, fact.until));
  }
}

/**
 * News for the member, made from records that already exist: nothing is written when staff approve a bill or answer a booking,
 * so a message can never disagree with the record or be forgotten.
 */
export function buildMessages(input: MessageInput): PortalMessage[] {
  const { overview, dates, today, nowMs } = input;
  const found: Array<{ id: string; at: string; fact: MessageFact }> = [];
  const add = (id: string, at: string | null | undefined, fact: MessageFact) => { if (at) found.push({ id, at, fact }); };

  for (const bill of overview.purchases) {
    if (bill.status === "counted") add(`bill:${bill.id}`, dates[bill.id], { kind: "bill", grossCentavos: bill.grossCentavos, place: bill.place });
  }
  for (const receipt of overview.receipts) {
    if (receipt.status === "declined") add(`receipt:${receipt.id}`, dates[receipt.id], { kind: "receipt", number: receipt.number, reason: receipt.reason });
  }
  for (const event of overview.events) {
    if (event.kind === "received") add(`points:${event.id}`, event.date, { kind: "points", points: event.weekday + event.weekend });
  }
  const { validUntil } = overview.member;
  if (validUntil && validUntil >= today) add(`card_ends:${validUntil}`, addDaysToDate(validUntil, -MESSAGE_DAYS), { kind: "card_ends", on: validUntil });

  const unanswered = (row: StayRow | TableRow, date: string) => {
    if (row.status === "requested" && date < today) add(`lapsed:${row.id}`, addDaysToDate(date, 1), { kind: "lapsed", place: placeName(row.venueKey), date });
  };
  for (const stay of input.stays) {
    const news = stayNews(stay, today);
    if (news) add(`stay:${news.status}:${stay.id}`, stay.decidedAt, news);
    unanswered(stay, stay.checkIn);
  }
  for (const table of input.tables) {
    const news = tableNews(table, today);
    if (news) add(`table:${news.status}:${table.id}`, table.decidedAt, news);
    unanswered(table, table.date);
  }
  for (const wait of input.waits) {
    const news = offerNews(wait, today, nowMs);
    if (news) add(`offer:${wait.id}`, wait.offeredAt, news);
  }

  const oldest = addDaysToDate(today, -MESSAGE_DAYS)!;
  const seen = new Set(input.seen);
  return found
    // A plain date is already a Manila day; a moment has to be turned into one.
    .map(({ id, at, fact }) => ({ id, at, on: at.length === 10 ? at : manilaDateOf(at), unread: !seen.has(id), fact }))
    .filter(({ on }) => on >= oldest && on <= today)
    .sort((a, b) => b.on.localeCompare(a.on) || b.at.localeCompare(a.at) || a.id.localeCompare(b.id))
    .slice(0, MESSAGE_LIMIT)
    .map(({ id, on, unread, fact }) => ({ id, on, unread, fact }));
}
