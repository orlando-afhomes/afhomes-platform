import "server-only";
import type { VipActionInput, VipActionResult, VipView } from "@/data/contracts/vip-work";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { pesosToCentavos, POS_DEFAULT, posDate, readCsv, type PosDateFormat } from "@/modules/stay-points/pos-csv";
import { checkPosLines, nightBucket, type PosLine } from "@/modules/vip-work/rules";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import { formatPeso } from "@/shared/lib/money";
import type { Actor } from "@/server/auth/actor";
import { requireOperation } from "@/server/auth/authorize";
import { loadHolidayDates } from "@/server/repositories/booking";
import { loadMembership } from "@/server/repositories/records";
import { assertSecondPerson, conflict, invalid, notFound, nowIso, today } from "@/server/services/common";
import type { PayMethod } from "@/server/services/vip-work/entrance";
import { collectedLate, collectStay, hotelFindings, hotelOn, hotelSlips, paymentRows, unpaidStays, type DeskStay } from "@/server/services/vip-work/hotel-payment";
import { findCard } from "@/server/services/vip-work/scan";
import { holdReturned } from "@/server/services/stay-ledger";
import type { PointsSlip } from "@/server/services/vip-work/movement";
import { allocate, availablePoints, lockCard } from "@/server/services/vip-work/points";
import {
  audit, card, count, dateValue, findRecord, insertFx, loadRecords, loadSetting, mayDecide, money, nextNumber, noCards, problemOf, save, switchedOn, text, updateFx, visibleCards, type Fx,
} from "@/server/services/vip-work/store";

export type CounterSetting = { counters: { name: string; hasOfficer: boolean; hotelDesk?: boolean }[]; officers?: string[] };
export const COUNTER_DEFAULT: CounterSetting = { counters: [] };

export type Slip = PointsSlip & { number: string; vipNumber: string; name: string; counter: string; amountCentavos: number; officer: string; cashier?: string; method?: string; collectedCentavos?: number; voidReason?: string; encodedLater?: boolean; actualTime?: string };
type Pad = { padNumber: string; first: number; last: number; issuedTo: string; returnedOn?: string };
export type Check = { problems: string[]; note: string; lines?: PosLine[]; asOf?: string };

const enabled = () => switchedOn("AFHOMES_COUNTER_LIVE");

const slipText = (slip: Slip, date: string) => [`AFhomes VIP slip ${slip.number}`, formatDate(date), `Member: ${slip.name} (${slip.vipNumber})`, `Counter: ${slip.counter}`, slip.bucket ? `Paid with ${slip.amountCentavos / 100} ${slip.bucket} points` : `VIP discount: ${formatPeso(slip.amountCentavos)}`].join("\n");

export async function view(actor: Actor): Promise<VipView> {
  const [cards, { value: setting }, slips, pads, checks, hotelPayments] = await Promise.all([
    visibleCards(actor), loadSetting("counter", COUNTER_DEFAULT), loadRecords<Slip>("slip"), loadRecords<Pad>("pad"), loadRecords<Check>("counter_check"), paymentRows(actor),
  ]);
  const can = (operation: "vip.counter.approve" | "vip.counter.collect" | "vip.counter.supervise" | "vip.accounting") => hasOperationPermission(actor.identity, operation);
  const collectable = (item: (typeof slips)[number]) => enabled() && item.status === "approved" && can("vip.counter.collect");
  const voidable = (item: (typeof slips)[number]) => enabled() && item.status !== "voided" && item.date === today() && can("vip.counter.supervise");
  const cardField = { name: "card", label: "Card", type: "select" as const, required: true, scan: true, options: cards.map((item) => ({ value: item.membershipId, label: item.label })) };
  const counterField = { name: "counter", label: "Counter", type: "select" as const, required: true, options: setting.counters.map((item) => ({ value: item.name, label: item.name })) };
  return {
    enabled: enabled() || hotelOn(),
    notice: setting.counters.length || !enabled() ? noCards(actor, cards) : "Add the counters in VIP Settings first.",
    forms: !enabled() ? [] : [
      ...(can("vip.counter.approve") || can("vip.counter.collect") ? [{ key: "slip", label: "New Slip", description: "A counter with a VIP Officer needs the officer's approval.", fields: [cardField, counterField, { name: "type", label: "VIP Benefit", type: "select" as const, required: true, initial: "discount", options: [{ value: "discount", label: "VIP discount" }, ...(setting.counters.some((item) => item.hotelDesk) ? [{ value: "points", label: "Pay with Stay Points (rooms only, 1 point = 1 peso)" }] : [])] }, { name: "amount", label: "Discount Or Points (pesos)", type: "number" as const, required: true },
        { name: "idChecked", label: "I checked the member's photo ID.", type: "checkbox" as const, required: true }] }] : []),
      ...(can("vip.counter.supervise") ? [
        { key: "pad", label: "Register Paper Pad", fields: [{ name: "padNumber", label: "Pad Number", placeholder: "Number printed on the paper pad", type: "text" as const, required: true }, { name: "first", label: "First Slip Number", type: "number" as const, required: true }, { name: "last", label: "Last Slip Number", type: "number" as const, required: true }, { name: "issuedTo", label: "Given To", placeholder: "Name of the cashier or officer", type: "text" as const, required: true }] },
        { key: "paper", label: "Encode Paper Slip", description: "For slips written while the system was down. Points are not accepted then.", fields: [cardField, counterField, { name: "number", label: "Paper Slip Number", type: "number" as const, required: true }, { name: "date", label: "Date", type: "date" as const, required: true }, { name: "time", label: "Time", placeholder: "14:30", type: "text" as const, required: true }, { name: "amount", label: "VIP Discount (pesos)", type: "number" as const, required: true }] },
      ] : []),
      ...(can("vip.accounting") ? [
        { key: "pos-check", label: "Check POS Lines", description: "Columns: Date, Time, Counter, Bill No, Cashier, Authorised By, Line Type, Amount, Reference, Card No.", fields: [{ name: "file", label: "Daily POS VIP Lines (CSV)", type: "file" as const, required: true }] },
        { key: "daily", label: "Daily Check", description: "Sales must equal cash, card, e-wallet, VIP benefits and other approved deductions.", fields: [{ name: "date", label: "Date", type: "date" as const, required: true, initial: today() }, ...["sales", "cash", "card", "ewallet", "vip", "other"].map((name) => ({ name, label: { sales: "Sales", cash: "Cash", card: "Card", ewallet: "E-wallet", vip: "VIP Discount And Points", other: "Other Approved Deductions" }[name]!, type: "number" as const, required: true, initial: "0" })), { name: "note", label: "Explanation If It Does Not Balance", placeholder: "What is short or over, and why?", type: "textarea" as const }] },
      ] : []),
    ],
    rows: [
      ...hotelPayments,
      ...slips.map((item) => ({
        id: item.id, title: item.data.name, kind: item.data.encodedLater ? "Paper Slip" : "Slip", date: item.date, status: humanize(item.status) + (item.data.encodedLater ? " · encoded later" : ""),
        summary: `${item.data.number} · ${item.data.counter} · ${formatPeso(item.data.amountCentavos)}`,
        details: [{ label: "VIP Number", value: item.data.vipNumber }, { label: "Paid by", value: item.data.method ?? "" }, { label: "Amount collected", value: item.data.collectedCentavos === undefined ? "" : formatPeso(item.data.collectedCentavos) }, { label: "Actual time", value: item.data.actualTime ?? "" }, { label: "Void reason", value: item.data.voidReason ?? "" },
          { label: "To collect", value: collectable(item) && item.data.officer === actor.userId ? "You approved this slip. Another person collects the payment." : "" },
          { label: "To void", value: voidable(item) && !mayDecide(actor, item.createdByUser) ? "You made this slip. Another person must void it." : "" }],
        slip: item.status === "voided" ? undefined : slipText(item.data, item.date),
        actions: !enabled() ? [] : [
          ...(collectable(item) && item.data.officer !== actor.userId ? [{ key: "collect", label: "Collect Payment", fields: [{ name: "method", label: "Paid By", type: "select" as const, required: true, options: [{ value: "cash", label: "Cash" }, { value: "card", label: "Card" }, { value: "ewallet", label: "E-wallet" }] }, { name: "collected", label: "Amount Collected (pesos)", type: "number" as const, required: true }] }] : []),
          ...(voidable(item) && mayDecide(actor, item.createdByUser) ? [{ key: "void", label: "Void Slip", danger: true, fields: [{ name: "reason", label: "Reason", placeholder: "Why is this slip voided?", type: "textarea" as const, required: true }] }] : []),
        ],
      })),
      ...pads.map((item) => ({ id: item.id, title: `Pad ${item.data.padNumber}`, kind: "Paper Pad", date: item.date, status: humanize(item.status), summary: `${item.data.first} to ${item.data.last}, ${item.data.issuedTo}`, details: [{ label: "Returned", value: item.data.returnedOn ? formatDate(item.data.returnedOn) : "" }], actions: enabled() && item.status === "issued" && can("vip.counter.supervise") ? [{ key: "return", label: "Mark Returned", fields: [] }] : [] })),
      ...checks.map((item) => ({ id: item.id, title: `${humanize(item.status)} ${formatDate(item.date)}`, kind: "Check", date: item.date, status: item.data.problems.length ? `${item.data.problems.length} problem(s)` : "Balanced", summary: item.data.note, details: item.data.problems.map((problem, index) => ({ label: String(index + 1), value: problem })), actions: [] })),
    ],
  };
}

/** The company's daily POS VIP lines template. */
function posLines(content: string, format: PosDateFormat): PosLine[] {
  const [header, ...body] = readCsv(content);
  const names = (header ?? []).map((name) => name.trim().toLowerCase());
  const needed = ["date", "time", "counter", "bill no", "cashier", "authorised by", "line type", "amount", "reference", "card no"];
  const missing = needed.filter((name) => !names.includes(name));
  if (missing.length) throw invalid(`The file is missing these columns: ${missing.join(", ")}.`, { file: "Columns are missing." });
  if (!body.length || body.length > 2000) throw invalid("Upload 1 to 2000 lines.", { file: "Check the number of lines." });
  return body.map((values, index) => {
    const at = (name: string) => (values[names.indexOf(name)] ?? "").trim();
    const date = posDate(at("date"), format);
    // An unread date would match no slip, and the check would find nothing wrong.
    if (!date) throw invalid(`Line ${index + 2}: the date must be ${format}. The format is set in VIP Settings.`, { file: "Check the dates." });
    return { line: index + 2, date, time: at("time"), counter: at("counter"), billNo: at("bill no"), cashier: at("cashier"), officer: at("authorised by"), type: at("line type"), amountCentavos: pesosToCentavos(at("amount")) ?? -1, reference: at("reference"), cardNo: at("card no") };
  });
}

export async function act(actor: Actor, input: VipActionInput): Promise<VipActionResult> {
  // Hotel money is collected here too, with the hotel switch.
  if (input.action === "collect-stay") return collectStay(actor, input);
  if (!enabled()) throw conflict("counter_off", "Counter slips are not switched on yet.");
  if (input.action === "scan") {
    if (!(["vip.counter.approve", "vip.counter.supervise"] as const).some((operation) => hasOperationPermission(actor.identity, operation))) requireOperation(actor, "vip.counter.collect");
    return findCard(actor, input, nightBucket(today(), await loadHolidayDates()));
  }
  if (input.action === "slip") {
    if (!hasOperationPermission(actor.identity, "vip.counter.approve")) requireOperation(actor, "vip.counter.collect");
    const { membership, name } = await card(actor, text(input, "card", "the card"));
    const problem = problemOf(membership);
    if (problem) throw conflict("card_unusable", `${problem}. Give no VIP discount or points, and ask the member to contact the AFhomes office.`);
    const counter = (await loadSetting("counter", COUNTER_DEFAULT)).value.counters.find((item) => item.name === input.values["counter"]);
    if (!counter) throw invalid("Choose a counter.", { counter: "Choose one." });
    const withPoints = text(input, "type", "the benefit") === "points";
    if (withPoints && !counter.hotelDesk) throw conflict("points_rooms_only", "Stay Points pay for rooms only. Choose the hotel or resort front desk.");
    if (input.values["idChecked"] !== "true") throw invalid("Check the member's ID first.", { idChecked: "Required." });
    if (counter.hasOfficer) requireOperation(actor, "vip.counter.approve");
    const amountCentavos = money(input, "amount", "the amount");
    if (!amountCentavos) throw invalid("Enter an amount above zero.", { amount: "Above zero." });
    const officer = counter.hasOfficer ? actor.userId : "";
    let points: PointsSlip = {};
    const guards: Fx[] = [];
    if (withPoints) {
      if (amountCentavos % 100) throw invalid("Points are whole pesos.", { amount: "No centavos." });
      const bucket = nightBucket(today(), await loadHolidayDates());
      // The card is read before its points: a use of points saved in between then refuses this one.
      await availablePoints(actor, membership.id);
      const current = (await card(actor, membership.id)).membership;
      const [parts] = await allocate(actor, membership.id, [{ bucket, points: amountCentavos / 100 }]);
      points = { bucket, parts, customerId: current.customerId };
      guards.push(lockCard(current, true));
    }
    const slip: Slip = { ...points, number: await nextNumber("slip", "VS"), vipNumber: membership.cardId!, name, counter: counter.name, amountCentavos, officer };
    await save(actor, [...guards, insertFx("row", actor, { kind: "slip", key: slip.number, status: "approved", membershipId: membership.id, data: slip })], [audit(BUSINESS_AUDIT_ACTIONS.COUNTER_SLIP_APPROVED, membership.id, "membership", { displayReference: slip.number, newValue: formatPeso(amountCentavos) })], "Try again: that slip number was just used.");
    return { message: "Slip approved.", slip: slipText(slip, today()) };
  }
  if (input.action === "collect") {
    requireOperation(actor, "vip.counter.collect");
    const found = await findRecord<Slip>(input.id, "slip");
    if (found.status !== "approved") throw conflict("not_open", "This slip is not waiting for payment.");
    if (found.data.officer === actor.userId) throw conflict("same_person", "The person who approved cannot collect the payment.");
    const data: Slip = { ...found.data, cashier: actor.userId, method: text(input, "method", "how it was paid"), collectedCentavos: money(input, "collected", "the amount collected") };
    await save(actor, [updateFx("row", found, "collected", data)], [audit(BUSINESS_AUDIT_ACTIONS.COUNTER_PAYMENT_COLLECTED, found.membershipRef!, "membership", { displayReference: found.data.number, newValue: formatPeso(data.collectedCentavos!) })]);
    return { message: "Payment recorded." };
  }
  if (input.action === "void") {
    requireOperation(actor, "vip.counter.supervise");
    const found = await findRecord<Slip>(input.id, "slip");
    if (found.status === "voided" || found.date !== today()) throw conflict("not_voidable", "A slip can be voided on the same day only.");
    const reason = text(input, "reason", "the reason");
    assertSecondPerson(actor, found.createdByUser, reason);
    const { number, bucket, parts = [], customerId } = found.data;
    const guards: Fx[] = [];
    let lost = false;
    let held: Awaited<ReturnType<typeof holdReturned>> = null;
    if (bucket) {
      const membership = await loadMembership(found.membershipRef!);
      if (!membership) throw notFound("Card");
      // The same rules as a hotel stay: lost after a transfer, and held for the new card after a level change.
      lost = customerId !== undefined && customerId !== membership.customerId;
      held = lost ? null : await holdReturned(actor, membership, parts.map((part) => ({ ...part, bucket })), `Returned from ${number}`);
      // A transfer or level change saved in between then refuses this void.
      guards.push(lockCard(membership), ...(held ? [held] : []));
    }
    const points = parts.reduce((sum, part) => sum + part.points, 0);
    await save(actor, [updateFx("row", found, "voided", { ...found.data, voidReason: reason, ...(lost ? { lost } : {}) }), ...guards],
      [audit(BUSINESS_AUDIT_ACTIONS.COUNTER_SLIP_VOIDED, found.membershipRef!, "membership", { displayReference: number, reason, ...(lost ? { newValue: `${points} points lost` } : {}) }), ...(held?.audits ?? [])]);
    return { message: lost ? "Slip voided. Its points are lost, because the card has another holder now." : held ? "Slip voided. Its points are held for the new card." : "Slip voided." };
  }
  if (input.action === "pad") {
    requireOperation(actor, "vip.counter.supervise");
    const pad: Pad = { padNumber: text(input, "padNumber", "the pad number"), first: count(input, "first", "the first number", 1), last: count(input, "last", "the last number", 1), issuedTo: text(input, "issuedTo", "who got it") };
    if (pad.last < pad.first) throw invalid("The last number is smaller than the first.", { last: "Check the numbers." });
    if ((await loadRecords<Pad>("pad")).some((item) => pad.first <= item.data.last && pad.last >= item.data.first)) throw conflict("pad_overlap", "These slip numbers are already on another pad.");
    await save(actor, [insertFx("row", actor, { kind: "pad", key: `pad:${pad.padNumber.toLowerCase()}`, status: "issued", data: pad })], [audit(BUSINESS_AUDIT_ACTIONS.PAPER_PAD_REGISTERED, pad.padNumber, "membership", { newValue: `${pad.first}-${pad.last}` })], "That pad number is already registered.");
    return { message: "Pad registered." };
  }
  if (input.action === "return") {
    requireOperation(actor, "vip.counter.supervise");
    const pad = await findRecord<Pad>(input.id, "pad");
    await save(actor, [updateFx("row", pad, "returned", { ...pad.data, returnedOn: today() })], [audit(BUSINESS_AUDIT_ACTIONS.PAPER_PAD_RETURNED, pad.data.padNumber, "membership")]);
    return { message: "Pad returned." };
  }
  if (input.action === "paper") {
    requireOperation(actor, "vip.counter.supervise");
    const number = count(input, "number", "the slip number", 1);
    if (!(await loadRecords<Pad>("pad")).some((item) => number >= item.data.first && number <= item.data.last)) throw invalid("No registered pad has this number.", { number: "Register the pad first." });
    const { membership, name } = await card(actor, text(input, "card", "the card"));
    const date = dateValue(input, "date", "the date");
    if (date > today()) throw invalid("That date has not happened yet.", { date: "Check the date." });
    const problem = problemOf(membership, date);
    if (problem) throw conflict("card_unusable", `${problem}, so it could not be used on ${formatDate(date)}. Check the card and the date on the paper slip. If both are right, tell the Administrator.`);
    const slip: Slip = { number: `PAPER-${number}`, vipNumber: membership.cardId!, name, counter: text(input, "counter", "the counter"), amountCentavos: money(input, "amount", "the amount"), officer: "", encodedLater: true, actualTime: text(input, "time", "the time") };
    await save(actor, [insertFx("row", actor, { kind: "slip", key: slip.number, status: "collected", date, membershipId: membership.id, data: slip })], [audit(BUSINESS_AUDIT_ACTIONS.COUNTER_SLIP_APPROVED, membership.id, "membership", { displayReference: slip.number, reason: "Encoded later from a paper slip" })], "That paper slip number is already encoded.");
    return { message: "Paper slip encoded." };
  }
  requireOperation(actor, "vip.accounting");
  if (input.action === "pos-check") {
    const lines = posLines(text(input, "file", "the file"), (await loadSetting("pos", POS_DEFAULT)).value.dateFormat);
    // A paper slip is written on the POS line by its pad number.
    const stays = await loadRecords<DeskStay>("stay");
    const slips = [...hotelSlips(stays), ...(await loadRecords<Slip>("slip")).map((item) => ({ number: item.data.number.replace(/^PAPER-/, ""), amountCentavos: item.data.amountCentavos, voided: item.status === "voided", points: Boolean(item.data.bucket), date: item.date }))];
    const officers = (await loadSetting("counter", COUNTER_DEFAULT)).value.officers ?? [];
    const pads = (await loadRecords<Pad>("pad")).map((item) => item.data);
    const problems = [...checkPosLines(lines, slips, officers, pads), ...unpaidStays(stays, lines.map((line) => line.date))];
    await save(actor, [insertFx("row", actor, { kind: "counter_check", status: "pos_lines", data: { problems, note: `${lines.length} line(s) checked`, lines } })], [audit(BUSINESS_AUDIT_ACTIONS.COUNTER_CHECKED, today(), "membership", { newValue: `${problems.length} problems` })]);
    return { message: problems.length ? `${problems.length} problem(s) found. Open the check for the list.` : "No problems found." };
  }
  if (input.action === "daily") {
    const date = dateValue(input, "date", "the date");
    const asOf = nowIso();
    const stays = await loadRecords<DeskStay>("stay");
    if ((await loadRecords<Slip>("slip")).some((item) => item.date === date && (item.data.officer === actor.userId || item.data.cashier === actor.userId))
      || stays.some(({ data: { payment } }) => payment?.on === date && payment.by === actor.userId)) {
      throw conflict("same_person", "You served as cashier or VIP Officer that day. Another person signs the daily check.");
    }
    const [sales, ...parts] = ["sales", "cash", "card", "ewallet", "vip", "other"].map((name) => money(input, name, name));
    const typed: Record<PayMethod, number> = { cash: parts[0], card: parts[1], ewallet: parts[2] };
    const difference = sales - parts.reduce((sum, value) => sum + value, 0);
    const note = text(input, "note", "the explanation", false);
    if (difference && !note) throw invalid(`The difference is ${formatPeso(Math.abs(difference))}. Explain it.`, { note: "Required when it does not balance." });
    const problems = [...(difference ? [`Difference of ${formatPeso(Math.abs(difference))} (sales ${difference > 0 ? "higher" : "lower"} than the collections).`] : []), ...hotelFindings(stays, date, typed), ...collectedLate(stays, await loadRecords<Check>("counter_check"))];
    if (problems.length && !note) throw invalid(`${problems[0]} Explain it.`, { note: "Required when something is not right." });
    await save(actor, [insertFx("row", actor, { kind: "counter_check", key: `daily:${date}`, status: "daily_check", date, data: { problems, note, asOf } })], [audit(BUSINESS_AUDIT_ACTIONS.COUNTER_CHECKED, date, "membership", { newValue: formatPeso(difference), reason: note || undefined })], "That day was already signed.");
    return { message: "Daily check signed." };
  }
  throw invalid("Choose a valid action.");
}
