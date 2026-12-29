import "server-only";
import type { VipActionInput, VipActionResult, VipView } from "@/data/contracts/vip-work";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { companionNow, nightBucket } from "@/modules/vip-work/rules";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import { formatPeso } from "@/shared/lib/money";
import type { Actor } from "@/server/auth/actor";
import { requireOperation } from "@/server/auth/authorize";
import { resolveCard } from "@/server/services/card-service";
import { conflict, invalid, today } from "@/server/services/common";
import {
  audit, card, count, dateValue, findRecord, insertFx, loadRecords, loadSetting, money, nextNumber, save, switchedOn, text, updateFx, visibleCards,
} from "@/server/services/vip-work/store";

export type FeeSetting = { fees: { weekdayCentavos: number; weekendCentavos: number; from: string }[] };
export const FEE_DEFAULT: FeeSetting = { fees: [] };

export type Visit = { slip: string; vipNumber: string; name: string; holders: number; companions: number; feeCentavos: number; waivedCentavos: number; secondVisit: boolean; reEntry: boolean; time: string; reason?: string; voidReason?: string };
type Close = { visits: number; tickets: number; note: string; dueCentavos?: number; collectedCentavos?: number };

const enabled = () => switchedOn("AFHOMES_ENTRANCE_LIVE");
const manilaTime = () => new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
const closed = async (date: string) => (await loadRecords<Close>("entrance_close")).some((item) => item.date === date);

const slipText = (visit: Visit, date: string) => [
  `AFhomes entrance slip ${visit.slip}`, `${formatDate(date)} ${visit.time}`, `Member: ${visit.name} (${visit.vipNumber})`,
  `Cardholders: ${visit.holders}  Companions: ${visit.companions}`, `To pay: ${formatPeso(visit.feeCentavos)}`,
].join("\n");

export async function view(actor: Actor): Promise<VipView> {
  const [cards, visits, closes] = await Promise.all([visibleCards(actor), loadRecords<Visit>("visit"), loadRecords<Close>("entrance_close")]);
  const cardField = { name: "card", label: "Card (or scan its QR below)", type: "select" as const, options: cards.map((item) => ({ value: item.membershipId, label: item.label })) };
  const shut = new Set(closes.map((item) => item.date));
  const supervisor = hasOperationPermission(actor.identity, "vip.entrance.supervise");
  return {
    enabled: enabled(),
    forms: !enabled() ? [] : [
      { key: "visit", label: "Record Visit", fields: [cardField, { name: "qr", label: "Card QR Code", placeholder: "Scan or paste the card QR code", type: "text" },
        { name: "idChecked", label: "I checked the holder's ID.", type: "checkbox", required: true },
        { name: "holders", label: "Cardholders Who Came", type: "select", required: true, initial: "1", options: [{ value: "1", label: "One" }, { value: "2", label: "Two" }] },
        { name: "companions", label: "Companions", type: "number", required: true, initial: "0" },
        { name: "reEntry", label: "Re-entry of an overnight guest (no fee)", type: "checkbox" }] },
      { key: "refuse", label: "Refused Entry", danger: true, fields: [cardField, { name: "who", label: "Who Was Refused", placeholder: "Name of the person refused", type: "text", required: true }, { name: "reason", label: "Reason", placeholder: "Why was entry refused?", type: "textarea", required: true }] },
      ...(supervisor ? [{ key: "close", label: "Close The Day", description: "A closed day can no longer be changed.", fields: [{ name: "date", label: "Date", type: "date" as const, required: true, initial: today() }, { name: "tickets", label: "Tickets Counted", type: "number" as const, required: true }, { name: "cash", label: "Cash", type: "number" as const, required: true, initial: "0" }, { name: "card", label: "Card Payments", type: "number" as const, required: true, initial: "0" }, { name: "ewallet", label: "E-wallet", type: "number" as const, required: true, initial: "0" }, { name: "note", label: "Note If Tickets Or Money Differ", placeholder: "Two tickets short, counted twice with the guard", type: "textarea" as const }] }] : []),
    ],
    rows: [
      ...visits.map((item) => ({
        id: item.id, title: item.data.name, kind: item.status === "refused" ? "Refused" : "Visit", date: item.date, status: humanize(item.status) + (item.data.secondVisit ? " · second visit today" : ""),
        summary: item.status === "refused" ? item.data.reason ?? "" : `${item.data.holders} holder(s), ${item.data.companions} companion(s), ${formatPeso(item.data.feeCentavos)}`,
        details: [{ label: "Slip", value: item.data.slip }, { label: "Time", value: item.data.time }, { label: "Void reason", value: item.data.voidReason ?? "" }],
        slip: item.status === "refused" ? undefined : slipText(item.data, item.date),
        actions: enabled() && supervisor && item.status === "entered" && item.date === today() && !shut.has(item.date)
          ? [{ key: "void", label: "Void Visit", danger: true, fields: [{ name: "reason", label: "Reason", placeholder: "Why is this visit voided?", type: "textarea" as const, required: true }] }] : [],
      })),
      ...closes.map((item) => ({ id: item.id, title: `Day closed ${formatDate(item.date)}`, kind: "Day Close", date: item.date, status: "Closed", summary: `${item.data.visits} visit(s), ${item.data.tickets} ticket(s), ${formatPeso(item.data.collectedCentavos ?? 0)} of ${formatPeso(item.data.dueCentavos ?? 0)}`, details: [{ label: "Note", value: item.data.note }], actions: [] })),
    ],
  };
}

export async function act(actor: Actor, input: VipActionInput): Promise<VipActionResult> {
  if (!enabled()) throw conflict("entrance_off", "The entrance desk is not switched on yet.");
  if (input.action === "close") {
    requireOperation(actor, "vip.entrance.supervise");
    const date = dateValue(input, "date", "the date");
    if (date > today()) throw invalid("That day has not happened yet.", { date: "Choose today or earlier." });
    const entered = (await loadRecords<Visit>("visit")).filter((item) => item.date === date && item.status === "entered");
    const visits = entered.length;
    const dueCentavos = entered.reduce((sum, item) => sum + item.data.feeCentavos, 0);
    const collectedCentavos = money(input, "cash", "the cash") + money(input, "card", "the card payments") + money(input, "ewallet", "the e-wallet");
    const tickets = count(input, "tickets", "the tickets counted");
    const note = text(input, "note", "a note", false);
    if ((tickets !== visits || collectedCentavos !== dueCentavos) && !note) throw invalid(`The system has ${visits} visit(s) and ${formatPeso(dueCentavos)} to collect. Explain the difference.`, { note: "Required when it does not balance." });
    await save(actor, [insertFx("row", actor, { kind: "entrance_close", key: `close:entrance:${date}`, status: "closed", date, data: { visits, tickets, note, dueCentavos, collectedCentavos } })],
      [audit(BUSINESS_AUDIT_ACTIONS.ENTRANCE_DAY_CLOSED, date, "membership", { newValue: `${visits} visits, ${tickets} tickets`, reason: note || undefined })], "That day is already closed.");
    return { message: "Day closed." };
  }
  if (input.action === "void") {
    requireOperation(actor, "vip.entrance.supervise");
    const visit = await findRecord<Visit>(input.id, "visit");
    if (visit.status !== "entered" || visit.date !== today() || await closed(visit.date)) throw conflict("not_voidable", "Only today's visit on an open day can be voided.");
    const reason = text(input, "reason", "the reason");
    await save(actor, [updateFx("row", visit, "voided", { ...visit.data, voidReason: reason })], [audit(BUSINESS_AUDIT_ACTIONS.ENTRANCE_VOIDED, visit.membershipRef ?? visit.id, "membership", { displayReference: visit.data.slip, reason })]);
    return { message: "Visit voided." };
  }
  requireOperation(actor, "vip.entrance.record");
  if (await closed(today())) throw conflict("day_closed", "Today is already closed.");
  const qr = text(input, "qr", "the QR", false);
  const membershipId = qr ? (await resolveCard(actor, qr)).membershipId : text(input, "card", "the card", input.action === "visit");
  const found = membershipId ? await card(actor, membershipId) : null;
  if (input.action === "refuse") {
    const visit: Visit = { slip: await nextNumber("visit", "EN"), vipNumber: found?.membership.cardId ?? "", name: text(input, "who", "who was refused"), holders: 0, companions: 0, feeCentavos: 0, waivedCentavos: 0, secondVisit: false, reEntry: false, time: manilaTime(), reason: text(input, "reason", "the reason") };
    await save(actor, [insertFx("row", actor, { kind: "visit", key: visit.slip, status: "refused", membershipId: membershipId || undefined, data: visit })], [audit(BUSINESS_AUDIT_ACTIONS.ENTRANCE_REFUSED, membershipId || visit.slip, "membership", { displayReference: visit.slip, reason: visit.reason })], "Try again: that slip number was just used.");
    return { message: "Refusal recorded." };
  }
  if (input.action !== "visit" || !found) throw invalid("Choose a card.", { card: "Choose a card or scan its QR." });
  const { membership, contract, name } = found;
  if (membership.status !== "active" || membership.cardState?.stopped || membership.financialHold || !membership.validityEndDate || membership.validityEndDate < today()) {
    throw conflict("card_unusable", "This card cannot be used today. Record it under Refused Entry.");
  }
  if (input.values["idChecked"] !== "true") throw invalid("Check the holder's ID first.", { idChecked: "Required." });
  const holders = count(input, "holders", "the cardholders", 1, 2);
  if (holders === 2 && !contract.benefits?.supplementaryHolders) throw invalid("This card has one cardholder.", { holders: "One cardholder only." });
  const companions = count(input, "companions", "the companions", 0, 100);
  const reEntry = input.values["reEntry"] === "true";
  const { value: setting } = await loadSetting("entrance", FEE_DEFAULT);
  const fee = setting.fees.filter((item) => item.from <= today()).sort((a, b) => b.from.localeCompare(a.from))[0];
  if (!fee) throw conflict("no_fees", "Add the entrance fees in VIP Settings first.");
  const privileged = companionNow(membership.cardState?.companion, today()) === "active";
  const { value: hotel } = await loadSetting("hotel", { holidays: [] as string[] });
  const full = nightBucket(today(), hotel.holidays) === "weekend" ? fee.weekendCentavos : fee.weekdayCentavos;
  const discount = privileged ? Math.floor((full * (contract.benefits?.vipDiscountPercent ?? 0)) / 100) : 0;
  const due = reEntry ? 0 : companions * (full - discount);
  const secondVisit = (await loadRecords<Visit>("visit", { membershipId })).some((item) => item.date === today() && item.status === "entered");
  const visit: Visit = { slip: await nextNumber("visit", "EN"), vipNumber: membership.cardId!, name, holders, companions, feeCentavos: due, waivedCentavos: (holders + companions) * full - due, secondVisit, reEntry, time: manilaTime() };
  await save(actor, [insertFx("row", actor, { kind: "visit", key: visit.slip, status: "entered", membershipId, data: visit })], [audit(BUSINESS_AUDIT_ACTIONS.ENTRANCE_RECORDED, membershipId, "membership", { displayReference: visit.slip, newValue: `${holders} holders, ${companions} companions` })], "Try again: that slip number was just used.");
  return { message: secondVisit ? "Recorded. This card already came in today." : "Visit recorded.", slip: slipText(visit, today()) };
}
