import "server-only";
import type { VipActionInput, VipActionResult, VipView } from "@/data/contracts/vip-work";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { roomNamed } from "@/modules/booking/catalog";
import { freeUnit } from "@/modules/booking/rules";
import { priceStay, publishedPrice } from "@/modules/vip-work/rules";
import { addDaysToDate } from "@/shared/lib/dates";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import { formatPeso } from "@/shared/lib/money";
import type { Actor } from "@/server/auth/actor";
import { loadBookingSetup, loadHolidayDates, loadNightClaims, takenUnits } from "@/server/repositories/booking";
import { assertSecondPerson, conflict, invalid, newId, today, type AuditSpec } from "@/server/services/common";
import { holdReturned } from "@/server/services/stay-ledger";
import { queueEmail } from "@/server/services/vip-work/email";
import type { NightHold, Stay } from "@/server/services/vip-work/movement";
import { allocate, availablePoints, firstUse, lockCard } from "@/server/services/vip-work/points";
import {
  audit, card, count, dateValue, findRecord, insertFx, loadRecords, loadSetting, mayDecide, nextNumber, noCards, save, switchedOn, text, updateFx, visibleCards, visibleMemberships, type CardChoice, type Fx,
} from "@/server/services/vip-work/store";

export type HotelSetting = { rooms: { name: string; priceCentavos: number; from: string; units?: number }[]; holidays: string[]; cancelDays: number };
export const HOTEL_DEFAULT: HotelSetting = { rooms: [], holidays: [], cancelDays: 3 };

const enabled = () => switchedOn("AFHOMES_HOTEL_LIVE");

/** The published price of a room on a date: the newest one that has started. */
const priceOn = (setting: HotelSetting, room: string, date: string) =>
  publishedPrice(setting.rooms.filter((item) => item.name === room), date);

const slipText = (name: string, stay: Stay) => [
  `AFhomes hotel slip ${stay.slip}`, `Member: ${name}`, `Guest: ${stay.guest}`, `Room: ${stay.room}`,
  ...stay.nights.map((night) => `${formatDate(night.date)} (${night.bucket}): ${night.points} points, ${formatPeso(night.cashCentavos)} cash`),
  `Cash to collect: ${formatPeso(stay.nights.reduce((sum, night) => sum + night.cashCentavos, 0))}`,
].join("\n");

export async function view(actor: Actor): Promise<VipView> {
  const [cards, { value: setting }, stays] = await Promise.all([visibleCards(actor), loadSetting("hotel", HOTEL_DEFAULT), loadRecords<Stay>("stay")]);
  const names = new Map<string, Pick<CardChoice, "name" | "vipNumber">>(cards.map((item) => [item.membershipId, item]));
  // A guest who is still in the hotel must be checked out, also when the card changed level or ended during the stay.
  if (stays.some((stay) => stay.status === "checked_in" && !names.has(stay.membershipRef ?? ""))) {
    const inside = new Set(stays.filter((stay) => stay.status === "checked_in").map((stay) => stay.membershipRef));
    for (const { membership, customer } of await visibleMemberships(actor)) {
      if (!names.has(membership.id) && inside.has(membership.id)) names.set(membership.id, { name: customer?.displayName ?? "Unknown customer", vipNumber: membership.cardId! });
    }
  }
  const active = new Set(cards.map((item) => item.membershipId));
  const rooms = [...new Set(setting.rooms.map((item) => item.name))];
  return {
    enabled: enabled(),
    notice: rooms.length ? noCards(actor, cards) : "Add room prices in VIP Settings first.",
    forms: enabled() && rooms.length ? [{
      key: "book", label: "New Booking", description: "Points are held now and used at check-in.",
      fields: [
        { name: "card", label: "Card", type: "select", required: true, options: cards.map((item) => ({ value: item.membershipId, label: item.label })) },
        { name: "room", label: "Room", type: "select", required: true, options: rooms.map((room) => ({ value: room, label: room })) },
        { name: "checkIn", label: "Check-in Date", type: "date", required: true },
        { name: "nights", label: "Nights", type: "number", required: true, initial: "1" },
        { name: "guest", label: "Guest Name (blank for the member)", placeholder: "Juan Dela Cruz", type: "text" },
        { name: "consent", label: "The member allowed this guest, and the guest has a photo ID.", type: "checkbox" },
        { name: "pay", label: "How To Pay", type: "select", required: true, initial: "points", options: [{ value: "points", label: "Stay Points, cash for the rest" }, { value: "discount", label: "Cash with VIP discount" }] },
      ],
    }] : [],
    rows: stays.filter((stay) => names.has(stay.membershipRef ?? "") && (stay.status === "checked_in" || active.has(stay.membershipRef ?? ""))).map((stay) => {
      const owner = names.get(stay.membershipRef!)!;
      const points = stay.data.nights.reduce((sum, night) => sum + night.points, 0);
      const mayCheckIn = !points || mayDecide(actor, stay.createdByUser);
      return {
        id: stay.id, title: owner.name, kind: stay.data.room, date: stay.data.checkIn, status: humanize(stay.status),
        summary: `${stay.data.nights.length} night(s), ${points} points`,
        details: [{ label: "Slip", value: stay.data.slip }, { label: "Guest", value: stay.data.guest }, { label: "VIP Number", value: owner.vipNumber },
          { label: "To check in", value: enabled() && stay.status === "held" && !mayCheckIn ? "You booked this stay. Another person must check it in." : "" }],
        slip: slipText(owner.name, stay.data),
        actions: !enabled() ? [] : stay.status === "held" ? [
          ...(mayCheckIn ? [{ key: "check-in", label: "Check In", fields: [{ name: "idChecked", label: "I checked the guest's photo ID.", type: "checkbox" as const, required: true }, ...(points && stay.createdByUser === actor.userId ? [{ name: "reason", label: "You booked this stay. Reason for checking it in yourself (Super Administrator only)", type: "textarea" as const, required: true }] : [])] }] : []),
          { key: "cancel", label: "Cancel Booking", danger: true, description: `Points are lost when cancelled less than ${setting.cancelDays} day(s) before check-in.`, fields: [] },
          { key: "no-show", label: "No Show", danger: true, description: "The held points are lost.", fields: [] },
        ] : stay.status === "checked_in" ? [
          { key: "check-out", label: "Check Out", description: "Unused nights go back as points, never cash.", fields: [{ name: "stayed", label: "Nights Stayed", type: "number", required: true, initial: String(stay.data.nights.length) }] },
        ] : [],
      };
    }),
  };
}

/** True when every room of this kind is already taken on one of the nights. */
async function fullyBooked(setting: HotelSetting, room: string, dates: string[]): Promise<boolean> {
  const units = setting.rooms.filter((item) => item.name === room && item.units).at(-1)?.units;
  if (!units) return false;
  const open = (await loadRecords<Stay>("stay")).filter((item) => item.data.room === room && (item.status === "held" || item.status === "checked_in"));
  return dates.some((date) => open.filter((item) => item.data.nights.some((night) => night.date === date)).length >= units);
}

/**
 * Takes the room on these nights in the list that member bookings use too, so one room is never promised at both desks. Rooms that
 * members cannot book are counted by `fullyBooked` alone.
 */
async function takeRoom(setting: HotelSetting, name: string, dates: string[], membershipId: string, stayId: string): Promise<Fx[]> {
  const room = roomNamed((await loadBookingSetup()).rooms, name);
  if (!room) return [];
  // Without a number of rooms yet, the nights are still written down, so a room opened later is not promised again.
  const units = room.units || setting.rooms.filter((item) => item.name === name && item.units).at(-1)?.units || 999;
  const nowMs = Date.now();
  const claims = await loadNightClaims(dates[0], addDaysToDate(dates.at(-1)!, 1)!, nowMs, room.key);
  const unit = freeUnit(units, dates, takenUnits(claims, room.key));
  if (unit === null) throw conflict("room_full", "No room of this kind is free on one of these nights.");
  return [{
    definition: "$claimRoom: String!, $claimNights: [Date!]!, $claimNow: Timestamp!, $claims: [StayNightClaim_Data!]!",
    field: `stale: stayNightClaim_deleteMany(where: { roomKey: { eq: $claimRoom }, date: { in: $claimNights }, heldUntil: { le: $claimNow } })
      claims: stayNightClaim_insertMany(data: $claims)`,
    variables: { claimRoom: room.key, claimNights: dates, claimNow: new Date(nowMs).toISOString(), claims: dates.map((date) => ({ roomKey: room.key, unit, date, membershipId, bookingId: stayId })) },
  }];
}
const freeRoom = (stayId: string): Fx => ({ definition: "$claimOf: String!", field: "claims: stayNightClaim_deleteMany(where: { bookingId: { eq: $claimOf } })", variables: { claimOf: stayId } });

async function book(actor: Actor, input: VipActionInput): Promise<VipActionResult> {
  const membershipId = text(input, "card", "the card");
  const { membership, contract, name } = await card(actor, membershipId);
  if (membership.status !== "active" || membership.cardState?.stopped) throw conflict("card_unusable", "This card cannot be used now.");
  if (membership.financialHold) throw conflict("financial_hold", "This membership is on payment hold.");
  const room = text(input, "room", "the room");
  const checkIn = dateValue(input, "checkIn", "the check-in date");
  const nights = count(input, "nights", "the nights", 1, 30);
  if (checkIn < today()) throw invalid("The check-in date is in the past.", { checkIn: "Choose today or later." });
  if (membership.validityEndDate && addDaysToDate(checkIn, nights - 1)! > membership.validityEndDate) throw conflict("card_ended", "The stay goes past the card's last valid day.");
  const guest = text(input, "guest", "the guest", false);
  if (guest && input.values["consent"] !== "true") throw invalid("Record the member's permission for this guest.", { consent: "Required for a guest." });
  if (guest && membership.cardState?.companion && membership.cardState.companion.status !== "active") throw conflict("companions_off", "Companion privileges are suspended on this card.");
  const { value: setting } = await loadSetting("hotel", HOTEL_DEFAULT);
  const priceCentavos = priceOn(setting, room, checkIn);
  if (!priceCentavos) throw invalid("This room has no published price on that date.", { room: "No price on that date." });
  const usePoints = text(input, "pay", "how to pay") === "points";
  // The card is read before its points: a use of points saved in between then refuses this one.
  await availablePoints(actor, membershipId);
  const current = (await card(actor, membershipId)).membership;
  const available = await availablePoints(actor, membershipId);
  const holidays = await loadHolidayDates();
  const price = (withPoints: boolean) => priceStay({ checkIn, nights, priceCentavos, holidays, available, usePoints: withPoints, discountPercent: contract.benefits?.vipDiscountPercent ?? 0 });
  const wanted = price(usePoints);
  // A card without points for these nights keeps its discount, as in the member booking.
  const priced = wanted.points.weekday + wanted.points.weekend ? wanted : price(false);
  if (await fullyBooked(setting, room, priced.nights.map((night) => night.date))) throw conflict("room_full", "No room of this kind is free on one of these nights.");
  const parts = await allocate(actor, membershipId, priced.nights);
  const held: NightHold[] = priced.nights.map((night, index) => ({ ...night, parts: parts[index] }));
  const stay: Stay = { room, guest: guest || name, checkIn, customerId: membership.customerId, nights: held, slip: await nextNumber("stay", "HS") };
  const id = newId();
  const roomNights = await takeRoom(setting, room, priced.nights.map((night) => night.date), membershipId, id);
  const record = insertFx("row", actor, { id, kind: "stay", key: stay.slip, status: "held", date: checkIn, membershipId, data: stay });
  await save(actor, [lockCard(current), record, ...roomNights], [audit(BUSINESS_AUDIT_ACTIONS.HOTEL_STAY_BOOKED, membershipId, "stay-points", { displayReference: stay.slip, newValue: `${priced.points.weekday + priced.points.weekend} points held` })], "Try again: that room or slip number was just taken.");
  return { message: "Booking saved. Points are held.", slip: slipText(name, stay) };
}

export async function act(actor: Actor, input: VipActionInput): Promise<VipActionResult> {
  if (!enabled()) throw conflict("hotel_off", "Hotel stays with points are not switched on yet.");
  if (input.action === "book") return book(actor, input);
  const stay = await findRecord<Stay>(input.id, "stay");
  const { membership, name } = await card(actor, stay.membershipRef!);
  const move = async (status: string, data: Stay, message: string, extra: Fx[] = [], audits: AuditSpec[] = []) => {
    await save(actor, [updateFx("row", stay, status, data), ...extra], [audit(BUSINESS_AUDIT_ACTIONS.HOTEL_STAY_UPDATED, membership.id, "stay-points", { displayReference: stay.data.slip, previousValue: stay.status, newValue: status, reason: text(input, "reason", "the reason", false) || undefined }), ...audits]);
    return { message };
  };
  if (input.action === "check-in" && stay.status === "held") {
    if (input.values["idChecked"] !== "true") throw invalid("Check the photo ID first.", { idChecked: "Required." });
    if (stay.data.checkIn > today()) throw conflict("too_early", "Check-in is not until the booked date.");
    if (stay.data.nights.at(-1)!.date < today()) throw conflict("stay_over", "The booked nights are over. Record a no show.");
    if (membership.status !== "active" || membership.cardState?.stopped || membership.financialHold) throw conflict("card_unusable", "This card cannot be used now.");
    const usesPoints = stay.data.nights.some((night) => night.points);
    if (usesPoints) assertSecondPerson(actor, stay.createdByUser, input.values["reason"] ?? "");
    const starts = usesPoints ? firstUse(membership) : [];
    const result = await move("checked_in", stay.data, "Checked in. Points are used.", starts);
    await queueEmail(actor, { key: `email:stay:${stay.id}`, kind: "stay_receipt", membershipId: membership.id, subject: "Your AFhomes stay", body: slipText(name, stay.data) });
    return result;
  }
  if (input.action === "cancel" && stay.status === "held") {
    const { value: setting } = await loadSetting("hotel", HOTEL_DEFAULT);
    const late = today() > addDaysToDate(stay.data.checkIn, -setting.cancelDays)!;
    return move(late ? "late_cancel" : "cancelled", stay.data, late ? "Cancelled late. The held points are lost." : "Cancelled. The points are back.", [freeRoom(stay.id)]);
  }
  if (input.action === "no-show" && stay.status === "held") {
    if (stay.data.checkIn >= today()) throw conflict("too_early", "Record a no show from the day after the check-in date.");
    return move("no_show", stay.data, "Marked as no show. The held points are lost.", [freeRoom(stay.id)]);
  }
  if (input.action === "check-out" && stay.status === "checked_in") {
    const stayed = count(input, "stayed", "the nights stayed", 1, stay.data.nights.length);
    const unused = stay.data.nights.slice(stayed);
    // The same rules as the member booking: lost after a transfer, and held for the new card after a level change.
    const lost = stay.data.customerId !== undefined && stay.data.customerId !== membership.customerId;
    const held = lost ? null : await holdReturned(actor, membership, unused.flatMap((night) => night.parts.map((part) => ({ ...part, bucket: night.bucket }))).filter((part) => part.points > 0), `Returned from ${stay.data.slip}`);
    return move("completed", { ...stay.data, nights: stay.data.nights.slice(0, stayed), ...(lost ? { lost: unused } : {}) }, "Checked out.", [lockCard(membership), freeRoom(stay.id), ...(held ? [held] : [])], held?.audits);
  }
  throw conflict("not_allowed", "This booking cannot take that action now.");
}
