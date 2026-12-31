import { DEFAULT_ROOMS, DEFAULT_VENUES } from "@/modules/booking/catalog";
import { stayStatus, tableStatus, waitStatus } from "@/modules/booking/rules";
import type { StayRow, TableRow, VenueKey, WaitRow } from "@/modules/booking/types";
import { addDaysToDate, manilaDateOf } from "@/shared/lib/dates";
import type { ReceiptDeclineReason } from "./receipts";
import type { PortalOverview } from "./types";

/** Older news leaves the list; the bill, the points and the booking stay on their own pages. */
export const MESSAGE_DAYS = 90;
export const MESSAGE_LIMIT = 50;

type MessageFact =
  | { kind: "bill"; grossCentavos: number; place: string | null }
  | { kind: "receipt"; number: string; reason: ReceiptDeclineReason | null }
  | { kind: "points"; points: number }
  | { kind: "card_ends"; on: string }
  | { kind: "stay"; status: "confirmed" | "pending_payment" | "declined" | "cancelled"; place: string; from: string; to: string }
  | { kind: "table"; status: "confirmed" | "declined" | "cancelled"; place: string; date: string; time: string }
  | { kind: "offer"; place: string; night: string; until: string };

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

  for (const stay of input.stays) {
    const status = stayStatus(stay, today);
    const news = status === "confirmed" || status === "pending_payment" ? stay.checkOut >= today : status === "declined" || (status === "cancelled" && stay.endedBy === "afhomes");
    if (news) add(`stay:${status}:${stay.id}`, stay.decidedAt, { kind: "stay", status, place: placeName(stay.venueKey), from: stay.checkIn, to: stay.checkOut } as MessageFact);
  }
  for (const table of input.tables) {
    const status = tableStatus(table, today);
    // The member who cancels needs no news about it.
    const news = status === "confirmed" ? table.date >= today : status === "declined" || (status === "cancelled" && table.decidedById !== null);
    if (news) add(`table:${status}:${table.id}`, table.decidedAt, { kind: "table", status, place: placeName(table.venueKey), date: table.date, time: table.time } as MessageFact);
  }
  for (const wait of input.waits) {
    if (waitStatus(wait, today, nowMs) !== "offered" || !wait.offeredUntil) continue;
    add(`offer:${wait.id}`, wait.offeredAt, { kind: "offer", place: placeName(DEFAULT_ROOMS.find((room) => room.key === wait.roomKey)?.venueKey), night: wait.date, until: wait.offeredUntil });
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
