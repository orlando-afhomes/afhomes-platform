"use client";

import { useState } from "react";
import { BellRing, UserMinus } from "lucide-react";
import { useBookings } from "@/data/business-queries";
import type { StaffWait } from "@/modules/booking/types";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { QueryState } from "@/shared/components/modern/query-state";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { RowActionsMenu } from "@/shared/components/modern/row-menu";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { formatDate } from "@/shared/lib/format-date";
import { HolderCell, holderSection, momentLabel, stoppedText, TwoLines, useBookingRun, useCanBook, type BookingItem } from "../components/booking-shared";
import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";

/** Where this member stands, in words. */
function lineText(wait: StaffWait): string {
  if (wait.status === "offered") return wait.offeredUntil ? `Room kept until ${momentLabel(wait.offeredUntil)}` : "Room kept";
  if (wait.place === null) return "Skipped: the card cannot be used";
  const place = wait.place === 1 ? "First on the list" : `Number ${wait.place} on the list`;
  return wait.roomFree ? `${place}, a room is free` : place;
}

const WaitBadge = ({ wait }: { wait: StaffWait }) => (wait.status === "offered" ? <StatusBadge status="released" label="Room Kept" /> : <StatusBadge status="pending" label="Waiting" />);

const waitColumns: ColumnDef<StaffWait, unknown>[] = [
  { id: "night", header: "Night", cell: ({ row }) => <span className="tw:font-semibold">{formatDate(row.original.date)}</span> },
  { id: "room", header: "Room", cell: ({ row }) => <TwoLines first={row.original.roomName} second={row.original.venueName} /> },
  { id: "member", header: "Member", cell: ({ row }) => <HolderCell card={row.original.card} /> },
  { id: "line", header: "Place In Line", cell: ({ row }) => lineText(row.original) },
  { id: "status", header: "Status", cell: ({ row }) => <WaitBadge wait={row.original} /> },
];

export function WaitingListPanel() {
  const bookings = useBookings();
  const isRowUnread = useUnreadRows<StaffWait>("stay-wait");
  const canBook = useCanBook();
  const { run, dialog: confirmDialog } = useBookingRun();
  const [detailId, setDetailId] = useState<string | null>(null);
  const list = bookings.data?.waits ?? [];

  const actionsOf = (wait: StaffWait): BookingItem[] => {
    if (!canBook || (wait.status !== "waiting" && wait.status !== "offered")) return [];
    const setup = bookings.data?.setup;
    const venue = setup?.venues.find((item) => item.key === setup.rooms.find((room) => room.key === wait.roomKey)?.venueKey);
    const name = `${wait.card.customerName}, ${wait.roomName} on ${formatDate(wait.date)}`;
    const items: BookingItem[] = [];
    // Only the first member in line may be offered a room, and only while one is free.
    if (wait.status === "waiting" && wait.place === 1 && wait.roomFree && venue?.open && !venue.closedDates.includes(wait.date)) {
      items.push({ key: "offer", label: "Keep Room For Member", icon: BellRing, variant: "success", next: true, onClick: () => { setDetailId(null); run(
        { action: "wait-offer", id: wait.id },
        { title: "Keep the room for this member?", description: `${name}. It is theirs for up to 24 hours. Call or message them.`, confirmText: "Keep Room", tone: "success", successTitle: "Room kept for the member.", errorTitle: "Could not keep the room." }); } });
    }
    items.push({ key: "end", label: "Remove From List", icon: UserMinus, tone: "danger", variant: "destructive", onClick: () => { setDetailId(null); run(
      { action: "wait-end", id: wait.id },
      { title: "Remove from the waiting list?", description: name, confirmText: "Remove", danger: true, successTitle: "Removed from the list.", errorTitle: "Could not remove the entry." }); } });
    return items;
  };
  const wait = detailId ? list.find((item) => item.id === detailId) : undefined;

  return (
    <QueryState isLoading={bookings.isLoading} error={bookings.error} onRetry={() => void bookings.refetch()}>
      <InfoNote>Members join this list in their app when a night is full. When a room is free, keep it for the first in line.</InfoNote>
      <DataTable data={list} columns={waitColumns} getRowId={(row) => row.id} isRowUnread={isRowUnread} emptyText="No one is waiting for a room." caption="Waiting List"
        onRowOpen={(row) => setDetailId(row.id)} getRowLabel={(row) => `Open waiting entry of ${row.card.customerName} for ${formatDate(row.date)}`}
        rowActions={(row) => {
          const actions = actionsOf(row);
          return actions.length ? <RowActionsMenu itemName={`waiting entry of ${row.card.customerName}`} extraItems={actions} /> : undefined;
        }} />
      {wait ? <ReadOpenedRecord type="stay-wait" id={wait.id} /> : null}
      <RecordDetailsSheet
        open={wait !== undefined}
        onClose={() => setDetailId(null)}
        title={wait ? `Waiting for ${wait.roomName}` : "Waiting"}
        subtitle={wait?.card.customerName}
        badge={wait ? <WaitBadge wait={wait} /> : undefined}
        sections={wait ? [
          {
            title: "Request",
            rows: [
              { label: "Night", value: formatDate(wait.date) },
              { label: "Room", value: wait.roomName },
              { label: "Place", value: wait.venueName },
              { label: "Asked on", value: momentLabel(wait.createdAt) },
              { label: "Line", value: stoppedText(wait.card) ?? lineText(wait), wide: true },
            ],
          },
          holderSection(wait.card),
        ] : []}
        footer={wait ? <DetailActions actions={actionsOf(wait)} /> : undefined}
      />
      {confirmDialog}
    </QueryState>
  );
}
