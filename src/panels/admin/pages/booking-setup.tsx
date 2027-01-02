"use client";

import { useState } from "react";
import { CalendarPlus, Pencil, Trash2 } from "lucide-react";
import { useBookings, useBookingSetupAction, useOperation } from "@/data/business-queries";
import { manilaToday } from "@/modules/accreditation/dates";
import type { BookingHoliday, BookingRoom, BookingVenue } from "@/modules/booking/types";
import { publishedPrice } from "@/modules/vip-work/rules";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { Money } from "@/shared/components/modern/money";
import { QueryState } from "@/shared/components/modern/query-state";
import { RowActionsMenu } from "@/shared/components/modern/row-menu";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { formatDate } from "@/shared/lib/format-date";
import { Button } from "@/shared/ui/button";
import { clockLabel, plural, TwoLines } from "../components/booking-shared";
import { HolidayDialog, PlaceDialog, RoomDialog, WEEKDAYS } from "../components/setup-dialogs";

function placeRules(venue: BookingVenue): string {
  const closed = venue.closedDates.length ? `, ${plural(venue.closedDates.length, "closed day")}` : "";
  if (venue.kind === "rooms") return `Check-in ${clockLabel(venue.checkInTime)}, free to cancel up to ${venue.cutoffHours} hours before${closed}`;
  const times = venue.tableTimes.length ? venue.tableTimes.map(clockLabel).join(", ") : "No table times yet";
  const off = venue.closedWeekdays.length ? `, none on ${venue.closedWeekdays.map((day) => WEEKDAYS[day]).join(" and ")}` : "";
  return `${times}; ${plural(venue.tableSeats, "seat")}${off}${closed}`;
}

const placeColumns: ColumnDef<BookingVenue, unknown>[] = [
  { id: "place", header: "Place", cell: ({ row }) => <span className="tw:font-semibold">{row.original.name}</span> },
  { id: "rules", header: "Booking Rules", cell: ({ row }) => placeRules(row.original) },
  { id: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.open ? "open" : "closed"} label={row.original.open ? "Open" : "Closed"} /> },
];

export function BookingSetupPanel() {
  const bookings = useBookings();
  const action = useBookingSetupAction();
  const canEdit = useOperation("redemption.configure");
  const { confirmRun, dialog: confirmDialog } = useConfirmRun();
  const [place, setPlace] = useState<BookingVenue | null>(null);
  const [room, setRoom] = useState<BookingRoom | null>(null);
  const [adding, setAdding] = useState(false);
  const setup = bookings.data?.setup;

  const roomColumns: ColumnDef<BookingRoom, unknown>[] = [
    { id: "room", header: "Room", cell: ({ row }) => <TwoLines first={row.original.name} second={setup?.venues.find((venue) => venue.key === row.original.venueKey)?.name ?? ""} /> },
    { id: "units", header: "Rooms", cell: ({ row }) => <TwoLines first={row.original.units} second={`Up to ${plural(row.original.maxGuests, "guest")}`} /> },
    { id: "price", header: "Price Per Night", cell: ({ row }) => {
      const price = publishedPrice(row.original.prices, manilaToday());
      return price ? <Money value={price} /> : "Given by staff, no points";
    } },
  ];
  const holidayColumns: ColumnDef<BookingHoliday, unknown>[] = [
    { id: "date", header: "Date", cell: ({ row }) => <span className="tw:font-semibold">{formatDate(row.original.date)}</span> },
    { id: "name", header: "Holiday", cell: ({ row }) => row.original.name },
  ];
  const remove = (holiday: BookingHoliday) => confirmRun({
    title: "Remove this holiday?", description: `${holiday.name}, ${formatDate(holiday.date)}`, confirmText: "Remove", danger: true,
    action: () => action.mutateAsync({ action: "holiday-remove", date: holiday.date }), successTitle: "Holiday removed.", errorTitle: "Could not remove the holiday.",
  });

  return (
    <QueryState isLoading={bookings.isLoading} error={bookings.error} onRetry={() => void bookings.refetch()}>
      <InfoNote>Every place stays closed until you open it here. Members and staff can book only open places.</InfoNote>
      <section className="tw:flex tw:flex-col tw:gap-3" aria-label="Places">
        <h2 className="tw:text-base tw:font-semibold">Places</h2>
        <DataTable data={setup?.venues ?? []} columns={placeColumns} getRowId={(row) => row.key} caption="Places" emptyText="No places."
          rowActions={(row) => canEdit ? <RowActionsMenu itemName={row.name} extraItems={[{ key: "edit", label: "Edit Place", icon: Pencil, onClick: () => setPlace(row) }]} /> : undefined} />
      </section>
      <section className="tw:flex tw:flex-col tw:gap-3" aria-label="Rooms">
        <h2 className="tw:text-base tw:font-semibold">Rooms</h2>
        <DataTable data={setup?.rooms ?? []} columns={roomColumns} getRowId={(row) => row.key} caption="Rooms" emptyText="No rooms."
          rowActions={(row) => canEdit ? <RowActionsMenu itemName={row.name} extraItems={[{ key: "edit", label: "Edit Room", icon: Pencil, onClick: () => setRoom(row) }]} /> : undefined} />
      </section>
      <section className="tw:flex tw:flex-col tw:gap-3" aria-label="Holidays">
        <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
          <h2 className="tw:text-base tw:font-semibold">Holidays</h2>
          {canEdit ? <Button type="button" onClick={() => setAdding(true)}><CalendarPlus aria-hidden="true" />Add Holiday</Button> : null}
        </div>
        <DataTable data={setup?.holidays ?? []} columns={holidayColumns} getRowId={(row) => row.date} caption="Holidays" emptyText="No holidays."
          rowActions={(row) => canEdit ? <RowActionsMenu itemName={row.name} extraItems={[{ key: "remove", label: "Remove Holiday", icon: Trash2, tone: "danger", onClick: () => remove(row) }]} /> : undefined} />
      </section>
      {place ? <PlaceDialog venue={place} onClose={() => setPlace(null)} /> : null}
      {room ? <RoomDialog room={room} onClose={() => setRoom(null)} /> : null}
      {adding ? <HolidayDialog onClose={() => setAdding(false)} /> : null}
      {confirmDialog}
    </QueryState>
  );
}
