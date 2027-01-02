"use client";

import { useState } from "react";
import { BedDouble, CalendarPlus, Clock, Settings2, Utensils } from "lucide-react";
import { AreaPage } from "@/shared/components/admin";
import { Button } from "@/shared/ui/button";
import { NewBookingDialog, type NewKind } from "../components/booking-dialogs";
import { useCanBook } from "../components/booking-shared";
import { useAdminAreaTabAccess } from "../use-navigation";
import { BookingSetupPanel } from "./booking-setup";
import { RoomStaysPanel } from "./room-stays";
import { TableBookingsPanel } from "./table-bookings";
import { WaitingListPanel } from "./waiting-list";

const NEW_BOOKING: Record<string, NewKind> = { stays: "stay", tables: "table" };

/** Bookings area (ADMIN_AREA_TABS.bookings). */
export function BookingsAreaPage() {
  const access = useAdminAreaTabAccess("bookings");
  const canBook = useCanBook();
  const [adding, setAdding] = useState<NewKind | null>(null);
  return (
    <>
      <AreaPage
        anyOf={["redemption"]}
        title="Bookings"
        actions={(tab) => canBook && NEW_BOOKING[tab] ? <Button type="button" onClick={() => setAdding(NEW_BOOKING[tab])}><CalendarPlus aria-hidden="true" />New Booking</Button> : null}
        tabs={[
          { value: "stays", label: "Room Stays", icon: BedDouble, allowed: access.stays, render: () => <RoomStaysPanel /> },
          { value: "tables", label: "Restaurant Tables", icon: Utensils, allowed: access.tables, render: () => <TableBookingsPanel /> },
          { value: "waiting", label: "Waiting List", icon: Clock, allowed: access.waiting, render: () => <WaitingListPanel /> },
          { value: "setup", label: "Booking Setup", icon: Settings2, allowed: access.setup, render: () => <BookingSetupPanel /> },
        ]}
      />
      {adding ? <NewBookingDialog kind={adding} onClose={() => setAdding(null)} /> : null}
    </>
  );
}
