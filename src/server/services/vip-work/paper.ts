import "server-only";
import type { VipActionInput, VipField } from "@/data/contracts/vip-work";
import type { Membership } from "@/modules/membership/types";
import { addDaysToDate } from "@/shared/lib/dates";
import { formatDate } from "@/shared/lib/format-date";
import { invalid, today } from "@/server/services/common";
import { dateValue, problemOf, text } from "@/server/services/vip-work/store";

/** How many days back a slip written during an outage can still be encoded. */
const PAPER_DAYS = 31;

export const manilaTime = () => new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());

/** What the paper slip says: its own number and the real day and time. */
export type PaperSlip = { number: string; date: string; time: string };

export const PAPER_FIELDS: VipField[] = [
  { name: "number", label: "Paper Slip Number", placeholder: "Number printed on the paper slip", type: "text", required: true },
  { name: "date", label: "Date", type: "date", required: true },
  { name: "time", label: "Time", placeholder: "14:30", type: "text", required: true },
];

export const paperReason = (slip: PaperSlip) => `Encoded later from paper slip ${slip.number}`;
export const paperText = (slip: PaperSlip | undefined) => (slip ? `${formatDate(slip.date)} ${slip.time}, paper slip ${slip.number}` : "");

/** Reads the facts of a paper slip. `from` and `to` are the days it can belong to. */
export function paperSlip(input: VipActionInput, from = addDaysToDate(today(), -PAPER_DAYS)!, to = today()): PaperSlip {
  const number = text(input, "number", "the paper slip number").toUpperCase();
  if (!/^[A-Z0-9-]{1,20}$/.test(number)) throw invalid("A paper slip number has only letters, numbers and dashes.", { number: "Check the number." });
  const date = dateValue(input, "date", "the date");
  if (date > today()) throw invalid("That date has not happened yet.", { date: "Check the date." });
  if (date < from || date > to) throw invalid(`The date must be from ${formatDate(from)} to ${formatDate(to)}.`, { date: "Check the date." });
  const time = text(input, "time", "the time");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw invalid("Write the time like 14:30.", { time: "Like 14:30." });
  if (date === today() && time > manilaTime()) throw invalid("That time has not happened yet.", { time: "Check the time." });
  return { number, date, time };
}

/**
 * Why a past use cannot be charged to this card. Besides the card's own dates, the person on the paper must still hold it, and the
 * card must not have ended since then.
 */
export function paperProblem(membership: Membership, date: string, customerId = membership.customerId): string | null {
  if (membership.status === "cancelled") return "Card was cancelled";
  if (customerId !== membership.customerId || (membership.transferDate && date < membership.transferDate)) return "Card has another holder now";
  return problemOf(membership, date);
}
