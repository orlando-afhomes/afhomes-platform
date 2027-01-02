import "server-only";
import type { VipActionInput, VipActionResult, VipView } from "@/data/contracts/vip-work";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { stayStatus } from "@/modules/booking/rules";
import { humanize } from "@/shared/lib/humanize";
import { formatPeso } from "@/shared/lib/money";
import type { Actor } from "@/server/auth/actor";
import { loadCustomers, loadLedgerEntries, loadMemberships, loadMovements } from "@/server/repositories/records";
import { invalid, today } from "@/server/services/common";
import type { Check, Slip } from "@/server/services/vip-work/counter";
import type { Visit } from "@/server/services/vip-work/entrance";
import type { Stay } from "@/server/services/vip-work/movement";
import { pointsDayRows, signPointsDay } from "@/server/services/vip-work/points-day";
import { audit, findRecord, insertFx, loadRecords, loadSetting, save, text, updateFx, visibleCards } from "@/server/services/vip-work/store";

export type LimitSetting = { visitsPerMonth: number; companionsPerVisit: number; minutesBetween: number; repeatsSameCashier: number };
export const LIMIT_DEFAULT: LimitSetting = { visitsPerMonth: 12, companionsPerVisit: 10, minutesBetween: 15, repeatsSameCashier: 8 };
type Complaint = { from: string; details: string; resolution?: string };

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const manilaTime = (iso: string) => new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

/** Things worth a look this month. Only a reminder: a person decides. */
type Use = { key: string; vipNumber: string; date: string; time: string; counter: string; cashier: string };

/** Things worth a look this month, from the imported POS lines and the slips they do not carry. A person decides. */
export async function unusualUse(month: string): Promise<{ name: string; vipNumber: string; text: string }[]> {
  const [{ value: limits }, visits, slips, checks, cards] = await Promise.all([
    loadSetting("limits", LIMIT_DEFAULT), loadRecords<Visit>("visit"), loadRecords<Slip>("slip"), loadRecords<Check>("counter_check"), loadCustomerCards(),
  ]);
  const entered = visits.filter((row) => row.date.startsWith(month) && row.status === "entered");
  const lines = checks.flatMap((check) => check.data.lines ?? []).filter((line) => line.date.startsWith(month) && line.cardNo);
  // The POS card number may carry a holder suffix such as -1.
  const uses: Use[] = lines.map((line) => ({ key: `${line.billNo}:${line.line}`, vipNumber: line.cardNo.replace(/-\d$/, ""), date: line.date, time: line.time, counter: line.counter, cashier: line.cashier }));
  const carried = new Set(lines.map((line) => line.reference.toLowerCase()));
  for (const slip of slips) {
    if (slip.date.startsWith(month) && slip.status !== "voided" && !carried.has(slip.data.number.toLowerCase())) {
      uses.push({ key: slip.id, vipNumber: slip.data.vipNumber, date: slip.date, time: slip.data.actualTime ?? manilaTime(slip.createdAt), counter: slip.data.counter, cashier: slip.data.cashier ?? "" });
    }
  }
  const found: { name: string; vipNumber: string; text: string }[] = [];
  for (const vipNumber of new Set([...entered.map((row) => row.data.vipNumber), ...uses.map((use) => use.vipNumber)])) {
    const mine = entered.filter((row) => row.data.vipNumber === vipNumber);
    const myUses = uses.filter((use) => use.vipNumber === vipNumber);
    const name = mine[0]?.data.name ?? cards.get(vipNumber) ?? vipNumber;
    const add = (message: string) => found.push({ name, vipNumber, text: message });
    if (mine.length > limits.visitsPerMonth) add(`${mine.length} visits this month.`);
    for (const visit of mine) if (visit.data.companions > limits.companionsPerVisit) add(`${visit.data.companions} companions on ${visit.date}.`);
    for (const use of myUses) {
      const visit = mine.find((row) => row.date === use.date);
      if (!visit) add(`Discount on ${use.date} with no entrance record.`);
      else if (minutes(use.time) < minutes(visit.data.time)) add(`Discount before entering on ${use.date}.`);
      if (myUses.some((other) => other.key !== use.key && other.date === use.date && other.counter !== use.counter && Math.abs(minutes(other.time) - minutes(use.time)) < limits.minutesBetween)) {
        add(`Two counters almost at once on ${use.date}.`);
      }
    }
    for (const cashier of new Set(myUses.map((use) => use.cashier).filter(Boolean))) {
      const times = myUses.filter((use) => use.cashier === cashier).length;
      if (times > limits.repeatsSameCashier) add(`${times} uses with the same cashier.`);
    }
  }
  return [...new Map(found.map((item) => [`${item.vipNumber}:${item.text}`, item])).values()];
}

async function loadCustomerCards(): Promise<Map<string, string>> {
  const [memberships, customers] = await Promise.all([loadMemberships(), loadCustomers()]);
  const names = new Map(customers.map((customer) => [customer.id, customer.displayName]));
  return new Map(memberships.filter((item) => item.cardId).map((item) => [item.cardId!, names.get(item.customerId) ?? item.cardId!]));
}

const csv = (rows: (string | number)[][]) => rows.map((row) => row.map((value) => {
  const cell = String(value);
  return `"${(/^[=+\-@\t]/.test(cell) && Number.isNaN(Number(cell)) ? `'${cell}` : cell).replaceAll('"', '""')}"`;
}).join(",")).join("\r\n");

async function pointsReport(month: string): Promise<string> {
  const totals: Record<string, number> = {};
  const add = (name: string, points: number) => { totals[name] = (totals[name] ?? 0) + points; };
  for (const membership of await loadMemberships()) {
    const [entries, movements] = await Promise.all([loadLedgerEntries(membership.id), loadMovements(membership.id)]);
    for (const entry of entries) if (entry.date.startsWith(month)) add(entry.type, entry.points);
    // Member bookings, counted by check-in day like the hotel stays below.
    const bookings = movements.filter((row) => row.booking.checkIn.startsWith(month));
    for (const row of bookings) {
      if (row.type !== "reserve") {
        add({ consume: "used", forfeit: "lost", return: "cancelled" }[row.type], row.points);
        continue;
      }
      const closed = bookings.filter((item) => item.type !== "reserve" && item.bookingId === row.bookingId && item.tranche === row.tranche && item.bucket === row.bucket).reduce((sum, item) => sum + item.points, 0);
      add(row.booking.status === "checked_in" ? "used" : stayStatus(row.booking, today()) === "lapsed" ? "cancelled" : "held_for_stays", row.points - closed);
    }
  }
  for (const stay of await loadRecords<Stay>("stay")) {
    if (!stay.data.checkIn.startsWith(month)) continue;
    const points = stay.data.nights.reduce((sum, night) => sum + night.points, 0);
    if (stay.status === "held") add("held_for_stays", points);
    else if (stay.status === "checked_in" || stay.status === "completed") add("used", points);
    else if (stay.status === "no_show" || stay.status === "late_cancel") add("lost", points);
    else add("cancelled", points);
    add("lost", (stay.data.lost ?? []).reduce((sum, night) => sum + night.points, 0));
  }
  for (const slip of await loadRecords<Slip>("slip")) {
    if (slip.date.startsWith(month) && (slip.status !== "voided" || slip.data.lost)) add(slip.status === "voided" ? "lost" : "used", (slip.data.parts ?? []).reduce((sum, part) => sum + part.points, 0));
  }
  return csv([["month", "movement", "points"], ...["release", "waiver_release", "used", "expiry", "correction", "held", "held_for_stays", "carry_in", "transfer", "lost", "cancelled"].map((name) => [month, name, totals[name] ?? 0])]);
}

async function entranceReport(year: string): Promise<string> {
  const visits = (await loadRecords<Visit>("visit")).filter((item) => item.date.startsWith(year));
  const months = [...new Set(visits.map((item) => item.date.slice(0, 7)))].sort();
  const line = (label: string, rows: typeof visits) => {
    const entered = rows.filter((row) => row.status === "entered");
    return [label, entered.length, entered.filter((row) => row.data.reEntry).length, entered.reduce((sum, row) => sum + row.data.companions, 0),
      entered.reduce((sum, row) => sum + row.data.holders, 0), (entered.reduce((sum, row) => sum + row.data.waivedCentavos, 0) / 100).toFixed(2), rows.filter((row) => row.status === "refused").length];
  };
  return csv([["period", "visits", "re_entries", "companions", "free_cardholders", "amount_not_charged", "refused"], ...months.map((month) => line(month, visits.filter((item) => item.date.startsWith(month)))), line(year, visits)]);
}

export async function view(actor: Actor): Promise<VipView> {
  const month = today().slice(0, 7);
  const [unusual, complaints, cards, visits, pointsDays] = await Promise.all([unusualUse(month), loadRecords<Complaint>("complaint"), visibleCards(actor), loadRecords<Visit>("visit"), pointsDayRows(actor)]);
  const mine = new Set(cards.map((item) => item.vipNumber));
  const monthVisits = visits.filter((item) => item.date.startsWith(month) && item.status === "entered");
  return {
    enabled: true,
    notice: `This month: ${monthVisits.length} visit(s), ${formatPeso(monthVisits.reduce((sum, item) => sum + item.data.waivedCentavos, 0))} not charged.`,
    forms: [
      { key: "points", label: "Points Report", fields: [{ name: "month", label: "Month (YYYY-MM)", placeholder: "2026-12", type: "text", required: true, initial: month }] },
      { key: "entrance", label: "Entrance Report", fields: [{ name: "year", label: "Year", type: "number", required: true, initial: today().slice(0, 4) }] },
      { key: "complaint", label: "Add Complaint", fields: [{ name: "from", label: "From", placeholder: "Name of the person complaining", type: "text", required: true }, { name: "details", label: "Complaint", placeholder: "What happened, when and where", type: "textarea", required: true }] },
    ],
    rows: [
      ...pointsDays,
      ...unusual.filter((item) => mine.has(item.vipNumber)).map((item, index) => ({ id: `unusual-${index}`, title: item.name, kind: "Unusual Use", date: today(), status: "To Check", summary: item.text, details: [{ label: "VIP Number", value: item.vipNumber }], actions: [] })),
      ...complaints.map((item) => ({ id: item.id, title: item.data.from, kind: "Complaint", date: item.date, status: humanize(item.status), summary: item.data.details, details: [{ label: "Resolution", value: item.data.resolution ?? "" }], actions: item.status === "open" ? [{ key: "resolve", label: "Resolve", fields: [{ name: "resolution", label: "What Was Done", placeholder: "Action taken to settle the complaint", type: "textarea" as const, required: true }] }] : [] })),
    ],
  };
}

export async function act(actor: Actor, input: VipActionInput): Promise<VipActionResult> {
  if (input.action === "points") {
    const month = text(input, "month", "the month");
    if (!/^\d{4}-\d{2}$/.test(month)) throw invalid("Use YYYY-MM.", { month: "Use YYYY-MM." });
    return { message: "Report ready.", file: { name: `points-${month}.csv`, content: await pointsReport(month) } };
  }
  if (input.action === "entrance") {
    const year = text(input, "year", "the year");
    if (!/^\d{4}$/.test(year)) throw invalid("Enter the year.", { year: "Enter the year." });
    return { message: "Report ready.", file: { name: `entrance-${year}.csv`, content: await entranceReport(year) } };
  }
  if (input.action === "complaint") {
    const data: Complaint = { from: text(input, "from", "who complained"), details: text(input, "details", "the complaint") };
    await save(actor, [insertFx("row", actor, { kind: "complaint", status: "open", data })], [audit(BUSINESS_AUDIT_ACTIONS.COMPLAINT_RECORDED, today(), "membership")]);
    return { message: "Complaint recorded." };
  }
  if (input.action === "sign-points") return signPointsDay(actor, input);
  if (input.action === "resolve") {
    const found = await findRecord<Complaint>(input.id, "complaint");
    await save(actor, [updateFx("row", found, "resolved", { ...found.data, resolution: text(input, "resolution", "what was done") })], [audit(BUSINESS_AUDIT_ACTIONS.COMPLAINT_RESOLVED, found.id, "membership")]);
    return { message: "Complaint resolved." };
  }
  throw invalid("Choose a valid action.");
}
