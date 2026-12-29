import "server-only";
import type { VipActionInput, VipActionResult, VipView } from "@/data/contracts/vip-work";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { priceStay } from "@/modules/vip-work/rules";
import { addDaysToDate } from "@/shared/lib/dates";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import { formatPeso } from "@/shared/lib/money";
import type { Actor } from "@/server/auth/actor";
import { conflict, invalid, today } from "@/server/services/common";
import { queueEmail } from "@/server/services/vip-work/email";
import type { NightHold, Stay } from "@/server/services/vip-work/movement";
import { allocate, availablePoints, firstUse, lockCard } from "@/server/services/vip-work/points";
import {
  audit, card, count, dateValue, findRecord, insertFx, loadRecords, loadSetting, nextNumber, save, switchedOn, text, updateFx, visibleCards, type Fx,
} from "@/server/services/vip-work/store";

export type HotelSetting = { rooms: { name: string; priceCentavos: number; from: string; units?: number }[]; holidays: string[]; cancelDays: number };
export const HOTEL_DEFAULT: HotelSetting = { rooms: [], holidays: [], cancelDays: 3 };

const enabled = () => switchedOn("AFHOMES_HOTEL_LIVE");

/** The published price of a room on a date: the newest one that has started. */
const priceOn = (setting: HotelSetting, room: string, date: string) =>
  setting.rooms.filter((item) => item.name === room && item.from <= date).sort((a, b) => b.from.localeCompare(a.from))[0]?.priceCentavos;

const slipText = (name: string, stay: Stay) => [
  `AFhomes hotel slip ${stay.slip}`, `Member: ${name}`, `Guest: ${stay.guest}`, `Room: ${stay.room}`,
  ...stay.nights.map((night) => `${formatDate(night.date)} (${night.bucket}): ${night.points} points, ${formatPeso(night.cashCentavos)} cash`),
  `Cash to collect: ${formatPeso(stay.nights.reduce((sum, night) => sum + night.cashCentavos, 0))}`,
].join("\n");

export async function view(actor: Actor): Promise<VipView> {
  const [cards, { value: setting }, stays] = await Promise.all([visibleCards(actor), loadSetting("hotel", HOTEL_DEFAULT), loadRecords<Stay>("stay")]);
  const names = new Map(cards.map((item) => [item.membershipId, item]));
  const rooms = [...new Set(setting.rooms.map((item) => item.name))];
  return {
    enabled: enabled(),
    notice: rooms.length ? undefined : "Add room prices in VIP Settings first.",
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
    rows: stays.filter((stay) => names.has(stay.membershipRef ?? "")).map((stay) => {
      const owner = names.get(stay.membershipRef!)!;
      const points = stay.data.nights.reduce((sum, night) => sum + night.points, 0);
      return {
        id: stay.id, title: owner.name, kind: stay.data.room, date: stay.data.checkIn, status: humanize(stay.status),
        summary: `${stay.data.nights.length} night(s), ${points} points`,
        details: [{ label: "Slip", value: stay.data.slip }, { label: "Guest", value: stay.data.guest }, { label: "VIP Number", value: owner.vipNumber }],
        slip: slipText(owner.name, stay.data),
        actions: !enabled() ? [] : stay.status === "held" ? [
          { key: "check-in", label: "Check In", fields: [{ name: "idChecked", label: "I checked the guest's photo ID.", type: "checkbox", required: true }] },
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
  const available = await availablePoints(actor, membershipId);
  const priced = priceStay({ checkIn, nights, priceCentavos, holidays: setting.holidays, available, usePoints, discountPercent: contract.benefits?.vipDiscountPercent ?? 0 });
  if (await fullyBooked(setting, room, priced.nights.map((night) => night.date))) throw conflict("room_full", "No room of this kind is free on one of these nights.");
  const parts = await allocate(actor, membershipId, priced.nights);
  const held: NightHold[] = priced.nights.map((night, index) => ({ ...night, parts: parts[index] }));
  const current = (await card(actor, membershipId)).membership;
  const stay: Stay = { room, guest: guest || name, checkIn, nights: held, slip: await nextNumber("stay", "HS") };
  const record = insertFx("row", actor, { kind: "stay", key: stay.slip, status: "held", date: checkIn, membershipId, data: stay });
  await save(actor, [lockCard(current), record], [audit(BUSINESS_AUDIT_ACTIONS.HOTEL_STAY_BOOKED, membershipId, "stay-points", { displayReference: stay.slip, newValue: `${priced.points.weekday + priced.points.weekend} points held` })], "Try again: that slip number was just used.");
  return { message: "Booking saved. Points are held.", slip: slipText(name, stay) };
}

export async function act(actor: Actor, input: VipActionInput): Promise<VipActionResult> {
  if (!enabled()) throw conflict("hotel_off", "Hotel stays with points are not switched on yet.");
  if (input.action === "book") return book(actor, input);
  const stay = await findRecord<Stay>(input.id, "stay");
  const { membership, name } = await card(actor, stay.membershipRef!);
  const move = async (status: string, data: Stay, message: string, extra: Fx[] = []) => {
    await save(actor, [updateFx("row", stay, status, data), ...extra], [audit(BUSINESS_AUDIT_ACTIONS.HOTEL_STAY_UPDATED, membership.id, "stay-points", { displayReference: stay.data.slip, previousValue: stay.status, newValue: status })]);
    return { message };
  };
  if (input.action === "check-in" && stay.status === "held") {
    if (input.values["idChecked"] !== "true") throw invalid("Check the photo ID first.", { idChecked: "Required." });
    if (stay.data.checkIn > today()) throw conflict("too_early", "Check-in is not until the booked date.");
    if (membership.cardState?.stopped || membership.financialHold) throw conflict("card_unusable", "This card cannot be used now.");
    const starts = stay.data.nights.some((night) => night.points) ? firstUse(membership) : [];
    const result = await move("checked_in", stay.data, "Checked in. Points are used.", starts);
    await queueEmail(actor, { key: `email:stay:${stay.id}`, kind: "stay_receipt", membershipId: membership.id, subject: "Your AFhomes stay", body: slipText(name, stay.data) });
    return result;
  }
  if (input.action === "cancel" && stay.status === "held") {
    const { value: setting } = await loadSetting("hotel", HOTEL_DEFAULT);
    const late = today() > addDaysToDate(stay.data.checkIn, -setting.cancelDays)!;
    return move(late ? "late_cancel" : "cancelled", stay.data, late ? "Cancelled late. The held points are lost." : "Cancelled. The points are back.");
  }
  if (input.action === "no-show" && stay.status === "held") {
    if (stay.data.checkIn > today()) throw conflict("too_early", "The check-in date has not passed.");
    return move("no_show", stay.data, "Marked as no show. The held points are lost.");
  }
  if (input.action === "check-out" && stay.status === "checked_in") {
    const stayed = count(input, "stayed", "the nights stayed", 1, stay.data.nights.length);
    return move("completed", { ...stay.data, nights: stay.data.nights.slice(0, stayed) }, "Checked out.");
  }
  throw conflict("not_allowed", "This booking cannot take that action now.");
}
