"use client";

import { useState } from "react";
import { BadgeCheck, Ban, BedDouble, CalendarX, CircleCheck, CircleX, Clock, LogIn, Receipt, Wallet } from "lucide-react";
import { useBookings, useOperation } from "@/data/business-queries";
import { manilaToday } from "@/modules/accreditation/dates";
import { placeClosed } from "@/modules/booking/rules";
import type { StaffStay } from "@/modules/booking/types";
import { nightsOfStay } from "@/modules/redemption/rules";
import { AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { ReasonDialog } from "@/shared/components/modern/form-dialog";
import { QueryState } from "@/shared/components/modern/query-state";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { RowActionsMenu } from "@/shared/components/modern/row-menu";
import { ToneBadge } from "@/shared/components/modern/status-badge";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { formatDate } from "@/shared/lib/format-date";
import { formatPeso } from "@/shared/lib/money";
import { AcceptDialog, CancelStayDialog, CheckInDialog, CompleteDialog, PaymentDialog } from "../components/booking-dialogs";
import { HolderCell, holderSection, momentLabel, plural, StayBadge, stoppedText, TwoLines, useBookingRun, useCanBook, type BookingItem } from "../components/booking-shared";
import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";

function paysWith(stay: StaffStay): string {
  const points = stay.weekdayPoints + stay.weekendPoints;
  return [
    points ? `${points.toLocaleString("en-PH")} points` : null,
    stay.moneyNights ? (stay.moneyCentavos === null ? "price not set yet" : formatPeso(stay.moneyCentavos)) : null,
  ].filter(Boolean).join(" and ");
}

const stayDates = (stay: StaffStay) => `${formatDate(stay.checkIn)} to ${formatDate(stay.checkOut)}`;

const stayColumns: ColumnDef<StaffStay, unknown>[] = [
  { id: "booking", header: "Booking", cell: ({ row }) => <TwoLines first={row.original.reference} second={`${row.original.venueName}, ${row.original.roomName}`} /> },
  { id: "member", header: "Member", cell: ({ row }) => <HolderCell card={row.original.card} /> },
  { id: "dates", header: "Stay", cell: ({ row }) => <TwoLines first={stayDates(row.original)} second={plural(row.original.guests, "guest")} /> },
  { id: "pays", header: "Pays With", cell: ({ row }) => paysWith(row.original) },
  { id: "status", header: "Status", cell: ({ row }) => (
    <span className="tw:flex tw:flex-col tw:items-start tw:gap-1">
      <StayBadge status={row.original.status} />
      {row.original.moneyToSettle ? <ToneBadge tone="orange">Money to settle</ToneBadge> : null}
    </span>
  ) },
];

type Dialog = { kind: "accept" | "complete" | "payment" | "check-in" | "cancel" | "decline" | "no-show" | "settled"; stay: StaffStay };

export function RoomStaysPanel() {
  const bookings = useBookings();
  const isRowUnread = useUnreadRows<StaffStay>("redemption-booking");
  const canBook = useCanBook();
  const canPay = useOperation("finance.verify");
  const canSettle = useOperation("finance.refund");
  const canUndo = useOperation("redemption.configure");
  const { identity } = useDevIdentity();
  const isSuperAdmin = identity.roles.includes("super_admin");
  const { run, submit, dialog: confirmDialog } = useBookingRun();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const today = manilaToday();
  const list = [...(bookings.data?.stays ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  const count = (test: (stay: StaffStay) => boolean) => list.filter(test).length.toLocaleString("en-PH");

  const closed = (stay: StaffStay) => stay.status === "requested" && placeClosed(bookings.data?.setup.venues.find((venue) => venue.key === stay.venueKey), nightsOfStay(stay.checkIn, stay.checkOut));

  /** Points need two people: whoever asked for the stay does not accept it. */
  const ownRequest = (stay: StaffStay) => stay.weekdayPoints + stay.weekendPoints > 0 && stay.createdById === identity.id;

  // Each button follows what the server accepts for that status, day and card.
  const actionsOf = (stay: StaffStay): BookingItem[] => {
    const open = (kind: Dialog["kind"]) => () => { setDetailId(null); setDialog({ kind, stay }); };
    const name = `${stay.reference} of ${stay.card.customerName}`;
    const items: BookingItem[] = [];
    const { status } = stay;
    const usable = !stay.card.cardStopped;
    if (canBook && status === "requested") {
      if (usable && !closed(stay) && (!ownRequest(stay) || isSuperAdmin)) {
        const asks = ownRequest(stay) || (stay.moneyNights > 0 && stay.moneyCentavos === null);
        items.push({ key: "accept", label: "Accept Stay", icon: CircleCheck, variant: "success", next: true, onClick: asks ? open("accept") : () => run(
          { action: "stay-accept", id: stay.id },
          { title: "Accept this stay?", description: name, confirmText: "Accept Stay", tone: "success", successTitle: "Stay accepted.", errorTitle: "Could not accept the stay." }) });
      }
      items.push({ key: "decline", label: "Decline Request", icon: CircleX, tone: "danger", variant: "destructive", onClick: open("decline") });
    }
    if (canPay && stay.paymentLate) items.push({ key: "payment", label: "Record Late Payment", icon: Receipt, onClick: open("payment") });
    if (canPay && status === "pending_payment") items.push({ key: "payment", label: "Approve Payment", icon: Receipt, variant: "success", next: true, onClick: open("payment") });
    if (canBook && status === "confirmed") {
      if (usable && today >= stay.checkIn && today <= stay.checkOut) items.push({ key: "check-in", label: "Check In", icon: LogIn, variant: "success", next: true, onClick: open("check-in") });
      if (today > stay.checkIn) items.push({ key: "no-show", label: "Record No-Show", icon: CalendarX, tone: "danger", variant: "destructive", onClick: open("no-show") });
    }
    if (canBook && status === "checked_in" && today > stay.checkIn) items.push({ key: "complete", label: "Complete Stay", icon: BadgeCheck, variant: "success", next: true, onClick: open("complete") });
    if (canBook && (status === "requested" || status === "pending_payment" || status === "confirmed" || (status === "checked_in" && canUndo))) {
      items.push({ key: "cancel", label: "Cancel Stay", icon: Ban, tone: "danger", variant: "destructive", onClick: open("cancel") });
    }
    if (canSettle && stay.moneyToSettle) items.push({ key: "settled", label: "Record Money Settled", icon: Wallet, next: true, onClick: open("settled") });
    return items;
  };
  const stay = detailId ? list.find((item) => item.id === detailId) : undefined;
  const close = () => setDialog(null);

  return (
    <QueryState isLoading={bookings.isLoading} error={bookings.error} onRetry={() => void bookings.refetch()}>
      <AdminStatGrid columns={3}>
        <AdminStatCard label="New Requests" value={count((item) => item.status === "requested")} icon={Clock} tone="accent" />
        <AdminStatCard label="Waiting For Payment" value={count((item) => item.status === "pending_payment")} icon={Receipt} tone="info" />
        <AdminStatCard label="Due To Stay Today" value={count((item) => item.status === "confirmed" && item.checkIn <= today && item.checkOut >= today)} icon={BedDouble} tone="success" />
      </AdminStatGrid>
      <DataTable data={list} columns={stayColumns} getRowId={(row) => row.id} isRowUnread={isRowUnread} emptyText="No room stays yet." caption="Room Stays"
        onRowOpen={(row) => setDetailId(row.id)} getRowLabel={(row) => `Open stay ${row.reference} of ${row.card.customerName}`}
        rowActions={(row) => {
          const actions = actionsOf(row);
          return actions.length ? <RowActionsMenu itemName={`stay ${row.reference}`} extraItems={actions} /> : undefined;
        }} />
      {stay ? <ReadOpenedRecord type="redemption-booking" id={stay.id} /> : null}
      <RecordDetailsSheet
        open={stay !== undefined}
        onClose={() => setDetailId(null)}
        title={stay ? `Stay ${stay.reference}` : "Stay"}
        subtitle={stay?.card.customerName}
        badge={stay ? <StayBadge status={stay.status} /> : undefined}
        sections={stay ? [
          ...(stoppedText(stay.card) || closed(stay) || stay.moneyToSettle || (stay.status === "requested" && ownRequest(stay) && !isSuperAdmin) ? [{ title: "Check First", tone: "warning" as const, content: (
            <div className="tw:flex tw:flex-col tw:gap-2">
              {stay.card.cardStopped ? <InfoNote tone="danger">{stoppedText(stay.card)}. This stay cannot be accepted or checked in now.</InfoNote> : null}
              {stay.status === "requested" && ownRequest(stay) && !isSuperAdmin ? <InfoNote tone="warning">You asked for this stay, and it uses points. Another person accepts it.</InfoNote> : null}
              {closed(stay) ? <InfoNote tone="danger">This place is closed on these days now. Decline the request, or open the place first.</InfoNote> : null}
              {stay.moneyToSettle ? <InfoNote tone="warning">Money was received for a stay that ended. Finance must settle it with the member.</InfoNote> : null}
            </div>
          ) }] : []),
          {
            title: "Stay",
            rows: [
              { label: "Place", value: stay.venueName },
              { label: "Room", value: stay.roomName },
              { label: "Arrival", value: formatDate(stay.checkIn) },
              { label: "Departure", value: formatDate(stay.checkOut) },
              { label: "Guests", value: stay.guests },
              { label: "Pays with", value: paysWith(stay) },
              { label: "Free to cancel until", value: momentLabel(stay.cutoffAt) },
              ...(stay.provisional ? [{ label: "First stay", value: "Points are taken at check-in" }] : []),
              ...(stay.moneyReference ? [{ label: "Receipt number", value: stay.moneyReference }] : []),
              ...(stay.note ? [{ label: "Note", value: stay.note, wide: true }] : []),
              ...(stay.endReason ? [{ label: "Reason", value: stay.endReason, wide: true }] : []),
            ],
          },
          holderSection(stay.card),
        ] : []}
        footer={stay ? <DetailActions actions={actionsOf(stay)} /> : undefined}
      />
      {dialog?.kind === "accept" ? <AcceptDialog stay={dialog.stay} ownRequest={ownRequest(dialog.stay)} onClose={close} /> : null}
      {dialog?.kind === "complete" ? <CompleteDialog stay={dialog.stay} onClose={close} /> : null}
      {dialog?.kind === "payment" ? <PaymentDialog stay={dialog.stay} onClose={close} /> : null}
      {dialog?.kind === "check-in" ? <CheckInDialog stay={dialog.stay} onClose={close} /> : null}
      {dialog?.kind === "cancel" ? <CancelStayDialog stay={dialog.stay} onClose={close} /> : null}
      {dialog?.kind === "decline" ? <ReasonDialog open danger title="Decline Request" description={`${dialog.stay.reference}, ${dialog.stay.card.customerName}`} placeholder="Example: The room is under repair on these dates." confirmText="Decline Request"
        successText="Request declined." onClose={close} onSubmit={(reason) => submit({ action: "stay-decline", id: dialog.stay.id, reason })} /> : null}
      {dialog?.kind === "no-show" ? <ReasonDialog open danger title="Record No-Show" description={`${dialog.stay.reference}, ${dialog.stay.card.customerName}. The reserved points are lost.`} placeholder="Example: The guest did not come and did not answer our calls." confirmText="Record No-Show"
        successText="No-show recorded." onClose={close} onSubmit={(reason) => submit({ action: "stay-no-show", id: dialog.stay.id, reason })} /> : null}
      {dialog?.kind === "settled" ? <ReasonDialog open title="Record Money Settled" description={`${dialog.stay.reference}, ${dialog.stay.card.customerName}`} label="What was done" placeholder="Example: Paid back in cash, receipt 1024." confirmText="Record"
        successText="Money settled." onClose={close} onSubmit={(note) => submit({ action: "stay-settled", id: dialog.stay.id, note })} /> : null}
      {confirmDialog}
    </QueryState>
  );
}
