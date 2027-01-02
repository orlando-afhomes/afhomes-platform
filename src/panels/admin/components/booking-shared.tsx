import type { ReactNode } from "react";
import { useBookingAction, useOperation } from "@/data/business-queries";
import type { BookingAction, StaffHolder, StayStatus, TableStatus } from "@/modules/booking/types";
import type { DetailAction } from "@/shared/components/modern/detail-actions";
import type { RowActionItem } from "@/shared/components/modern/row-menu";
import { StatusBadge, ToneBadge, type BadgeTone } from "@/shared/components/modern/status-badge";
import { useConfirmRun, type ConfirmRunInput } from "@/shared/components/modern/use-confirm";
import { EMPTY } from "@/shared/lib/empty-value";

/** One action of a booking, usable in the row menu and in the details panel. */
export type BookingItem = RowActionItem & { variant?: DetailAction["variant"]; next?: boolean };

type Look = { status: string; label: string; tone?: BadgeTone };
const STAY_LOOKS: Record<StayStatus, Look> = {
  requested: { status: "pending", label: "New Request" },
  pending_payment: { status: "partial", label: "Waiting For Payment" },
  confirmed: { status: "confirmed", label: "Confirmed" },
  checked_in: { status: "checked_in", label: "Checked In" },
  completed: { status: "completed", label: "Completed" },
  cancelled: { status: "cancelled", label: "Cancelled" },
  late_cancelled: { status: "late_cancelled", label: "Cancelled Late" },
  no_show: { status: "no_show", label: "No-Show" },
  declined: { status: "declined", label: "Declined", tone: "violet" },
  lapsed: { status: "expired", label: "Not Confirmed In Time" },
  transfer_cancelled: { status: "transfer_cancelled", label: "Ended By Card Transfer" },
};
const TABLE_LOOKS: Record<TableStatus, Look> = {
  requested: STAY_LOOKS.requested,
  confirmed: STAY_LOOKS.confirmed,
  completed: { status: "completed", label: "Came" },
  missed: { status: "no_show", label: "Did Not Come" },
  cancelled: STAY_LOOKS.cancelled,
  declined: STAY_LOOKS.declined,
  lapsed: STAY_LOOKS.lapsed,
};
export const StayBadge = ({ status }: { status: StayStatus }) => <StatusBadge {...STAY_LOOKS[status]} />;
export const TableBadge = ({ status }: { status: TableStatus }) => <StatusBadge {...TABLE_LOOKS[status]} />;

const STOPPED: Record<NonNullable<StaffHolder["cardStopped"]>, string> = {
  hold: "Card on financial hold", suspended: "Card suspended", expired: "Card expired", cancelled: "Card cancelled",
};
export const stoppedText = (card: StaffHolder) => (card.cardStopped ? STOPPED[card.cardStopped] : null);

/** Name and card number, with a warning when the card cannot be used. */
export function HolderCell({ card }: { card: StaffHolder }) {
  return (
    <span className="tw:flex tw:flex-col tw:items-start">
      <span className="tw:font-semibold">{card.customerName}</span>
      <small className="tw:font-mono tw:text-muted-foreground">{card.vipNumber ?? EMPTY}</small>
      {card.cardStopped ? <ToneBadge tone="danger">{STOPPED[card.cardStopped]}</ToneBadge> : null}
    </span>
  );
}

export const holderSection = (card: StaffHolder) => ({
  title: "Member",
  rows: [
    { label: "Name", value: card.customerName },
    { label: "Card number", value: card.vipNumber },
    { label: "Mobile number", value: card.phone },
    ...(card.cardStopped ? [{ label: "Card", value: STOPPED[card.cardStopped] }] : []),
  ],
});

export const TwoLines = ({ first, second }: { first: ReactNode; second: ReactNode }) => (
  <span className="tw:flex tw:flex-col"><span className="tw:font-semibold">{first}</span><small className="tw:text-muted-foreground">{second}</small></span>
);

export const plural = (value: number, word: string) => `${value.toLocaleString("en-PH")} ${word}${value === 1 ? "" : "s"}`;

/** "14:00" to "2:00 PM". */
export function clockLabel(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

const MOMENT = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
/** A stored time, shown in Philippine time. */
export const momentLabel = (iso: string) => MOMENT.format(new Date(iso));

/** One-tap actions ask first; the server decides whether they are still allowed. */
export function useBookingRun() {
  const action = useBookingAction();
  const { confirmRun, dialog } = useConfirmRun();
  const run = (input: BookingAction, text: Omit<ConfirmRunInput, "action">) => confirmRun({ ...text, action: () => action.mutateAsync(input) });
  return { run, submit: action.mutateAsync, pending: action.isPending, dialog };
}

export const useCanBook = () => useOperation("redemption.book");
