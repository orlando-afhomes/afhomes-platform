import "server-only";
import type { VipActionInput, VipActionResult, VipRow } from "@/data/contracts/vip-work";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { hasOperationPermission } from "@/modules/identity/permissions";
import type { SlipLike } from "@/modules/vip-work/rules";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import { centavosToInputText, formatPeso } from "@/shared/lib/money";
import type { Actor } from "@/server/auth/actor";
import { requireOperation } from "@/server/auth/authorize";
import { conflict, invalid, nowIso, today } from "@/server/services/common";
import { PAY_METHODS, PAY_OPTIONS, type PayMethod } from "@/server/services/vip-work/entrance";
import type { Stay } from "@/server/services/vip-work/movement";
import type { PaperSlip } from "@/server/services/vip-work/paper";
import { audit, card, dateValue, findRecord, loadRecords, money, save, switchedOn, text, updateFx, visibleMemberships } from "@/server/services/vip-work/store";

/** The money to collect, and what the points or the VIP discount paid. */
type StayCharge = { dueCentavos: number; benefitCentavos: number; points: boolean };

/** A hotel stay with what the desk adds to it. Older stays have none of these. */
export type DeskStay = Stay & {
  payment?: { centavos: number; method: PayMethod; by: string; on: string; /** When it was recorded. */ at?: string };
  /** The charge of the whole booking, kept at check-out, when unused nights are taken off. */
  charge?: StayCharge;
  /** The real day of check-in; a late guest comes after the booked one. */
  arrivedOn?: string;
  unpaidAtCheckIn?: boolean;
  encodedLater?: boolean;
  paper?: { checkIn?: PaperSlip & { by: string }; checkOut?: PaperSlip & { by: string } };
};
type StayRecord = { status: string; data: DeskStay };

export const hotelOn = () => switchedOn("AFHOMES_HOTEL_LIVE");

const OPEN = ["held", "checked_in", "completed"];
export function chargeOf(stay: DeskStay): StayCharge {
  const sum = (amount: (night: DeskStay["nights"][number]) => number) => stay.nights.reduce((total, night) => total + amount(night), 0);
  return stay.charge ?? { dueCentavos: sum((night) => night.cashCentavos), benefitCentavos: sum((night) => night.priceCentavos - night.cashCentavos), points: sum((night) => night.points) > 0 };
}
export const dueOf = (stay: DeskStay) => chargeOf(stay).dueCentavos;
export const arrivalOf = (stay: DeskStay) => stay.arrivedOn ?? stay.checkIn;
export const isUnpaid = ({ status, data }: StayRecord) => OPEN.includes(status) && !data.payment && dueOf(data) > 0;

/** Stays with money to collect, for the cashier. Whoever booked the stay sees it without the button. */
export async function paymentRows(actor: Actor): Promise<VipRow[]> {
  if (!hotelOn()) return [];
  const stays = (await loadRecords<DeskStay>("stay")).filter((stay) => stay.data.payment || isUnpaid(stay));
  if (!stays.length) return [];
  // Also cards that ended while the guest was inside.
  const owners = new Map((await visibleMemberships(actor)).map(({ membership, customer }) => [membership.id, { name: customer?.displayName ?? "Unknown customer", vipNumber: membership.cardId! }]));
  const cashier = hasOperationPermission(actor.identity, "vip.counter.collect");
  return stays.flatMap((stay): VipRow[] => {
    const owner = owners.get(stay.membershipRef ?? "");
    if (!owner) return [];
    const { payment, slip, room, guest, encodedLater } = stay.data;
    const own = stay.createdByUser === actor.userId;
    const due = dueOf(stay.data);
    return [{
      id: stay.id, title: owner.name, kind: "Hotel Stay", date: payment?.on ?? stay.data.checkIn,
      status: payment ? `Paid · ${PAY_METHODS[payment.method]}${OPEN.includes(stay.status) ? "" : ` · ${humanize(stay.status)}`}` : `${humanize(stay.status)} · Not paid`,
      summary: `${slip} · ${room} · ${formatPeso(due)}`,
      details: [
        { label: "VIP Number", value: owner.vipNumber }, { label: "Guest", value: guest }, { label: "Check-in", value: formatDate(arrivalOf(stay.data)) },
        { label: "To pay", value: formatPeso(due) }, { label: "Paid on", value: payment ? formatDate(payment.on) : "" },
        { label: "To collect", value: !payment && cashier && own ? "You booked this stay. Another person collects the payment." : "" },
      ],
      actions: !payment && cashier && !own ? [{
        key: "collect-stay", label: "Collect Payment", fields: [
          { name: "method", label: "Paid By", type: "select", required: true, options: PAY_OPTIONS },
          { name: "collected", label: "Amount Collected (pesos)", type: "number", required: true, initial: centavosToInputText(due) },
          ...(encodedLater ? [{ name: "on", label: "Date Collected", type: "date" as const, required: true, initial: today() }] : []),
        ],
      }] : [],
    }];
  });
}

/** The cashier collects the money shown on the hotel slip (doc 07, 2026-12-27). Once, in full, and never by whoever booked the stay. */
export async function collectStay(actor: Actor, input: VipActionInput): Promise<VipActionResult> {
  if (!hotelOn()) throw conflict("hotel_off", "Hotel stays with points are not switched on yet.");
  requireOperation(actor, "vip.counter.collect");
  const stay = await findRecord<DeskStay>(input.id, "stay");
  await card(actor, stay.membershipRef!);
  const due = dueOf(stay.data);
  if (stay.data.payment) throw conflict("already_paid", "This stay is already paid.");
  if (!isUnpaid(stay)) throw conflict("not_open", "This stay is not waiting for payment.");
  if (stay.createdByUser === actor.userId) throw conflict("same_person", "The person who booked this stay cannot collect the payment.");
  const method = text(input, "method", "how it was paid") as PayMethod;
  if (!Object.hasOwn(PAY_METHODS, method)) throw invalid("Choose Cash, Card or E-wallet.", { method: "Choose one." });
  if (money(input, "collected", "the amount collected") !== due) throw invalid(`Collect exactly ${formatPeso(due)}, the amount on the slip.`, { collected: "Must be the amount on the slip." });
  // Money taken during an outage belongs to the check of that day.
  const late = stay.data.encodedLater && input.values["on"];
  const on = late ? dateValue(input, "on", "the date collected") : today();
  if (late && (on > today() || on < arrivalOf(stay.data))) throw invalid("The date collected is from check-in to today.", { on: "Check the date." });
  const signed = (await loadRecords("counter_check")).find((item) => item.key === `daily:${on}`);
  if (signed && on < today()) throw conflict("day_signed", "That day's check is already signed. Use today's date.");
  if (signed?.createdByUser === actor.userId) throw conflict("same_person", "You signed today's check. Another person collects the payment.");
  await save(actor, [updateFx("row", stay, stay.status, { ...stay.data, payment: { centavos: due, method, by: actor.userId, on, at: nowIso() } })],
    [audit(BUSINESS_AUDIT_ACTIONS.COUNTER_PAYMENT_COLLECTED, stay.membershipRef!, "membership", { displayReference: stay.data.slip, newValue: `${formatPeso(due)} ${PAY_METHODS[method]}` })]);
  return { message: "Payment recorded." };
}

/**
 * Hotel slips for the check of the POS lines. A stay with money belongs to the day it was paid; a stay paid only with points, to
 * the day of check-in. What is not paid or not used yet is not missed.
 */
export const hotelSlips = (stays: readonly StayRecord[]): SlipLike[] => stays.map((stay) => {
  const { data, status } = stay;
  const { benefitCentavos, points } = chargeOf(data);
  return {
    number: data.slip, amountCentavos: benefitCentavos, points, date: data.payment?.on ?? arrivalOf(data),
    voided: !data.payment && !OPEN.includes(status),
    optional: isUnpaid(stay) || !benefitCentavos || (status === "held" && !data.payment),
  };
});

/** Guests who checked in on these days and have not paid. */
export const unpaidStays = (stays: readonly StayRecord[], days: readonly string[]): string[] => stays
  .filter((stay) => stay.status !== "held" && isUnpaid(stay) && days.includes(arrivalOf(stay.data)))
  .map((stay) => `Hotel slip ${stay.data.slip}: ${formatPeso(dueOf(stay.data))} not collected.`);

/** One signed daily check. `asOf` is when its money was read. */
export type SignedDay = { key: string | null; createdAt: string; data: { asOf?: string } };

/** Hotel money recorded after the check of its own day was signed. The next check that is signed shows it, so none is missed. */
export function collectedLate(stays: readonly StayRecord[], checks: readonly SignedDay[]): string[] {
  const days = checks.filter((check) => check.key?.startsWith("daily:")).map((check) => ({ key: check.key, at: Date.parse(check.data.asOf ?? check.createdAt) }));
  return stays.flatMap(({ data: { payment, slip } }) => {
    if (!payment?.at) return [];
    const at = Date.parse(payment.at);
    const own = days.find((day) => day.key === `daily:${payment.on}`);
    if (!own || own.at >= at || days.some((day) => day.at >= at)) return [];
    return [`Hotel slip ${slip}: ${formatPeso(payment.centavos)} ${PAY_METHODS[payment.method]} was collected after the check of ${formatDate(payment.on)} was signed. Count it now.`];
  });
}

/** What the daily check shows about hotel money. More in a drawer is normal, because the other sales are counted in it too. */
export function hotelFindings(stays: readonly StayRecord[], date: string, typed: Record<PayMethod, number>): string[] {
  const paid = (method: PayMethod) => stays.reduce((sum, { data: { payment } }) => sum + (payment?.on === date && payment.method === method ? payment.centavos : 0), 0);
  return [
    ...(Object.keys(PAY_METHODS) as PayMethod[]).filter((method) => typed[method] < paid(method))
      .map((method) => `${PAY_METHODS[method]} is lower than the hotel payments recorded (${formatPeso(paid(method))}).`),
    ...unpaidStays(stays, [date]),
  ];
}
