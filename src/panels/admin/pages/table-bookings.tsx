"use client";

import { useState } from "react";
import { Ban, CalendarClock, CircleCheck, CircleX, Clock, UserCheck, UserX } from "lucide-react";
import { useBookings } from "@/data/business-queries";
import { manilaToday } from "@/modules/accreditation/dates";
import { placeClosed } from "@/modules/booking/rules";
import type { StaffTable } from "@/modules/booking/types";
import { AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { ReasonDialog } from "@/shared/components/modern/form-dialog";
import { QueryState } from "@/shared/components/modern/query-state";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { RowActionsMenu } from "@/shared/components/modern/row-menu";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import { clockLabel, HolderCell, holderSection, plural, TableBadge, TwoLines, useBookingRun, useCanBook, type BookingItem } from "../components/booking-shared";
import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";

const tableColumns: ColumnDef<StaffTable, unknown>[] = [
  { id: "booking", header: "Booking", cell: ({ row }) => <TwoLines first={row.original.reference} second={row.original.venueName} /> },
  { id: "member", header: "Member", cell: ({ row }) => <HolderCell card={row.original.card} /> },
  { id: "when", header: "Day And Time", cell: ({ row }) => <TwoLines first={formatDate(row.original.date)} second={clockLabel(row.original.time)} /> },
  { id: "guests", header: "Guests", cell: ({ row }) => <TwoLines first={plural(row.original.people, "guest")} second={row.original.occasion ? humanize(row.original.occasion) : ""} /> },
  { id: "status", header: "Status", cell: ({ row }) => <TableBadge status={row.original.status} /> },
];

type Dialog = { kind: "decline" | "cancel"; table: StaffTable };

export function TableBookingsPanel() {
  const bookings = useBookings();
  const isRowUnread = useUnreadRows<StaffTable>("restaurant-reservation");
  const canBook = useCanBook();
  const { run, submit, dialog: confirmDialog } = useBookingRun();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const today = manilaToday();
  const [openedAt] = useState(() => Date.now());
  // The list is read again while the page stays open, so a table whose time has come gets its buttons.
  const now = Math.max(openedAt, bookings.dataUpdatedAt);
  const list = [...(bookings.data?.tables ?? [])].sort((a, b) => b.date.localeCompare(a.date) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
  const count = (test: (table: StaffTable) => boolean) => list.filter(test).length.toLocaleString("en-PH");

  const closed = (table: StaffTable) => table.status === "requested" && placeClosed(bookings.data?.setup.venues.find((venue) => venue.key === table.venueKey), [table.date]);

  const actionsOf = (table: StaffTable): BookingItem[] => {
    if (!canBook || (table.status !== "requested" && table.status !== "confirmed")) return [];
    const open = (kind: Dialog["kind"]) => () => { setDetailId(null); setDialog({ kind, table }); };
    const name = `${table.reference} of ${table.card.customerName}`;
    const items: BookingItem[] = [];
    if (table.status === "requested") {
      if (!closed(table)) items.push({ key: "confirm", label: "Confirm Table", icon: CircleCheck, variant: "success", next: true, onClick: () => run(
        { action: "table-confirm", id: table.id },
        { title: "Confirm this table?", description: name, confirmText: "Confirm Table", tone: "success", successTitle: "Table confirmed.", errorTitle: "Could not confirm the table." }) });
      items.push({ key: "decline", label: "Decline Request", icon: CircleX, tone: "danger", variant: "destructive", onClick: open("decline") });
    } else if (now >= Date.parse(`${table.date}T${table.time}:00+08:00`)) {
      items.push({ key: "came", label: "They Came", icon: UserCheck, variant: "success", next: true, onClick: () => run(
        { action: "table-came", id: table.id },
        { title: "Record that they came?", description: name, confirmText: "They Came", tone: "success", successTitle: "Visit recorded.", errorTitle: "Could not record the visit." }) });
      items.push({ key: "missed", label: "Did Not Come", icon: UserX, tone: "danger", variant: "destructive", onClick: () => run(
        { action: "table-missed", id: table.id },
        { title: "Record that they did not come?", description: name, confirmText: "Did Not Come", danger: true, successTitle: "Recorded.", errorTitle: "Could not record it." }) });
    }
    items.push({ key: "cancel", label: "Cancel Table", icon: Ban, tone: "danger", variant: "destructive", onClick: open("cancel") });
    return items;
  };
  const table = detailId ? list.find((item) => item.id === detailId) : undefined;
  const close = () => setDialog(null);

  return (
    <QueryState isLoading={bookings.isLoading} error={bookings.error} onRetry={() => void bookings.refetch()}>
      <AdminStatGrid columns={3}>
        <AdminStatCard label="New Requests" value={count((item) => item.status === "requested")} icon={Clock} tone="accent" />
        <AdminStatCard label="Confirmed Today" value={count((item) => item.status === "confirmed" && item.date === today)} icon={CircleCheck} tone="success" />
        <AdminStatCard label="Confirmed Later" value={count((item) => item.status === "confirmed" && item.date > today)} icon={CalendarClock} tone="info" />
      </AdminStatGrid>
      <DataTable data={list} columns={tableColumns} getRowId={(row) => row.id} isRowUnread={isRowUnread} emptyText="No restaurant tables yet." caption="Restaurant Tables"
        onRowOpen={(row) => setDetailId(row.id)} getRowLabel={(row) => `Open table ${row.reference} of ${row.card.customerName}`}
        rowActions={(row) => {
          const actions = actionsOf(row);
          return actions.length ? <RowActionsMenu itemName={`table ${row.reference}`} extraItems={actions} /> : undefined;
        }} />
      {table ? <ReadOpenedRecord type="restaurant-reservation" id={table.id} /> : null}
      <RecordDetailsSheet
        open={table !== undefined}
        onClose={() => setDetailId(null)}
        title={table ? `Table ${table.reference}` : "Table"}
        subtitle={table?.card.customerName}
        badge={table ? <TableBadge status={table.status} /> : undefined}
        sections={table ? [
          ...(closed(table) ? [{ title: "Check First", tone: "warning" as const, content: <InfoNote tone="danger">This restaurant is closed on that day now. Decline the request, or open it first.</InfoNote> }] : []),
          {
            title: "Table",
            rows: [
              { label: "Place", value: table.venueName },
              { label: "Day", value: formatDate(table.date) },
              { label: "Time", value: clockLabel(table.time) },
              { label: "Guests", value: table.people },
              ...(table.occasion ? [{ label: "Occasion", value: humanize(table.occasion) }] : []),
              ...(table.note ? [{ label: "Note", value: table.note, wide: true }] : []),
              ...(table.endReason ? [{ label: "Reason", value: table.endReason, wide: true }] : []),
            ],
          },
          holderSection(table.card),
        ] : []}
        footer={table ? <DetailActions actions={actionsOf(table)} /> : undefined}
      />
      {dialog?.kind === "decline" ? <ReasonDialog open danger title="Decline Request" description={`${dialog.table.reference}, ${dialog.table.card.customerName}`} placeholder="Example: The restaurant is closed for a private event." confirmText="Decline Request"
        successText="Request declined." onClose={close} onSubmit={(reason) => submit({ action: "table-decline", id: dialog.table.id, reason })} /> : null}
      {dialog?.kind === "cancel" ? <ReasonDialog open danger title="Cancel Table" description={`${dialog.table.reference}, ${dialog.table.card.customerName}`} placeholder="Example: The guest called to cancel." confirmText="Cancel Table"
        successText="Table cancelled." onClose={close} onSubmit={(reason) => submit({ action: "table-cancel", id: dialog.table.id, reason })} /> : null}
      {confirmDialog}
    </QueryState>
  );
}
