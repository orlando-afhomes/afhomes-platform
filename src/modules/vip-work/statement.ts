import { portalDate, portalNumber } from "@/modules/customer-portal/fill-text";
import type { PointsUse } from "@/modules/customer-portal/points-use";
import type { PortalLanguage } from "@/modules/customer-portal/types";
import type { PointsBucket } from "@/modules/redemption/types";
import { isPointsCredit } from "@/modules/stay-points/engine";
import type { GiftLedgerEntry } from "@/modules/stay-points/types";
import { addDaysToDate } from "@/shared/lib/dates";

/** The month that ended before this day, as YYYY-MM. */
export const monthBefore = (today: string): string => addDaysToDate(`${today.slice(0, 7)}-01`, -1)!.slice(0, 7);

type Kind = "added" | "used" | "returned" | "lost" | "corrected" | "held";
type Line = { date: string; kind: Kind; weekday: number; weekend: number; place: string };

/** The member's words; they wait for the owner's approval before email is switched on. */
const WORDS: Record<PortalLanguage, Record<Kind | "title" | "nothing" | "balance", string>> = {
  en: {
    title: "AFhomes Stay Points statement for {0}", nothing: "No points movements.", balance: "Balance on {0}",
    added: "Points added", used: "Points used", returned: "Points returned", lost: "Points lost", corrected: "Points corrected", held: "Points kept for a stay",
  },
  fil: {
    title: "AFhomes Stay Points statement para sa {0}", nothing: "Walang galaw ang points.", balance: "Balanse noong {0}",
    added: "Mga points na nadagdag", used: "Mga points na nagamit", returned: "Mga points na naibalik", lost: "Mga points na nawala", corrected: "Mga points na itinama", held: "Mga points na nakalaan para sa stay",
  },
};

const entryKind = (entry: GiftLedgerEntry): Kind | null =>
  isPointsCredit(entry) ? "added" : entry.type === "expiry" || entry.type === "transfer" ? "lost" : entry.type === "correction" ? "corrected" : null;

/**
 * One month of a card's points in English and Filipino. Only what belongs to the present cardholder is told. The balance is the
 * one of the day it is sent, and says so. It gives no peso value.
 */
export function statementText(input: {
  month: string; today: string; customerId: string; transferDate: string | null;
  entries: readonly GiftLedgerEntry[]; uses: readonly PointsUse[]; balance: Record<PointsBucket, number>;
}): string {
  const visible = (date: string) => date.startsWith(input.month) && (!input.transferDate || date > input.transferDate);
  const lines: Line[] = [
    ...input.entries.flatMap((entry): Line[] => {
      const kind = entryKind(entry);
      return kind && visible(entry.date) ? [{ date: entry.date, kind, weekday: entry.bucket === "weekday" ? entry.points : 0, weekend: entry.bucket === "weekend" ? entry.points : 0, place: "" }] : [];
    }),
    ...input.uses.flatMap((use): Line[] => ((use.customerId ? use.customerId === input.customerId && use.date.startsWith(input.month) : visible(use.date))
      ? [{ date: use.date, kind: use.kind === "reserved" ? "held" : use.kind, weekday: Math.abs(use.weekday), weekend: Math.abs(use.weekend), place: use.place }] : [])),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const amounts = (points: Record<PointsBucket, number>) => `weekday ${portalNumber(points.weekday)}, weekend ${portalNumber(points.weekend)}`;
  const total = (kind: Kind) => lines.filter((line) => line.kind === kind)
    .reduce((sum, line) => ({ weekday: sum.weekday + line.weekday, weekend: sum.weekend + line.weekend }), { weekday: 0, weekend: 0 });
  const rare = (["corrected", "held"] as const).filter((kind) => lines.some((line) => line.kind === kind));

  return (["en", "fil"] as const).map((language) => {
    const words = WORDS[language];
    return [
      words.title.replace("{0}", portalDate(language, `${input.month}-01`, "month")), "",
      ...(lines.length ? lines.map((line) => `${portalDate(language, line.date)}: ${words[line.kind]}, ${amounts(line)}${line.place ? ` (${line.place})` : ""}`) : [words.nothing]), "",
      ...(["added", "used", "returned", "lost", ...rare] as const).map((kind) => `${words[kind]}: ${amounts(total(kind))}`),
      `${words.balance.replace("{0}", portalDate(language, input.today))}: ${amounts(input.balance)}`,
    ].join("\n");
  }).join("\n\n");
}
