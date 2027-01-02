import "server-only";
import type { VipActionInput, VipActionResult, VipView } from "@/data/contracts/vip-work";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { activeRoles } from "@/modules/identity/active-roles";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { looksLikeCardCode } from "@/modules/customer-portal/card-code";
import { companionFee, companionNow, nightBucket } from "@/modules/vip-work/rules";
import { composeCustomerName } from "@/modules/customers/rules";
import { addDaysToDate, manilaDateOf } from "@/shared/lib/dates";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import { formatPeso } from "@/shared/lib/money";
import type { Actor } from "@/server/auth/actor";
import { requireOperation } from "@/server/auth/authorize";
import { loadProducts } from "@/server/repositories/catalog";
import { resolveCardCode } from "@/server/services/card-scan";
import { resolveCard } from "@/server/services/card-service";
import { loadHolidayDates } from "@/server/repositories/booking";
import { assertSecondPerson, conflict, invalid, today } from "@/server/services/common";
import { manilaTime, PAPER_FIELDS, paperProblem, paperReason, paperSlip } from "@/server/services/vip-work/paper";
import {
  audit, card, count, dateValue, findRecord, insertFx, loadRecords, loadSetting, money, nextNumber, noCards, problemOf, save, switchedOn, text, updateFx, visibleCards, visibleMemberships,
} from "@/server/services/vip-work/store";

export type FeeSetting = { fees: { weekdayCentavos: number; weekendCentavos: number; from: string }[] };
export const FEE_DEFAULT: FeeSetting = { fees: [] };

export type Visit = { slip: string; vipNumber: string; name: string; holders: number; companions: number; feeCentavos: number; waivedCentavos: number; secondVisit: boolean; reEntry: boolean; time: string; departure?: string; originalSlip?: string; reason?: string; voidReason?: string; paidBy?: PayMethod; cashier?: string; level?: string;
  /** Written on paper while the system was down. The fee is the one on the paper; `expectedCentavos` is the fee of that day. */
  encodedLater?: boolean; expectedCentavos?: number; paperPayment?: string; note?: string };
export const PAY_METHODS = { cash: "Cash", card: "Card", ewallet: "E-wallet" } as const;
export type PayMethod = keyof typeof PAY_METHODS;
export const PAY_OPTIONS = Object.entries(PAY_METHODS).map(([value, label]) => ({ value, label }));
type Close = { visits: number; tickets: number; note: string; dueCentavos?: number; collectedCentavos?: number };

const enabled = () => switchedOn("AFHOMES_ENTRANCE_LIVE");
/** Whoever recorded a visit does not mark it paid; a Super Administrator may (owner, 2026-12-29). */
const mayPay = (actor: Actor, recordedBy: string) => recordedBy !== actor.userId || activeRoles(actor.identity).includes("super_admin");
const closed = async (date: string) => (await loadRecords<Close>("entrance_close")).some((item) => item.date === date);

const slipText = (visit: Visit, date: string) => [
  `AFhomes entrance slip ${visit.slip}`, `${formatDate(date)} ${visit.time}`, `Member: ${visit.name} (${visit.vipNumber})`,
  `Cardholders: ${visit.holders}  Companions: ${visit.companions}`, `To pay: ${formatPeso(visit.feeCentavos)}`,
  ...(visit.departure ? [`Overnight until ${formatDate(visit.departure)}`] : []),
  ...(visit.originalSlip ? [`Re-entry of slip ${visit.originalSlip}`] : []),
].join("\n");

const ticketOf = ({ slip, time, name, vipNumber, level = "", holders, companions, feeCentavos, departure, originalSlip }: Visit, date: string) =>
  ({ slip, date, time, name, vipNumber, level, holders, companions, feeCentavos, ...(departure ? { departure } : {}), ...(originalSlip ? { originalSlip } : {}) });

const many = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** The visit's facts for the side panel; empty ones are left out. */
const visitDetails = (visit: Visit) => [
  ...(visit.reason ? [{ label: "Reason", value: visit.reason }] : [
    { label: "To Pay", value: visit.feeCentavos ? formatPeso(visit.feeCentavos) : "Free" },
    { label: "Guests", value: String(visit.holders + visit.companions) },
    { label: "Companions", value: String(visit.companions) },
  ]),
  { label: "Slip", value: visit.slip }, { label: "Time", value: visit.time },
  { label: "Overnight Until", value: visit.departure ? formatDate(visit.departure) : "" },
  { label: "Re-entry Of", value: visit.originalSlip ?? "" },
  { label: "Paid On Paper", value: visit.paperPayment ?? "" },
  { label: "Fee That Day", value: visit.expectedCentavos === undefined || visit.expectedCentavos === visit.feeCentavos ? "" : formatPeso(visit.expectedCentavos) },
  { label: "Note", value: visit.note ?? "" },
  { label: "Void Reason", value: visit.voidReason ?? "" },
].filter((item) => item.value);

type Card = Awaited<ReturnType<typeof card>>;

/** Companions get the card's discount only while the companion privilege is active. */
const discountOf = (membership: Card["membership"], contract: Card["contract"], date = today()) =>
  companionNow(membership.cardState?.companion, date) === "active" ? contract.benefits?.vipDiscountPercent ?? 0 : 0;

/** The overnight visit a re-entry can be recorded against. */
const overnight = (visits: Awaited<ReturnType<typeof loadRecords<Visit>>>) =>
  visits.filter((item) => item.status === "entered" && !item.data.reEntry && (item.data.departure ?? "") >= today());

/** A visit is voided on the day it was recorded; one from a paper slip, on the day it was encoded. */
const recordedOn = (visit: { date: string; createdAt: string; data: Visit }) => (visit.data.encodedLater ? manilaDateOf(visit.createdAt) : visit.date);

/** The full fee for one person on a date. */
async function feeOn(date = today()): Promise<number | null> {
  const [{ value: setting }, holidays] = await Promise.all([loadSetting("entrance", FEE_DEFAULT), loadHolidayDates()]);
  const fee = setting.fees.filter((item) => item.from <= date).sort((a, b) => b.from.localeCompare(a.from))[0];
  if (!fee) return null;
  return nightBucket(date, holidays) === "weekend" ? fee.weekendCentavos : fee.weekdayCentavos;
}

/** One day's totals from its recorded visits. */
function dayOf(date: string, visits: Awaited<ReturnType<typeof loadRecords<Visit>>>) {
  const entered = visits.filter((item) => item.date === date && item.status === "entered");
  const sum = (items: typeof entered) => items.reduce((total, item) => total + item.data.feeCentavos, 0);
  const paid = (method: PayMethod) => sum(entered.filter((item) => item.data.paidBy === method));
  return {
    visits: entered.length,
    // One ticket per person, not per visit; re-entries get tickets too.
    tickets: entered.reduce((total, item) => total + item.data.holders + item.data.companions, 0),
    dueCentavos: sum(entered), cashCentavos: paid("cash"), cardCentavos: paid("card"), ewalletCentavos: paid("ewallet"),
    unpaid: entered.filter((item) => item.data.feeCentavos > 0 && !item.data.paidBy).map((item) => ({ slip: item.data.slip, name: item.data.name, feeCentavos: item.data.feeCentavos })),
  };
}

/** Card holders and birthdays go only to people who record visits; open days only to supervisors. */
async function deskOf(actor: Actor, visits: Awaited<ReturnType<typeof loadRecords<Visit>>>, shut: Set<string>): Promise<VipView["desk"]> {
  const record = hasOperationPermission(actor.identity, "vip.entrance.record");
  const open = hasOperationPermission(actor.identity, "vip.entrance.supervise")
    ? [...new Set([...visits.filter((item) => item.status === "entered").map((item) => item.date), today()])].filter((date) => !shut.has(date)).sort() : [];
  const days = open.map((date) => {
    const { tickets, cardCentavos, ewalletCentavos, unpaid } = dayOf(date, visits);
    return { date, tickets, cardCentavos, ewalletCentavos, unpaid };
  });
  const [found, products, feeCentavos] = await Promise.all([record ? visibleMemberships(actor) : [], loadProducts(), feeOn()]);
  const cards = found.map(({ membership, contract, customer }) => {
    const extra = contract.benefits?.supplementaryHolders ? customer?.supplementaryHolder : null;
    const name = customer?.displayName ?? "Unknown customer";
    const stay = overnight(visits.filter((item) => item.membershipRef === membership.id))[0];
    return {
      membershipId: membership.id, name, vipNumber: membership.cardId!,
      level: products.find((item) => item.code === membership.productCode)?.name ?? membership.productCode,
      holders: [{ name, born: customer?.dateOfBirth ?? null }, ...(contract.benefits?.supplementaryHolders ? [{ name: extra ? composeCustomerName(extra) : "Second cardholder", born: extra?.dateOfBirth ?? null }] : [])],
      validUntil: membership.validityEndDate ?? null, problem: problemOf(membership), discountPercent: discountOf(membership, contract),
      ...(stay ? { stay: { until: stay.data.departure!, holders: stay.data.holders, companions: stay.data.companions } } : {}),
    };
  });
  return { today: today(), feeCentavos, days, cards: cards.sort((left, right) => left.name.localeCompare(right.name)) };
}

export async function view(actor: Actor): Promise<VipView> {
  const [cards, visits, closes] = await Promise.all([visibleCards(actor), loadRecords<Visit>("visit"), loadRecords<Close>("entrance_close")]);
  const cardField = { name: "card", label: "Card (or scan its QR below)", type: "select" as const, options: cards.map((item) => ({ value: item.membershipId, label: item.label })) };
  const shut = new Set(closes.map((item) => item.date));
  const supervisor = hasOperationPermission(actor.identity, "vip.entrance.supervise");
  const record = hasOperationPermission(actor.identity, "vip.entrance.record");
  const cashier = hasOperationPermission(actor.identity, "vip.counter.collect");
  const voidable = (item: (typeof visits)[number]) => enabled() && supervisor && item.status === "entered" && recordedOn(item) === today() && !shut.has(item.date);
  return {
    enabled: enabled(),
    notice: noCards(actor, cards),
    ...(enabled() ? { desk: await deskOf(actor, visits, shut) } : {}),
    forms: !enabled() ? [] : [
      ...(record ? [{ key: "visit", label: "Record Visit", fields: [cardField, { name: "qr", label: "Card QR Code", placeholder: "Scan or paste the card QR code", type: "text" as const },
        { name: "idChecked", label: "I checked the holder's ID.", type: "checkbox" as const, required: true },
        { name: "holders", label: "Cardholders Who Came", type: "select" as const, required: true, initial: "1", options: [{ value: "1", label: "One" }, { value: "2", label: "Two" }] },
        { name: "companions", label: "Companions", type: "number" as const, required: true, initial: "0" },
        { name: "departure", label: "Overnight Until (If Staying)", type: "date" as const },
        { name: "reEntry", label: "Re-entry of an overnight guest (no fee)", type: "checkbox" as const }] }] : []),
      ...(supervisor ? [{ key: "close", label: "Close Day", description: "A closed day can no longer be changed.", fields: [{ name: "date", label: "Date", type: "date" as const, required: true, initial: today() }, { name: "tickets", label: "Tickets Counted", type: "number" as const, required: true }, { name: "cash", label: "Cash", type: "number" as const, required: true, initial: "0" }, { name: "card", label: "Card Payments", type: "number" as const, required: true, initial: "0" }, { name: "ewallet", label: "E-wallet", type: "number" as const, required: true, initial: "0" }, { name: "note", label: "Note If Tickets Or Money Differ", placeholder: "Two tickets short, counted twice with the guard", type: "textarea" as const }] },
      { key: "paper-visit", label: "Encode Paper Visit", description: "For visits written on paper while the system was down. Another person marks the visit paid.", fields: [
        { name: "card", label: "Card", type: "select" as const, required: true, options: cardField.options, scan: true }, ...PAPER_FIELDS,
        { name: "holders", label: "Cardholders Who Came", type: "select" as const, required: true, initial: "1", options: [{ value: "1", label: "One" }, { value: "2", label: "Two" }] },
        { name: "companions", label: "Companions", type: "number" as const, required: true, initial: "0" },
        { name: "departure", label: "Overnight Until (If Staying)", type: "date" as const },
        { name: "amount", label: "Amount On The Paper Slip (pesos)", type: "number" as const, required: true, initial: "0" },
        { name: "method", label: "Paid By", type: "select" as const, required: true, initial: "none", options: [{ value: "none", label: "Not paid" }, ...PAY_OPTIONS] },
        { name: "cashier", label: "Cashier On The Paper Slip", placeholder: "Name written on the slip", type: "text" as const },
        { name: "note", label: "Note If The Amount Differs", placeholder: "Why is the amount not the fee of that day?", type: "textarea" as const }] }] : []),
    ],
    rows: [
      ...visits.map((item) => ({
        id: item.id, title: item.data.name, kind: item.status === "refused" ? "Refused" : "Visit", date: item.date,
        status: (item.status === "entered" && item.data.feeCentavos > 0 ? (item.data.paidBy ? `Paid · ${PAY_METHODS[item.data.paidBy]}` : "Waiting For Payment") : humanize(item.status)) + (item.data.secondVisit ? (item.data.encodedLater ? " · second visit that day" : " · second visit today") : "") + (item.data.encodedLater ? " · encoded later" : ""),
        summary: item.status === "refused" ? item.data.reason ?? "" : `${many(item.data.holders + item.data.companions, "guest")} · ${item.data.feeCentavos ? formatPeso(item.data.feeCentavos) : "Free"}`,
        details: [...visitDetails(item.data), ...(voidable(item) && !mayPay(actor, item.createdByUser) ? [{ label: "To Void", value: "You recorded this visit. Another person must void it." }] : [])],
        slip: item.status === "refused" ? undefined : slipText(item.data, item.date),
        ticket: item.status === "refused" ? undefined : ticketOf(item.data, item.date),
        actions: [
          ...(enabled() && item.status === "entered" && item.data.feeCentavos > 0 && !shut.has(item.date) && mayPay(actor, item.createdByUser) && (item.data.paidBy ? supervisor : cashier)
            ? [{ key: "pay", label: item.data.paidBy ? "Change Payment" : "Mark Paid", fields: [{ name: "method", label: "Paid By", type: "select" as const, required: true, initial: item.data.paidBy ?? "cash", options: PAY_OPTIONS }] }] : []),
          ...(voidable(item) && mayPay(actor, item.createdByUser)
            ? [{ key: "void", label: "Void Visit", danger: true, fields: [{ name: "reason", label: "Reason", placeholder: "Why is this visit voided?", type: "textarea" as const, required: true }] }] : []),
        ],
      })),
      ...closes.map((item) => ({ id: item.id, title: `Day closed ${formatDate(item.date)}`, kind: "Day Close", date: item.date, status: "Closed", summary: `${many(item.data.tickets, "ticket")} · ${formatPeso(item.data.collectedCentavos ?? 0)} of ${formatPeso(item.data.dueCentavos ?? 0)}`, details: [{ label: "Note", value: item.data.note }], actions: [] })),
    ],
  };
}

const levelOf = async (membership: Card["membership"]) => (await loadProducts()).find((item) => item.code === membership.productCode)?.name ?? membership.productCode;

/** How many people came on the card. */
function guestsOf(input: VipActionInput, contract: Card["contract"]) {
  const holders = count(input, "holders", "the cardholders", 1, 2);
  if (holders === 2 && !contract.benefits?.supplementaryHolders) throw invalid("This card has one cardholder.", { holders: "One cardholder only." });
  return { holders, companions: count(input, "companions", "the companions", 0, 100) };
}

/** The last day of an overnight stay that began on `date`, or an empty text. */
function departureOf(input: VipActionInput, date: string): string {
  if (!text(input, "departure", "the departure date", false)) return "";
  const departure = dateValue(input, "departure", "the departure date");
  if (departure <= date) throw invalid(date === today() ? "An overnight stay ends after today." : "An overnight stay ends after the day of the visit.", { departure: "Choose a later date." });
  if (departure > addDaysToDate(date, 30)!) throw invalid("An overnight stay can be at most 30 days. Check the departure date.", { departure: "Within 30 days." });
  return departure;
}

/**
 * A visit written on paper during an outage, with the facts of that day. The payment on the paper is only noted: the visit waits
 * for payment, so another person still marks it paid. A closed day never changes.
 */
async function encodeVisit(actor: Actor, input: VipActionInput): Promise<VipActionResult> {
  requireOperation(actor, "vip.entrance.supervise");
  const { membership, contract, name } = await card(actor, text(input, "card", "the card"));
  const slip = paperSlip(input);
  const { number, date, time } = slip;
  if (await closed(date)) throw conflict("day_closed", "That day is already closed.");
  const problem = paperProblem(membership, date);
  if (problem) throw conflict("card_unusable", `${problem}, so it could not be used on ${formatDate(date)}. Check the card and the date on the paper slip. If both are right, tell the Administrator.`);
  const { holders, companions } = guestsOf(input, contract);
  const departure = departureOf(input, date);
  const full = await feeOn(date);
  if (full === null) throw conflict("no_fees", "VIP Settings has no entrance fee for that date.");
  const expectedCentavos = companions * companionFee(full, discountOf(membership, contract, date));
  const feeCentavos = money(input, "amount", "the amount");
  const note = text(input, "note", "a note", false);
  if (feeCentavos !== expectedCentavos && !note) throw invalid(`The fee that day was ${formatPeso(expectedCentavos)}. Explain the difference.`, { note: "Required when the amount differs." });
  const method = input.values["method"] || "none";
  if (method !== "none" && !Object.hasOwn(PAY_METHODS, method)) throw invalid("Choose Not paid, Cash, Card or E-wallet.", { method: "Choose one." });
  const paperPayment = method === "none" ? "" : [PAY_METHODS[method as PayMethod], text(input, "cashier", "the cashier", false)].filter(Boolean).join(", ");
  const secondVisit = (await loadRecords<Visit>("visit", { membershipId: membership.id })).some((item) => item.status === "entered" && item.date === date);
  const visit: Visit = {
    slip: `PAPER-EN-${number}`, level: await levelOf(membership), vipNumber: membership.cardId!, name, holders, companions, feeCentavos, expectedCentavos, waivedCentavos: Math.max(0, (holders + companions) * full - feeCentavos),
    secondVisit, reEntry: false, time, encodedLater: true, ...(departure ? { departure } : {}), ...(paperPayment ? { paperPayment } : {}), ...(note ? { note } : {}),
  };
  await save(actor, [insertFx("row", actor, { kind: "visit", key: `paper:entrance:${number}`, status: "entered", date, membershipId: membership.id, data: visit })],
    [audit(BUSINESS_AUDIT_ACTIONS.ENTRANCE_RECORDED, membership.id, "membership", { displayReference: visit.slip, newValue: `${holders} holders, ${companions} companions`, reason: paperReason(slip) })], "That paper slip number is already encoded.");
  return { message: secondVisit ? "Paper visit encoded. This card already came in that day." : "Paper visit encoded." };
}

export async function act(actor: Actor, input: VipActionInput): Promise<VipActionResult> {
  if (!enabled()) throw conflict("entrance_off", "The entrance desk is not switched on yet.");
  // "count" only tells the supervisor what the app recorded, after they have counted; "close" checks it all again.
  if (input.action === "close" || input.action === "count") {
    requireOperation(actor, "vip.entrance.supervise");
    const date = dateValue(input, "date", "the date");
    if (date > today()) throw invalid("That day has not happened yet.", { date: "Choose today or earlier." });
    const day = dayOf(date, await loadRecords<Visit>("visit"));
    if (input.action === "count") {
      if (await closed(date)) throw conflict("day_closed", "That day is already closed.");
      return { message: "Counted.", expected: { cashCentavos: day.cashCentavos } };
    }
    // Card and e-wallet come from what the ticket window marked paid; only the cash is counted by hand.
    const collectedCentavos = money(input, "cash", "the cash") + day.cardCentavos + day.ewalletCentavos;
    const note = text(input, "note", "a note", false);
    const { visits, tickets, dueCentavos } = day;
    if ((day.unpaid.length || collectedCentavos !== dueCentavos) && !note) {
      throw invalid(day.unpaid.length ? `${day.unpaid.length} guest(s) are not marked paid. Explain why.` : "The cash does not match. Explain the difference.", { note: "Required when it does not balance." });
    }
    await save(actor, [insertFx("row", actor, { kind: "entrance_close", key: `close:entrance:${date}`, status: "closed", date, data: { visits, tickets, note, dueCentavos, collectedCentavos } })],
      [audit(BUSINESS_AUDIT_ACTIONS.ENTRANCE_DAY_CLOSED, date, "membership", { newValue: `${visits} visits, ${tickets} tickets`, reason: note || undefined })], "That day is already closed.");
    return { message: "Day closed." };
  }
  if (input.action === "pay") {
    const visit = await findRecord<Visit>(input.id, "visit");
    requireOperation(actor, visit.data.paidBy ? "vip.entrance.supervise" : "vip.counter.collect");
    if (visit.status !== "entered" || visit.data.feeCentavos <= 0) throw conflict("nothing_to_pay", "This visit has nothing to pay.");
    if (await closed(visit.date)) throw conflict("day_closed", "That day is already closed.");
    if (!mayPay(actor, visit.createdByUser)) throw conflict("same_person", "The person who recorded the visit cannot mark it paid.");
    const method = text(input, "method", "how it was paid") as PayMethod;
    if (!Object.hasOwn(PAY_METHODS, method)) throw invalid("Choose Cash, Card or E-wallet.", { method: "Choose one." });
    await save(actor, [updateFx("row", visit, visit.status, { ...visit.data, paidBy: method, cashier: actor.userId })],
      [audit(BUSINESS_AUDIT_ACTIONS.ENTRANCE_PAID, visit.membershipRef ?? visit.id, "membership", { displayReference: visit.data.slip, newValue: `${formatPeso(visit.data.feeCentavos)} ${PAY_METHODS[method]}` })]);
    return { message: "Marked paid." };
  }
  if (input.action === "void") {
    requireOperation(actor, "vip.entrance.supervise");
    const visit = await findRecord<Visit>(input.id, "visit");
    if (visit.status !== "entered" || recordedOn(visit) !== today() || await closed(visit.date)) throw conflict("not_voidable", "Only today's visit on an open day can be voided.");
    const reason = text(input, "reason", "the reason");
    assertSecondPerson(actor, visit.createdByUser, reason);
    if ((await loadRecords<Visit>("visit")).some((item) => item.status === "entered" && item.data.originalSlip === visit.data.slip)) throw conflict("has_re_entry", "Void the free re-entry of this visit first.");
    await save(actor, [updateFx("row", visit, "voided", { ...visit.data, voidReason: reason })], [audit(BUSINESS_AUDIT_ACTIONS.ENTRANCE_VOIDED, visit.membershipRef ?? visit.id, "membership", { displayReference: visit.data.slip, reason })]);
    return { message: "Visit voided." };
  }
  if (input.action === "paper-visit") return encodeVisit(actor, input);
  // Supervisors scan a card for a paper slip.
  if (input.action !== "scan" || !hasOperationPermission(actor.identity, "vip.entrance.supervise")) requireOperation(actor, "vip.entrance.record");
  // A scanned code from the member's app or from the printed card; it only finds the card.
  if (input.action === "scan") {
    const code = text(input, "qr", "the QR");
    const scanned = looksLikeCardCode(code) ? (await resolveCardCode(code)).membership.id : (await resolveCard(actor, code)).membershipId;
    await card(actor, scanned);
    return { message: "Card found.", card: scanned };
  }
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
  if (problemOf(membership)) {
    throw conflict("card_unusable", "This card cannot be used today. Record it under Refused Entry.");
  }
  if (input.values["idChecked"] !== "true") throw invalid("Check the holder's ID first.", { idChecked: "Required." });
  const { holders, companions } = guestsOf(input, contract);
  const reEntry = input.values["reEntry"] === "true";
  const full = await feeOn();
  if (full === null) throw conflict("no_fees", "Add the entrance fees in VIP Settings first.");
  const due = reEntry ? 0 : companions * companionFee(full, discountOf(membership, contract));
  const departure = reEntry ? "" : departureOf(input, today());
  const earlier = (await loadRecords<Visit>("visit", { membershipId })).filter((item) => item.status === "entered");
  // A re-entry is free only against an overnight visit of this card, for no more people than it recorded.
  const stay = reEntry ? overnight(earlier).find((item) => holders <= item.data.holders && companions <= item.data.companions) : undefined;
  if (reEntry && !stay) throw conflict("no_overnight_visit", "No overnight visit on this card covers this re-entry. Record it as a new visit.");
  const secondVisit = earlier.some((item) => item.date === today());
  const level = await levelOf(membership);
  const visit: Visit = { slip: await nextNumber("visit", "EN"), level, vipNumber: membership.cardId!, name, holders, companions, feeCentavos: due, waivedCentavos: reEntry ? 0 : (holders + companions) * full - due, secondVisit, reEntry, time: manilaTime(), ...(departure ? { departure } : {}), ...(stay ? { originalSlip: stay.data.slip } : {}) };
  await save(actor, [insertFx("row", actor, { kind: "visit", key: visit.slip, status: "entered", membershipId, data: visit })], [audit(BUSINESS_AUDIT_ACTIONS.ENTRANCE_RECORDED, membershipId, "membership", { displayReference: visit.slip, newValue: `${holders} holders, ${companions} companions` })], "Try again: that slip number was just used.");
  return { message: secondVisit ? "Recorded. This card already came in today." : "Visit recorded.", slip: slipText(visit, today()), ticket: ticketOf(visit, today()) };
}
