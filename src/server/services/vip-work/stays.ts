import "server-only";
import type { VipActionInput, VipActionResult, VipView } from "@/data/contracts/vip-work";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { roomNamed } from "@/modules/booking/catalog";
import { freeUnit } from "@/modules/booking/rules";
import { hasOperationPermission } from "@/modules/identity/permissions";
import type { Membership } from "@/modules/membership/types";
import { companionNow, priceStay, publishedPrice } from "@/modules/vip-work/rules";
import { addDaysToDate } from "@/shared/lib/dates";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import { formatPeso } from "@/shared/lib/money";
import type { Actor } from "@/server/auth/actor";
import { requireOperation } from "@/server/auth/authorize";
import { loadBookingSetup, loadHolidayDates, loadNightClaims, takenUnits } from "@/server/repositories/booking";
import { assertSecondPerson, conflict, invalid, newId, today, type AuditSpec } from "@/server/services/common";
import { holdReturned } from "@/server/services/stay-ledger";
import { queueEmail } from "@/server/services/vip-work/email";
import { PAY_METHODS } from "@/server/services/vip-work/entrance";
import { arrivalOf, chargeOf, dueOf, hotelOn as enabled, isUnpaid, type DeskStay } from "@/server/services/vip-work/hotel-payment";
import type { NightHold } from "@/server/services/vip-work/movement";
import { PAPER_FIELDS, paperProblem, paperReason, paperSlip, paperText, type PaperSlip } from "@/server/services/vip-work/paper";
import { allocate, availablePoints, firstUse, lockCard } from "@/server/services/vip-work/points";
import { findCard } from "@/server/services/vip-work/scan";
import {
  audit, card, count, dateValue, findRecord, insertFx, loadRecords, loadSetting, mayDecide, nextNumber, noCards, save, text, updateFx, visibleCards, visibleMemberships, type CardChoice, type Fx,
} from "@/server/services/vip-work/store";

export type HotelSetting = { rooms: { name: string; priceCentavos: number; from: string; units?: number }[]; holidays: string[]; cancelDays: number };
export const HOTEL_DEFAULT: HotelSetting = { rooms: [], holidays: [], cancelDays: 3 };

/** The published price of a room on a date: the newest one that has started. */
const priceOn = (setting: HotelSetting, room: string, date: string) =>
  publishedPrice(setting.rooms.filter((item) => item.name === room), date);

/** "Paid" or "Not paid" while there is money to collect. */
const paidText = (stay: { status: string; data: DeskStay }) => (stay.data.payment ? " · Paid" : isUnpaid(stay) ? " · Not paid" : "");

const slipText = (name: string, stay: DeskStay) => [
  `AFhomes hotel slip ${stay.slip}`, `Member: ${name}`, `Guest: ${stay.guest}`, `Room: ${stay.room}`,
  ...stay.nights.map((night) => `${formatDate(night.date)} (${night.bucket}): ${night.points} points, ${formatPeso(night.cashCentavos)} cash`),
  `Cash to collect: ${formatPeso(dueOf(stay))}`,
  ...(stay.payment ? [`Paid: ${formatPeso(stay.payment.centavos)} (${PAY_METHODS[stay.payment.method]})`] : dueOf(stay) ? ["Not paid yet"] : []),
].join("\n");

export async function view(actor: Actor): Promise<VipView> {
  const [cards, { value: setting }, stays] = await Promise.all([visibleCards(actor), loadSetting("hotel", HOTEL_DEFAULT), loadRecords<DeskStay>("stay")]);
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
  const cardField = { name: "card", label: "Card", type: "select" as const, required: true, scan: true, options: cards.map((item) => ({ value: item.membershipId, label: item.label })) };
  const roomField = { name: "room", label: "Room", type: "select" as const, required: true, options: rooms.map((room) => ({ value: room, label: room })) };
  const guestFields = [{ name: "guest", label: "Guest Name (blank for the member)", placeholder: "Juan Dela Cruz", type: "text" as const }, { name: "consent", label: "The member allowed this guest, and the guest has a photo ID.", type: "checkbox" as const }];
  const idField = { name: "idChecked", label: "I checked the guest's photo ID.", type: "checkbox" as const, required: true };
  const supervisor = hasOperationPermission(actor.identity, "vip.counter.supervise");
  return {
    enabled: enabled(),
    notice: rooms.length ? noCards(actor, cards) : "Add room prices in VIP Settings first.",
    forms: enabled() && rooms.length ? [{
      key: "book", label: "New Booking", description: "Points are held now and used at check-in.",
      fields: [
        cardField, roomField,
        { name: "checkIn", label: "Check-in Date", type: "date", required: true },
        { name: "nights", label: "Nights", type: "number", required: true, initial: "1" },
        ...guestFields,
        { name: "pay", label: "How To Pay", type: "select", required: true, initial: "points", options: [{ value: "points", label: "Stay Points, cash for the rest" }, { value: "discount", label: "Cash with VIP discount" }] },
      ],
    }, ...(supervisor ? [{
      key: "paper-stay", label: "Encode Paper Stay", description: "For a walk-in guest checked in on paper while the system was down. VIP discount and money only: points are not accepted while the system is down.",
      fields: [cardField, ...PAPER_FIELDS, roomField, { name: "nights", label: "Nights", type: "number" as const, required: true, initial: "1" }, ...guestFields, { ...idField, label: "The guest's photo ID was checked." }],
    }] : [])] : [],
    rows: stays.filter((stay) => names.has(stay.membershipRef ?? "") && (stay.status === "checked_in" || active.has(stay.membershipRef ?? ""))).map((stay) => {
      const owner = names.get(stay.membershipRef!)!;
      const points = stay.data.nights.reduce((sum, night) => sum + night.points, 0);
      const mayCheckIn = !points || mayDecide(actor, stay.createdByUser);
      const unpaid = isUnpaid(stay);
      const due = formatPeso(dueOf(stay.data));
      const checkInFields = [idField, ...(unpaid ? [{ name: "unpaidOk", label: `Not paid yet. I told the cashier to collect ${due}.`, type: "checkbox" as const, required: true }] : []),
        ...(points && stay.createdByUser === actor.userId ? [{ name: "reason", label: "You booked this stay. Reason for checking it in yourself (Super Administrator only)", type: "textarea" as const, required: true }] : [])];
      const stayedField = { name: "stayed", label: "Nights Stayed", type: "number" as const, required: true, initial: String(stay.data.nights.length) };
      return {
        id: stay.id, title: owner.name, kind: stay.data.room, date: stay.data.checkIn, status: humanize(stay.status) + paidText(stay) + (stay.data.encodedLater ? " · encoded later" : ""),
        summary: `${stay.data.nights.length} night(s), ${points} points`,
        details: [{ label: "Slip", value: stay.data.slip }, { label: "Guest", value: stay.data.guest }, { label: "VIP Number", value: owner.vipNumber },
          { label: "Actual check-in", value: paperText(stay.data.paper?.checkIn) }, { label: "Actual check-out", value: paperText(stay.data.paper?.checkOut) },
          { label: "To check in", value: enabled() && stay.status === "held" && !mayCheckIn ? "You booked this stay. Another person must check it in." : "" }],
        slip: slipText(owner.name, stay.data),
        actions: !enabled() ? [] : stay.status === "held" ? [
          ...(mayCheckIn ? [{ key: "check-in", label: "Check In", ...(unpaid ? { description: `${due} is not paid yet.` } : {}), fields: checkInFields }] : []),
          ...(mayCheckIn && supervisor && stay.data.checkIn <= today() ? [{ key: "paper-check-in", label: "Encode Paper Check-in", description: "For a guest checked in on paper while the system was down.", fields: [...PAPER_FIELDS, ...checkInFields] }] : []),
          { key: "cancel", label: "Cancel Booking", danger: true, description: `Points are lost when cancelled less than ${setting.cancelDays} day(s) before check-in.`, fields: [] },
          { key: "no-show", label: "No Show", danger: true, description: "The held points are lost.", fields: [] },
        ] : stay.status === "checked_in" ? [
          { key: "check-out", label: "Check Out", description: "Unused nights go back as points, never cash.", fields: [stayedField] },
          ...(supervisor ? [{ key: "paper-check-out", label: "Encode Paper Check-out", description: "For a guest who left while the system was down.", fields: [...PAPER_FIELDS, stayedField] }] : []),
        ] : [],
      };
    }),
  };
}

/** True when every room of this kind is already taken on one of the nights. */
async function fullyBooked(setting: HotelSetting, room: string, dates: string[]): Promise<boolean> {
  const units = setting.rooms.filter((item) => item.name === room && item.units).at(-1)?.units;
  if (!units) return false;
  const open = (await loadRecords<DeskStay>("stay")).filter((item) => item.data.room === room && (item.status === "held" || item.status === "checked_in"));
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

/** Another guest needs the member's permission, and companion privileges on the day of the stay. */
function guestOf(input: VipActionInput, membership: Membership, date: string): string {
  const guest = text(input, "guest", "the guest", false);
  if (guest && input.values["consent"] !== "true") throw invalid("Record the member's permission for this guest.", { consent: "Required for a guest." });
  if (guest && companionNow(membership.cardState?.companion, date) !== "active") throw conflict("companions_off", "Companion privileges are suspended on this card.");
  return guest;
}

const NUMBER_USED = "That paper slip number is already used for another stay.";

/** Keeps a paper slip number for one stay. Its check-in and check-out may be on the same slip. */
async function keepNumber(actor: Actor, { number }: PaperSlip, stayId: string, membershipId: string): Promise<Fx[]> {
  const key = `paper:hotel:${number}`;
  const used = (await loadRecords<{ stayId: string }>("paper_number")).find((item) => item.key === key);
  if (used && used.data.stayId !== stayId) throw conflict("duplicate_record", NUMBER_USED);
  return used ? [] : [insertFx("paper", actor, { kind: "paper_number", key, status: "used", membershipId, data: { stayId } })];
}

const CARD_CHANGED = "so this stay cannot be charged to it. Ask for a points correction and tell the Administrator.";

/** A walk-in guest who was checked in on paper during an outage: VIP discount and money, never points. */
async function encodeStay(actor: Actor, input: VipActionInput): Promise<VipActionResult> {
  requireOperation(actor, "vip.counter.supervise");
  const membershipId = text(input, "card", "the card");
  const { membership, contract, name } = await card(actor, membershipId);
  const paper = paperSlip(input);
  const { date } = paper;
  const problem = paperProblem(membership, date);
  if (problem) throw conflict("card_unusable", `${problem}, ${CARD_CHANGED}`);
  if (input.values["idChecked"] !== "true") throw invalid("Check the photo ID first.", { idChecked: "Required." });
  const room = text(input, "room", "the room");
  const nights = count(input, "nights", "the nights", 1, 30);
  if (membership.validityEndDate && addDaysToDate(date, nights - 1)! > membership.validityEndDate) throw conflict("card_ended", "The stay goes past the card's last valid day.");
  const guest = guestOf(input, membership, date);
  const { value: setting } = await loadSetting("hotel", HOTEL_DEFAULT);
  const priceCentavos = priceOn(setting, room, date);
  if (!priceCentavos) throw invalid("This room has no published price on that date.", { room: "No price on that date." });
  const priced = priceStay({ checkIn: date, nights, priceCentavos, holidays: await loadHolidayDates(), available: { weekday: 0, weekend: 0 }, usePoints: false, discountPercent: contract.benefits?.vipDiscountPercent ?? 0 });
  // Nights that are over took their room already; only the coming ones need a free one.
  const coming = priced.nights.map((night) => night.date).filter((night) => night >= today());
  const full = () => conflict("room_full", "No room of this kind is free from today. Move the other booking first, then encode this stay.");
  if (await fullyBooked(setting, room, coming)) throw full();
  const id = newId();
  const roomNights = coming.length ? await takeRoom(setting, room, coming, membershipId, id).catch((error: { code?: string }) => { throw error.code === "room_full" ? full() : error; }) : [];
  const stay: DeskStay = { room, guest: guest || name, checkIn: date, customerId: membership.customerId, nights: priced.nights.map((night) => ({ ...night, parts: [] })), slip: await nextNumber("stay", "HS"), arrivedOn: date, unpaidAtCheckIn: true, encodedLater: true, paper: { checkIn: { ...paper, by: actor.userId } } };
  await save(actor, [lockCard(membership), insertFx("row", actor, { id, kind: "stay", key: stay.slip, status: "checked_in", date, membershipId, data: stay }), ...await keepNumber(actor, paper, id, membershipId), ...roomNights],
    [audit(BUSINESS_AUDIT_ACTIONS.HOTEL_STAY_BOOKED, membershipId, "stay-points", { displayReference: stay.slip, newValue: "checked_in", reason: paperReason(paper) })], "Try again: that room, slip number or paper number was just taken.");
  return { message: `Paper stay encoded. The cashier collects ${formatPeso(dueOf(stay))}.`, slip: slipText(name, stay) };
}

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
  const guest = guestOf(input, membership, checkIn);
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
  const stay: DeskStay = { room, guest: guest || name, checkIn, customerId: membership.customerId, nights: held, slip: await nextNumber("stay", "HS") };
  const id = newId();
  const roomNights = await takeRoom(setting, room, priced.nights.map((night) => night.date), membershipId, id);
  const record = insertFx("row", actor, { id, kind: "stay", key: stay.slip, status: "held", date: checkIn, membershipId, data: stay });
  await save(actor, [lockCard(current), record, ...roomNights], [audit(BUSINESS_AUDIT_ACTIONS.HOTEL_STAY_BOOKED, membershipId, "stay-points", { displayReference: stay.slip, newValue: `${priced.points.weekday + priced.points.weekend} points held` })], "Try again: that room or slip number was just taken.");
  return { message: "Booking saved. Points are held.", slip: slipText(name, stay) };
}

export async function act(actor: Actor, input: VipActionInput): Promise<VipActionResult> {
  if (!enabled()) throw conflict("hotel_off", "Hotel stays with points are not switched on yet.");
  if (input.action === "scan") return findCard(actor, input);
  if (input.action === "book") return book(actor, input);
  if (input.action === "paper-stay") return encodeStay(actor, input);
  const late = input.action === "paper-check-in" || input.action === "paper-check-out";
  if (late) requireOperation(actor, "vip.counter.supervise");
  const stay = await findRecord<DeskStay>(input.id, "stay");
  const { membership, name } = await card(actor, stay.membershipRef!);
  const move = async (status: string, data: DeskStay, message: string, extra: Fx[] = [], audits: AuditSpec[] = [], paper: PaperSlip | null = null) => {
    const reason = [paper ? paperReason(paper) : "", text(input, "reason", "the reason", false)].filter(Boolean).join(". ");
    await save(actor, [updateFx("row", stay, status, data), ...(paper ? await keepNumber(actor, paper, stay.id, membership.id) : []), ...extra],
      [audit(BUSINESS_AUDIT_ACTIONS.HOTEL_STAY_UPDATED, membership.id, "stay-points", { displayReference: stay.data.slip, previousValue: stay.status, newValue: status, reason: reason || undefined }), ...audits], paper ? NUMBER_USED : undefined);
    return { message };
  };
  const { payment } = stay.data;
  const keptMoney = payment ? ` ${formatPeso(payment.centavos)} was paid. Ask Accounting what to do with it.` : "";
  if ((input.action === "check-in" || input.action === "paper-check-in") && stay.status === "held") {
    if (input.values["idChecked"] !== "true") throw invalid("Check the photo ID first.", { idChecked: "Required." });
    if (stay.data.checkIn > today()) throw conflict("too_early", "Check-in is not until the booked date.");
    const lastNight = stay.data.nights.at(-1)!.date;
    const paper = late ? paperSlip(input, stay.data.checkIn, lastNight < today() ? lastNight : today()) : null;
    if (paper) {
      const problem = paperProblem(membership, paper.date, stay.data.customerId);
      if (problem) throw conflict("card_unusable", `${problem}, ${CARD_CHANGED}`);
    } else {
      if (lastNight < today()) throw conflict("stay_over", "The booked nights are over. Record a no show.");
      if (membership.status !== "active" || membership.cardState?.stopped || membership.financialHold) throw conflict("card_unusable", "This card cannot be used now.");
    }
    const unpaid = isUnpaid(stay);
    if (unpaid && input.values["unpaidOk"] !== "true") throw invalid("Tell the cashier first.", { unpaidOk: "Required while it is not paid." });
    const usesPoints = stay.data.nights.some((night) => night.points);
    if (usesPoints) assertSecondPerson(actor, stay.createdByUser, input.values["reason"] ?? "");
    const arrivedOn = paper?.date ?? today();
    const data: DeskStay = { ...stay.data, arrivedOn, ...(unpaid ? { unpaidAtCheckIn: true } : {}), ...(paper ? { encodedLater: true, paper: { checkIn: { ...paper, by: actor.userId } } } : {}) };
    const result = await move("checked_in", data, "Checked in. Points are used.", usesPoints ? firstUse(membership, arrivedOn) : [], [], paper);
    await queueEmail(actor, { key: `email:stay:${stay.id}`, kind: "stay_receipt", membershipId: membership.id, subject: "Your AFhomes stay", body: slipText(name, data) });
    return result;
  }
  if (input.action === "cancel" && stay.status === "held") {
    const { value: setting } = await loadSetting("hotel", HOTEL_DEFAULT);
    const tooLate = today() > addDaysToDate(stay.data.checkIn, -setting.cancelDays)!;
    return move(tooLate ? "late_cancel" : "cancelled", stay.data, (tooLate ? "Cancelled late. The held points are lost." : "Cancelled. The points are back.") + keptMoney, [freeRoom(stay.id)]);
  }
  if (input.action === "no-show" && stay.status === "held") {
    if (stay.data.checkIn >= today()) throw conflict("too_early", "Record a no show from the day after the check-in date.");
    return move("no_show", stay.data, "Marked as no show. The held points are lost." + keptMoney, [freeRoom(stay.id)]);
  }
  if ((input.action === "check-out" || input.action === "paper-check-out") && stay.status === "checked_in") {
    const paper = late ? paperSlip(input, arrivalOf(stay.data)) : null;
    const stayed = count(input, "stayed", "the nights stayed", 1, stay.data.nights.length);
    const unused = stay.data.nights.slice(stayed);
    // The same rules as the member booking: lost after a transfer, and held for the new card after a level change.
    const lost = stay.data.customerId !== undefined && stay.data.customerId !== membership.customerId;
    const held = lost ? null : await holdReturned(actor, membership, unused.flatMap((night) => night.parts.map((part) => ({ ...part, bucket: night.bucket }))).filter((part) => part.points > 0), `Returned from ${stay.data.slip}`);
    const data: DeskStay = { ...stay.data, nights: stay.data.nights.slice(0, stayed), charge: chargeOf(stay.data), ...(lost ? { lost: unused } : {}), ...(paper ? { encodedLater: true, paper: { ...stay.data.paper, checkOut: { ...paper, by: actor.userId } } } : {}) };
    return move("completed", data, "Checked out.", [lockCard(membership), freeRoom(stay.id), ...(held ? [held] : [])], held?.audits, paper);
  }
  throw conflict("not_allowed", "This booking cannot take that action now.");
}
