import "server-only";
import type { VipActionInput, VipActionResult, VipRow } from "@/data/contracts/vip-work";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { addDaysToDate, manilaDateOf } from "@/shared/lib/dates";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import type { Actor } from "@/server/auth/actor";
import { requireOperation } from "@/server/auth/authorize";
import { listAll } from "@/server/db";
import { conflict, invalid, today } from "@/server/services/common";
import type { PointsSlip } from "@/server/services/vip-work/movement";
import { audit, insertFx, loadRecords, save, updateFx } from "@/server/services/vip-work/store";

const A = BUSINESS_AUDIT_ACTIONS;
/** The system writes these by itself while someone opens a card, so they do not make that person part of the day. */
const AUTOMATIC: string[] = [A.STAY_POINTS_RELEASED, A.STAY_POINTS_EXPIRED];
const SLIPS: string[] = [A.COUNTER_SLIP_APPROVED, A.COUNTER_SLIP_VOIDED];
const ACTIONS: string[] = [
  ...AUTOMATIC, ...SLIPS, A.HOTEL_STAY_BOOKED, A.HOTEL_STAY_UPDATED, A.STAY_CONFIRMED, A.STAY_PAYMENT_NEEDED, A.STAY_PAYMENT_APPROVED, A.STAY_CHECKED_IN, A.STAY_COMPLETED, A.STAY_CANCELLED,
  A.STAY_CANCELLED_LATE, A.STAY_NO_SHOW, A.POINTS_CORRECTION_REQUESTED, A.POINTS_CORRECTION_APPROVED, A.STAY_POINTS_TRANSFERRED, A.STAY_POINTS_CARRIED_OVER, A.STAY_POINTS_HELD, A.POINTS_HOLD_RECONCILED,
];
/** How many days back a day can still be signed. */
const DAYS = 31;

type Event = { id: string; action: string; occurredAt: string; actor: { id: string; displayName: string } | null; details: { displayReference?: string; newValue?: string; reason?: string } | null };
type Signed = { lines: number; by: string };

const manilaTime = (iso: string) => new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

/** What staff recorded about points on the finished days from `from` to `to`, by day. */
async function pointsDays(from: string, to: string): Promise<Map<string, Event[]>> {
  const [events, slips] = await Promise.all([
    listAll<Event>("auditEvents", "id action occurredAt actor { id displayName } details", {
      where: "{ action: { in: $actions }, occurredAt: { ge: $from, lt: $to } }", orderBy: "[{ occurredAt: ASC }, { id: ASC }]",
      variableDefinitions: "$actions: [String!]!, $from: Timestamp!, $to: Timestamp!",
      variables: { actions: ACTIONS, from: new Date(`${from}T00:00:00+08:00`).toISOString(), to: new Date(`${addDaysToDate(to, 1)}T00:00:00+08:00`).toISOString() },
    }),
    loadRecords<PointsSlip & { number: string }>("slip"),
  ]);
  const paidWithPoints = new Set(slips.filter((slip) => slip.data.bucket).map((slip) => slip.data.number));
  const days = new Map<string, Event[]>();
  for (const event of events) {
    // A slip for a VIP discount moves no points.
    if (SLIPS.includes(event.action) && !paidWithPoints.has(event.details?.displayReference ?? "")) continue;
    // An approved payment moves points only when it came too late and the stay ended.
    if (event.action === A.STAY_PAYMENT_APPROVED && event.details?.newValue !== "cancelled") continue;
    const day = manilaDateOf(event.occurredAt);
    days.set(day, [...(days.get(day) ?? []), event]);
  }
  return days;
}

const tookPart = (events: readonly Event[], userId: string) => events.some((event) => event.actor?.id === userId && !AUTOMATIC.includes(event.action));

/** One row per finished day with points on it. Someone who recorded nothing that day signs it (company manual v1.9, section 6). */
export async function pointsDayRows(actor: Actor): Promise<VipRow[]> {
  if (!hasOperationPermission(actor.identity, "vip.accounting")) return [];
  const [days, signed] = await Promise.all([pointsDays(addDaysToDate(today(), -DAYS)!, addDaysToDate(today(), -1)!), loadRecords<Signed>("points_day")]);
  return [...days].reverse().map(([date, events]) => {
    const record = signed.find((item) => item.date === date);
    const done = record?.data.lines === events.length;
    return {
      id: date, title: `Points of ${formatDate(date)}`, kind: "Points Day", date, status: done ? "Signed" : record ? "Changed After Signing" : "To Sign",
      summary: `${events.length} entr${events.length === 1 ? "y" : "ies"}${done ? `, signed by ${record.data.by}` : ""}`,
      details: events.map((event) => ({
        label: `${manilaTime(event.occurredAt)} ${event.details?.displayReference ?? ""}`.trim(),
        value: [humanize(event.action.toLowerCase()), event.details?.newValue, event.details?.reason, AUTOMATIC.includes(event.action) ? "System" : event.actor?.displayName ?? "Member"].filter(Boolean).join(" · "),
      })),
      actions: done || tookPart(events, actor.userId) ? [] : [{ key: "sign-points", label: "Sign Points Day", fields: [{ name: "checked", label: "I compared every entry with that day's forms and slips.", type: "checkbox" as const, required: true }] }],
    };
  });
}

export async function signPointsDay(actor: Actor, input: VipActionInput): Promise<VipActionResult> {
  requireOperation(actor, "vip.accounting");
  const date = input.id ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date >= today() || date < addDaysToDate(today(), -DAYS)!) throw invalid(`Choose a finished day of the last ${DAYS} days.`);
  if (input.values["checked"] !== "true") throw invalid("Compare the entries first.", { checked: "Required." });
  const events = (await pointsDays(date, date)).get(date) ?? [];
  if (!events.length) throw conflict("nothing_to_sign", "No points were recorded on that day.");
  if (tookPart(events, actor.userId)) throw conflict("same_person", "You recorded points on that day. Another person signs it.");
  const record = (await loadRecords<Signed>("points_day")).find((item) => item.date === date);
  if (record?.data.lines === events.length) throw conflict("already_signed", "That day is already signed.");
  const data: Signed = { lines: events.length, by: actor.identity.displayName };
  await save(actor, [record ? updateFx("row", record, "signed", data) : insertFx("row", actor, { kind: "points_day", key: `points-day:${date}`, status: "signed", date, data })],
    [audit(A.POINTS_DAY_SIGNED, date, "stay-points", { newValue: `${events.length} entries` })], "That day is already signed.");
  return { message: "Points day signed." };
}
