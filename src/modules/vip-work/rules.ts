import { addDaysToDate, addYearsToDate } from "@/shared/lib/dates";
import type { PointsBucket } from "@/modules/redemption/types";

/** Saturday, Sunday and holiday nights use weekend points; a Friday night is a weekday night (doc 10, 2026-12-27). */
export function nightBucket(date: string, holidays: readonly string[]): PointsBucket {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6 || holidays.includes(date) ? "weekend" : "weekday";
}

/** What one companion pays at the gate: today's fee less the card's VIP discount. */
export const companionFee = (fullCentavos: number, discountPercent: number) => fullCentavos - Math.floor((fullCentavos * discountPercent) / 100);

/** The published price on a date: the newest one that has started. */
export const publishedPrice = (prices: readonly { priceCentavos: number; from: string }[], date: string): number | undefined =>
  prices.filter((item) => item.from <= date).sort((a, b) => b.from.localeCompare(a.from))[0]?.priceCentavos;

export type Night = { date: string; bucket: PointsBucket; priceCentavos: number; points: number; cashCentavos: number };

/**
 * One point pays ₱1. Points go to the nights in order; money covers the rest with no VIP discount.
 * With no points at all, the member may take the VIP discount on the money instead.
 */
export function priceStay(input: {
  checkIn: string; nights: number; priceCentavos: number; holidays: readonly string[];
  available: Record<PointsBucket, number>; usePoints: boolean; discountPercent: number;
}): { nights: Night[]; points: Record<PointsBucket, number>; cashCentavos: number } {
  const left = { ...input.available };
  const points = { weekday: 0, weekend: 0 };
  const nights = Array.from({ length: input.nights }, (_, index): Night => {
    const date = addDaysToDate(input.checkIn, index)!;
    const bucket = nightBucket(date, input.holidays);
    const used = input.usePoints ? Math.min(left[bucket], Math.floor(input.priceCentavos / 100)) : 0;
    left[bucket] -= used;
    points[bucket] += used;
    const cash = input.priceCentavos - used * 100;
    return { date, bucket, priceCentavos: input.priceCentavos, points: used, cashCentavos: input.usePoints ? cash : cash - Math.floor((cash * input.discountPercent) / 100) };
  });
  return { nights, points, cashCentavos: nights.reduce((sum, night) => sum + night.cashCentavos, 0) };
}

/** Companion privileges as they stand today: a suspension ends by itself after its last day. */
export function companionNow(companion: { status: string; until?: string | null } | null | undefined, today: string): "active" | "suspended" | "removed" {
  if (companion?.status === "removed") return "removed";
  return companion?.status === "suspended" && (!companion.until || companion.until >= today) ? "suspended" : "active";
}

const LADDER = ["Written warning", "Suspend companion privileges for 3 months", "Suspend companion privileges for 1 year", "Remove companion privileges permanently"] as const;

/** The next step for a new public-offering finding, counting findings in the three years before it. */
export function ladderStep(findingDates: readonly string[], date: string): { step: number; label: string; until: string | null; status: "active" | "suspended" | "removed" } {
  const from = addYearsToDate(date, -3)!;
  const step = Math.min(findingDates.filter((item) => item > from && item <= date).length + 1, LADDER.length);
  const until = step === 2 ? addDaysToDate(date, 90) : step === 3 ? addYearsToDate(date, 1) : null;
  return { step, label: LADDER[step - 1], until, status: step === 1 ? "active" : step === 4 ? "removed" : "suspended" };
}

export type PosLine = { line: number; date: string; time: string; counter: string; billNo: string; cashier: string; officer: string; type: string; amountCentavos: number; reference: string; cardNo: string };

/** `optional` slips are checked when a line names them, and are not missed when none does. */
export type SlipLike = { number: string; amountCentavos: number; voided: boolean; points: boolean; date: string; optional?: boolean };

/**
 * The daily VIP check of the company's front-of-house rules: what the POS VIP lines and the recorded slips
 * show that should not happen. A paper pad number stands for a slip when the pad is registered.
 */
export function checkPosLines(lines: readonly PosLine[], slips: readonly SlipLike[], officers: readonly string[] = [], pads: readonly { first: number; last: number }[] = []): string[] {
  const problems: string[] = [];
  const used = new Map<string, string>();
  const names = new Set(officers.map((name) => name.toLowerCase()));
  for (const line of lines) {
    const at = `Line ${line.line} (${line.billNo})`;
    const reference = line.reference.toLowerCase();
    const slip = slips.find((item) => item.number.toLowerCase() === reference);
    const padNumber = /^\d+$/.test(reference) && pads.some((pad) => Number(reference) >= pad.first && Number(reference) <= pad.last);
    if (!line.officer && !reference) problems.push(`${at}: no VIP authorisation, no officer and no slip.`);
    else if (line.officer && names.size && !names.has(line.officer.toLowerCase())) problems.push(`${at}: ${line.officer} is not on the VIP Officer list.`);
    if (line.officer && line.officer.toLowerCase() === line.cashier.toLowerCase()) problems.push(`${at}: authorised by the cashier.`);
    if (/front desk/i.test(line.counter) && !reference && line.type.toLowerCase() === "stay points") problems.push(`${at}: points at the front desk need a slip.`);
    if (!reference) continue;
    const bill = used.get(reference);
    if (bill && bill !== line.billNo) problems.push(`${at}: slip ${line.reference} already used on ${bill}.`);
    used.set(reference, line.billNo);
    if (!slip) {
      if (!padNumber) problems.push(`${at}: slip ${line.reference} is not recorded.`);
      continue;
    }
    if (slip.voided) problems.push(`${at}: slip ${line.reference} was voided.`);
    if (slip.points !== (line.type.toLowerCase() === "stay points")) problems.push(`${at}: slip ${line.reference} is for ${slip.points ? "points" : "a VIP discount"}, not this payment.`);
    else if (slip.amountCentavos !== line.amountCentavos && bill === undefined) problems.push(`${at}: amount differs from slip ${line.reference}.`);
  }
  const bills = new Map<string, Set<string>>();
  for (const line of lines) bills.set(line.billNo, (bills.get(line.billNo) ?? new Set()).add(line.type.toLowerCase()));
  for (const [bill, types] of bills) if (types.has("stay points") && types.has("vip discount")) problems.push(`Bill ${bill}: both points and a VIP discount.`);
  const days = new Set(lines.map((line) => line.date));
  for (const slip of slips) {
    if (!slip.voided && !slip.optional && days.has(slip.date) && !used.has(slip.number.toLowerCase())) problems.push(`Slip ${slip.number}: not in the POS lines.`);
  }
  return problems;
}
