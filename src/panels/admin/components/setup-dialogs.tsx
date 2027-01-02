"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { useBookingSetupAction } from "@/data/business-queries";
import type { BookingRoom, BookingSetupAction, BookingVenue } from "@/modules/booking/types";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { CheckboxField, StandardDateField, TextField } from "@/shared/forms/modern";
import { formatDate } from "@/shared/lib/format-date";
import { Button } from "@/shared/ui/button";

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

function useSave(onClose: () => void) {
  const action = useBookingSetupAction();
  const [error, setError] = useState<string>();
  const save = async (input: BookingSetupAction, done: string) => {
    setError(undefined);
    try {
      await action.mutateAsync(input);
      toast.success(done);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Request failed.");
    }
  };
  return { save, error, setError, pending: action.isPending };
}

const whole = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : null);

/** Opening, closing and the rules of one place. */
export function PlaceDialog({ venue, onClose }: { venue: BookingVenue; onClose: () => void }) {
  const { save, error, setError, pending } = useSave(onClose);
  const rooms = venue.kind === "rooms";
  const [open, setOpen] = useState(venue.open);
  const [closedDates, setClosedDates] = useState(venue.closedDates);
  const [day, setDay] = useState("");
  const [cutoff, setCutoff] = useState(String(venue.cutoffHours));
  const [checkIn, setCheckIn] = useState(venue.checkInTime);
  const [weekdays, setWeekdays] = useState(venue.closedWeekdays);
  const [times, setTimes] = useState(venue.tableTimes.join(", "));
  const [seats, setSeats] = useState(String(venue.tableSeats));
  const submit = () => {
    const tableTimes = times.split(",").map((value) => value.trim()).filter(Boolean);
    const cutoffHours = whole(cutoff);
    const tableSeats = whole(seats);
    if (rooms && (cutoffHours === null || cutoffHours > 720)) return setError("Enter the free cancel hours, 0 to 720.");
    if (rooms && !CLOCK.test(checkIn)) return setError("Enter the check-in time as HH:MM, for example 14:00.");
    if (!rooms && tableTimes.some((value) => !CLOCK.test(value))) return setError("Enter table times as HH:MM, separated by commas.");
    if (!rooms && (tableSeats === null || tableSeats > 1000)) return setError("Enter the number of seats, 0 to 1,000.");
    void save({ action: "venue", key: venue.key, version: venue.version, open, closedDates, cutoffHours: cutoffHours ?? venue.cutoffHours, checkInTime: checkIn, closedWeekdays: weekdays, tableTimes, tableSeats: tableSeats ?? venue.tableSeats }, "Place saved.");
  };
  return (
    <FormDialog open title={venue.name} submitText="Save Place" size="lg" scrollBody pending={pending} error={error} onClose={onClose} onSubmit={submit}>
      <CheckboxField label="Open for booking" checked={open} onChange={setOpen} />
      {rooms ? (
        <>
          <TextField label="Free cancel hours" required value={cutoff} onChange={setCutoff} inputMode="numeric" maxLength={3} hint="Hours before check-in until which cancelling costs nothing." />
          <TextField label="Check-in time (HH:MM)" required value={checkIn} onChange={setCheckIn} maxLength={5} />
        </>
      ) : (
        <>
          <TextField label="Table times" value={times} onChange={setTimes} placeholder="11:00, 12:00, 18:00" hint="24-hour times, separated by commas." />
          <TextField label="Seats at one time" value={seats} onChange={setSeats} inputMode="numeric" maxLength={4} placeholder="40" />
          <fieldset className="tw:flex tw:flex-wrap tw:gap-x-4">
            <legend className="tw:text-sm tw:font-medium">No service on</legend>
            {WEEKDAYS.map((name, index) => <CheckboxField key={name} label={name} checked={weekdays.includes(index)}
              onChange={(next) => setWeekdays((current) => (next ? [...current, index] : current.filter((value) => value !== index)))} />)}
          </fieldset>
        </>
      )}
      <div className="tw:flex tw:items-end tw:gap-2">
        <StandardDateField label="Closed day" value={day} onChange={setDay} className="tw:flex-1" />
        <Button type="button" variant="outline" className="tw:min-h-11" disabled={!day} onClick={() => { setClosedDates((current) => [...new Set([...current, day])].sort()); setDay(""); }}>Add Day</Button>
      </div>
      {closedDates.length ? (
        <ul className="tw:flex tw:flex-wrap tw:gap-2" aria-label="Closed days">
          {closedDates.map((date) => (
            <li key={date}>
              <Button type="button" variant="outline" size="sm" aria-label={`Remove closed day ${formatDate(date)}`} onClick={() => setClosedDates((current) => current.filter((value) => value !== date))}>
                {formatDate(date)}<X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </FormDialog>
  );
}

export function RoomDialog({ room, onClose }: { room: BookingRoom; onClose: () => void }) {
  const { save, error, setError, pending } = useSave(onClose);
  const [units, setUnits] = useState(String(room.units));
  const [maxGuests, setMaxGuests] = useState(String(room.maxGuests));
  const submit = () => {
    const count = whole(units);
    const guests = whole(maxGuests);
    if (count === null || count > 200) return setError("Enter the number of rooms, 0 to 200.");
    if (guests === null || guests < 1) return setError("Enter the most guests for one room.");
    void save({ action: "room", key: room.key, version: room.version, units: count, maxGuests: guests }, "Room saved.");
  };
  return (
    <FormDialog open title={room.name} submitText="Save Room" size="lg" scrollBody pending={pending} error={error} onClose={onClose} onSubmit={submit}>
      <TextField label="Number of rooms" required value={units} onChange={setUnits} inputMode="numeric" maxLength={3} hint="0 hides this room from members." />
      <TextField label="Most guests" required value={maxGuests} onChange={setMaxGuests} inputMode="numeric" maxLength={2} placeholder="4" />
      <InfoNote>{`The price comes from VIP Settings, Add Room Price, under the room name "${room.name}". Without a price there, staff give it for each stay and points cannot pay.`}</InfoNote>
    </FormDialog>
  );
}

export function HolidayDialog({ onClose }: { onClose: () => void }) {
  const { save, error, setError, pending } = useSave(onClose);
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const submit = () => {
    if (!date || !name.trim()) return setError("Enter the date and the name.");
    void save({ action: "holiday-add", date, name: name.trim() }, "Holiday added.");
  };
  return (
    <FormDialog open title="Add Holiday" submitText="Add Holiday" pending={pending} error={error} onClose={onClose} onSubmit={submit}>
      <StandardDateField label="Date" required value={date} onChange={setDate} />
      <TextField label="Holiday name" required value={name} onChange={setName} maxLength={80} placeholder="Town Fiesta" />
      <InfoNote>A holiday night costs the weekend points and price. Stays already booked do not change.</InfoNote>
    </FormDialog>
  );
}
