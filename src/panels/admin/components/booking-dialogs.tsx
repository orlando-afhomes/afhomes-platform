"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useBookingAction, useBookingMemberPlan, useBookingMembers, useBookings } from "@/data/business-queries";
import { manilaToday } from "@/modules/accreditation/dates";
import { bookingWindow, cancelOutcome, MAX_PARTY, NOTE_LENGTH, planStay, stayProblem, type StayProblem } from "@/modules/booking/rules";
import { TABLE_OCCASIONS, type BookingAction, type BookingMember, type StaffBookings, type StaffStay, type TableOccasion, type VenueKey } from "@/modules/booking/types";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { CheckboxField, MoneyField, SelectField, StandardDateField, TextAreaField, TextField } from "@/shared/forms/modern";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import { formatPeso, parsePesoToCentavos } from "@/shared/lib/money";
import { clockLabel, momentLabel, plural } from "./booking-shared";

const messageOf = (failure: unknown) => (failure instanceof Error ? failure.message : "Request failed.");

/** Sends one booking change and keeps a refusal inside the dialog. */
function useSend(onClose: () => void) {
  const action = useBookingAction();
  const [error, setError] = useState<string>();
  const send = async (input: BookingAction, done: string) => {
    setError(undefined);
    try {
      await action.mutateAsync(input);
      toast.success(done);
      onClose();
    } catch (failure) {
      setError(messageOf(failure));
    }
  };
  return { send, error, setError, pending: action.isPending };
}

/** Accepting a stay that has no price yet, or one that a Super Administrator asked for themselves. */
export function AcceptDialog({ stay, ownRequest, onClose }: { stay: StaffStay; ownRequest: boolean; onClose: () => void }) {
  const { send, error, setError, pending } = useSend(onClose);
  const [price, setPrice] = useState("");
  const [reason, setReason] = useState("");
  const needsPrice = stay.moneyNights > 0 && stay.moneyCentavos === null;
  const submit = () => {
    const moneyCentavos = needsPrice ? parsePesoToCentavos(price) : null;
    if (needsPrice && !moneyCentavos) return setError("Enter the price of the nights paid with money.");
    if (ownRequest && !reason.trim()) return setError("Write why you are accepting your own request.");
    void send({ action: "stay-accept", id: stay.id, ...(moneyCentavos ? { moneyCentavos } : {}), ...(ownRequest ? { reason: reason.trim() } : {}) }, "Stay accepted.");
  };
  return (
    <FormDialog open title="Accept Stay" description={`${stay.reference}, ${stay.card.customerName}`} submitText="Accept Stay" submitVariant="success"
      pending={pending} error={error} onClose={onClose} onSubmit={submit}>
      {needsPrice ? <MoneyField label="Total price" required value={price} onChange={setPrice} hint={`For ${plural(stay.moneyNights, "night")}, after the card discount.`} /> : null}
      {ownRequest ? <TextAreaField label="Reason for accepting your own request" placeholder="Example: No other manager is on duty today." required value={reason} onChange={setReason} maxLength={300} /> : null}
    </FormDialog>
  );
}

/** The guest left. Nights after that give their points back, never money. A first night the guest missed counts as used (doc 10, 2026-12-31). */
export function CompleteDialog({ stay, onClose }: { stay: StaffStay; onClose: () => void }) {
  const { send, error, setError, pending } = useSend(onClose);
  const past = stay.nights.filter((night) => night.date < manilaToday()).length;
  const [nights, setNights] = useState(String(past));
  const submit = () => {
    const nightsStayed = Number(nights);
    if (!Number.isInteger(nightsStayed) || nightsStayed < 1 || nightsStayed > past) return setError(`Enter the nights used, from 1 to ${past}.`);
    void send({ action: "stay-complete", id: stay.id, nightsStayed }, "Stay completed.");
  };
  return (
    <FormDialog open title="Complete Stay" description={`${stay.reference}, ${stay.card.customerName}`} submitText="Complete Stay" submitVariant="success"
      pending={pending} error={error} onClose={onClose} onSubmit={submit}>
      <TextField label="Nights used" required value={nights} onChange={setNights} inputMode="numeric" maxLength={2} hint={`Booked: ${plural(stay.nights.length, "night")}. Count from the booked arrival day, also when the guest came late. Points of the nights after the guest left go back to the card, never as money.`} />
    </FormDialog>
  );
}

export function PaymentDialog({ stay, onClose }: { stay: StaffStay; onClose: () => void }) {
  const { send, error, setError, pending } = useSend(onClose);
  const [reference, setReference] = useState("");
  const submit = () => {
    if (!reference.trim()) return setError("Enter the number on the receipt.");
    void send({ action: "stay-payment", id: stay.id, reference: reference.trim() }, stay.paymentLate ? "Receipt recorded. Settle the money with the member." : "Payment approved. The stay is confirmed.");
  };
  return (
    <FormDialog open title="Approve Payment" description={`${stay.reference}, ${stay.card.customerName}`} submitText="Approve Payment" submitVariant="success"
      pending={pending} error={error} onClose={onClose} onSubmit={submit}>
      <InfoNote>{stay.moneyCentavos === null ? "Check the receipt before approving." : `Amount to check on the receipt: ${formatPeso(stay.moneyCentavos)}.`}</InfoNote>
      {stay.paymentLate ? <InfoNote tone="warning">The arrival day has ended, so this stay will not be confirmed. The receipt is recorded and the money must be settled with the member.</InfoNote> : null}
      <TextField label="Receipt number" required value={reference} onChange={setReference} maxLength={40} />
    </FormDialog>
  );
}

export function CheckInDialog({ stay, onClose }: { stay: StaffStay; onClose: () => void }) {
  const { send, error, setError, pending } = useSend(onClose);
  const [holder, setHolder] = useState<"primary" | "supplementary">("primary");
  const [checked, setChecked] = useState(false);
  const submit = () => {
    if (!checked) return setError("Check the guest's valid ID first.");
    void send({ action: "stay-check-in", id: stay.id, holder, idChecked: true }, "Guest checked in.");
  };
  return (
    <FormDialog open title="Check In" description={`${stay.reference}, ${stay.card.customerName}`} submitText="Check In" submitVariant="success"
      pending={pending} error={error} onClose={onClose} onSubmit={submit}>
      {stay.provisional ? <InfoNote tone="warning">This is a first stay. The points are taken now, and only if the yearly spending goal is reached.</InfoNote> : null}
      <SelectField label="Who is staying" required value={holder} onChange={setHolder}
        options={[{ value: "primary", label: "Main cardholder" }, { value: "supplementary", label: "Extra cardholder" }]} />
      <CheckboxField label="I checked the guest's valid ID." checked={checked} onChange={(next) => { setChecked(next); setError(undefined); }} />
    </FormDialog>
  );
}

/** Cancelling a stay. The person sees what happens to the points before they confirm. */
export function CancelStayDialog({ stay, onClose }: { stay: StaffStay; onClose: () => void }) {
  const { send, error, setError, pending } = useSend(onClose);
  // A member can no longer cancel once the arrival day has passed or the guest is in; AFhomes still can.
  const [openedAt] = useState(() => Date.now());
  const memberOutcome = cancelOutcome(stay, manilaToday(), openedAt);
  const [by, setBy] = useState<"member" | "afhomes">(memberOutcome ? "member" : "afhomes");
  const [reason, setReason] = useState("");
  const outcome = by === "member" ? memberOutcome ?? "free" : "free";
  const points = stay.weekdayPoints + stay.weekendPoints;
  const submit = () => {
    if (!reason.trim()) return setError("Write the reason.");
    void send({ action: "stay-cancel", id: stay.id, by, reason: reason.trim(), expected: outcome }, "Stay cancelled.");
  };
  return (
    <FormDialog open title="Cancel Stay" description={`${stay.reference}, ${stay.card.customerName}`} submitText="Cancel Stay" submitVariant="destructive"
      pending={pending} error={error} onClose={onClose} onSubmit={submit}>
      <SelectField label="Who is cancelling" required value={by} onChange={(next) => { setBy(next); setError(undefined); }}
        options={[...(memberOutcome ? [{ value: "member" as const, label: "The member asked to cancel" }] : []), { value: "afhomes" as const, label: "AFhomes is cancelling" }]} />
      <InfoNote tone={outcome === "late" ? "danger" : "info"}>
        {outcome === "late" ? `The free time ended ${momentLabel(stay.cutoffAt)}. The ${points.toLocaleString("en-PH")} points of this stay will not come back.`
          : points ? "No points are lost." : "Nothing is lost."}
        {stay.moneyReference ? " The money paid must be settled with the member." : ""}
      </InfoNote>
      <TextAreaField label="Reason" placeholder="Example: The member called to change their plans." required value={reason} onChange={setReason} maxLength={300} />
    </FormDialog>
  );
}

const STAY_PROBLEMS: Record<StayProblem, string> = {
  closed: "This place is not open on these days.", room: "This room is not offered.", dates: "Choose dates from tomorrow up to one month ahead.",
  nights: "The stay is too long.", guests: "Too many or too few guests for this room.", note: "The note is too long.",
};

export type NewKind = "stay" | "table";

/** A booking staff make for a member at the desk or on the phone. */
export function NewBookingDialog({ kind, onClose }: { kind: NewKind; onClose: () => void }) {
  const bookings = useBookings();
  const list = useBookingMembers();
  const [membershipId, setMembershipId] = useState("");
  const members = list.data ?? [];
  const member = members.find((item) => item.membershipId === membershipId);
  const memberField = (
    <SelectField label="Member" required value={membershipId || undefined} loading={list.isLoading} placeholder="Find a cardholder"
      options={members.map((item) => ({ value: item.membershipId, label: `${item.customerName} (${item.vipNumber})` }))} onChange={setMembershipId} />
  );
  const shared = { member, memberField, onClose, loadError: bookings.error ?? list.error, data: bookings.data };
  return kind === "stay" ? <NewStay {...shared} /> : <NewTable {...shared} />;
}

type NewProps = {
  member: BookingMember | undefined;
  memberField: React.ReactNode;
  onClose: () => void;
  loadError: Error | null;
  data: StaffBookings | undefined;
};

function NewTable({ member, memberField, onClose, loadError, data }: NewProps) {
  const { send, error, setError, pending } = useSend(onClose);
  const places = (data?.setup.venues ?? []).filter((venue) => venue.kind === "tables" && venue.open);
  const [placeKey, setPlaceKey] = useState<VenueKey>();
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [people, setPeople] = useState("2");
  const [occasion, setOccasion] = useState<TableOccasion | "">("");
  const [note, setNote] = useState("");
  const place = places.find((venue) => venue.key === placeKey) ?? (places.length === 1 ? places[0] : undefined);
  const submit = () => {
    const count = Number(people);
    if (!member || !place || !date || !time) return setError("Choose the member, the place, the day and the time.");
    if (!Number.isInteger(count) || count < 1 || count > MAX_PARTY) return setError(`Enter 1 to ${MAX_PARTY} guests.`);
    void send({ action: "table-new", membershipId: member.membershipId, venueKey: place.key, date, time, people: count, ...(occasion ? { occasion } : {}), ...(note.trim() ? { note: note.trim() } : {}) }, "Table request saved.");
  };
  return (
    <FormDialog open title="New Table Booking" submitText="Save Request" size="lg" scrollBody pending={pending} error={error ?? loadError?.message} onClose={onClose} onSubmit={submit}>
      {data && !places.length ? <InfoNote tone="warning">No restaurant is open for booking yet.</InfoNote> : null}
      {memberField}
      <SelectField label="Place" required value={place?.key} options={places.map((venue) => ({ value: venue.key, label: venue.name }))} onChange={setPlaceKey} />
      <StandardDateField label="Day" required value={date} onChange={setDate} />
      <SelectField label="Time" required value={time || undefined} options={(place?.tableTimes ?? []).map((value) => ({ value, label: clockLabel(value) }))} onChange={setTime} />
      <TextField label="Guests" required value={people} onChange={setPeople} inputMode="numeric" maxLength={2} />
      <SelectField label="Occasion" allowClear value={occasion || undefined} options={TABLE_OCCASIONS.map((value) => ({ value, label: humanize(value) }))} onChange={setOccasion} />
      <TextAreaField label="Note" placeholder="Example: Asked for a room near the elevator." value={note} onChange={setNote} maxLength={NOTE_LENGTH} />
      <InfoNote>The request still needs to be confirmed in the list.</InfoNote>
    </FormDialog>
  );
}

function NewStay({ member, memberField, onClose, loadError, data }: NewProps) {
  const { send, error, setError, pending } = useSend(onClose);
  const card = useBookingMemberPlan(member?.membershipId);
  const venues = data?.setup.venues ?? [];
  const rooms = (data?.setup.rooms ?? []).filter((room) => room.units > 0 && venues.some((venue) => venue.key === room.venueKey && venue.open));
  const [roomKey, setRoomKey] = useState("");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [guests, setGuests] = useState("2");
  const [usePoints, setUsePoints] = useState(true);
  const [note, setNote] = useState("");
  const room = rooms.find((item) => item.key === roomKey);
  const venue = venues.find((item) => item.key === room?.venueKey);
  const today = manilaToday();

  // The same working the server does, so the person sees the points and price before saving.
  const facts = card.data;
  const ready = member && room && venue && checkIn && checkOut && facts;
  const problem = ready ? stayProblem({ checkIn, checkOut, guests: Number(guests), note }, venue, room, bookingWindow(today, facts.validityEndDate)) : null;
  const plan = ready && !problem ? planStay({
    checkIn, checkOut, usePoints, available: facts.points, prices: room.prices,
    holidays: new Set(data?.setup.holidays.map((item) => item.date)), discountPercent: facts.discountPercent,
  }) : null;

  const submit = () => {
    if (!member || !room || !checkIn || !checkOut) return setError("Choose the member, the room and both dates.");
    if (problem) return setError(STAY_PROBLEMS[problem]);
    if (!plan) return setError("The points are still loading. Try again in a moment.");
    const { weekdayPoints, weekendPoints, moneyNights, moneyCentavos } = plan;
    void send({ action: "stay-new", membershipId: member.membershipId, roomKey: room.key, checkIn, checkOut, guests: Number(guests), usePoints, ...(note.trim() ? { note: note.trim() } : {}), expected: { weekdayPoints, weekendPoints, moneyNights, moneyCentavos } }, "Stay request saved.");
  };
  return (
    <FormDialog open title="New Room Stay" submitText="Save Request" size="lg" scrollBody pending={pending} error={error ?? (loadError ?? card.error)?.message} onClose={onClose} onSubmit={submit}>
      {data && !rooms.length ? <InfoNote tone="warning">No hotel or resort room is open for booking yet.</InfoNote> : null}
      {memberField}
      <SelectField label="Room" required value={roomKey || undefined} options={rooms.map((item) => ({ value: item.key, label: `${item.name}, ${venues.find((place) => place.key === item.venueKey)?.name}` }))} onChange={setRoomKey} />
      <StandardDateField label="Arrival" required value={checkIn} onChange={setCheckIn} />
      <StandardDateField label="Departure" required value={checkOut} onChange={setCheckOut} />
      <TextField label="Guests" required value={guests} onChange={setGuests} inputMode="numeric" maxLength={2} />
      <CheckboxField label="Pay with points where possible" checked={usePoints} onChange={setUsePoints} />
      <TextAreaField label="Note" placeholder="Example: Asked for a room near the elevator." value={note} onChange={setNote} maxLength={NOTE_LENGTH} />
      {problem ? <InfoNote tone="warning">{STAY_PROBLEMS[problem]}</InfoNote> : null}
      {plan ? (
        <InfoNote title={`${plural(plan.nights.length, "night")}, ${formatDate(checkIn)} to ${formatDate(checkOut)}`}>
          {`Points: ${plan.weekdayPoints.toLocaleString("en-PH")} weekday, ${plan.weekendPoints.toLocaleString("en-PH")} weekend. `}
          {plan.moneyNights ? `Money on ${plural(plan.moneyNights, "night")}: ${plan.moneyCentavos === null ? "price is given when the stay is accepted" : formatPeso(plan.moneyCentavos)}.` : "Nothing to pay with money."}
          {facts?.points.firstStay && plan.weekdayPoints + plan.weekendPoints > 0 ? " First stay: the points are taken at check-in." : ""}
        </InfoNote>
      ) : null}
    </FormDialog>
  );
}
