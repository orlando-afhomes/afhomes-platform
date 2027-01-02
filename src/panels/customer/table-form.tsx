"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { MAX_PARTY, NOTE_LENGTH } from "@/modules/booking/rules";
import { TABLE_OCCASIONS, type MemberBookings, type TableOccasion } from "@/modules/booking/types";
import { fillText, portalDate, portalTime } from "@/modules/customer-portal/fill-text";
import type { PortalLanguage } from "@/modules/customer-portal/types";
import { weekdayOf } from "@/modules/redemption/rules";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { bookingFailure } from "./booking-failure";
import { BookingSent } from "./booking-sent";
import type { TableText } from "./booking-text";
import { Pill, useGlide } from "./glide";
import { portalCall } from "./portal-call";
import { Select } from "./stay-form";
import { Problem, TextField } from "./text-field";

const OCCASION = { birthday: "bookBirthday", anniversary: "bookAnniversary", family: "bookFamily", business: "bookBusiness" } as const;

export function TableForm({ bookings, language, text }: { bookings: MemberBookings; language: PortalLanguage; text: TableText }) {
  const router = useRouter();
  const window_ = bookings.window!;
  const places = bookings.venues.filter((venue) => venue.kind === "tables" && venue.open && venue.tableTimes.length);
  // The visit planner sends the day, which may have been typed by hand.
  const askedDate = useSearchParams().get("date") ?? "";
  const start = { place: places[0].key as string, date: askedDate >= window_.from && askedDate <= window_.lastDay ? askedDate : "", time: "", people: "2", occasion: "", note: "" };
  const [typed, setTyped] = useState(start);
  const times = useGlide<HTMLDivElement>(typed.time);
  const [errors, setErrors] = useState<{ date?: string; time?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  /** A second tap can come before the screen shows that the first one is running. */
  const running = useRef(false);

  // Next.js keeps a page it left in memory; the next visit starts with the form, not the thank-you.
  useEffect(() => () => setSent(null), []);

  const venue = places.find((item) => item.key === typed.place) ?? places[0];
  const closed = Boolean(typed.date) && (venue.closedDates.includes(typed.date) || venue.closedWeekdays.includes(weekdayOf(typed.date)));

  const change = (values: Partial<typeof typed>) => {
    setTyped((before) => ({ ...before, ...values }));
    setErrors({});
    setFailure(null);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (running.current) return;
    const next = {
      date: typed.date >= window_.from && typed.date <= window_.lastDay ? (closed ? text.bookClosedDay : undefined) : text.bookNeedDay,
      time: venue.tableTimes.includes(typed.time) ? undefined : text.bookNeedTime,
    };
    setErrors(next);
    setFailure(null);
    if (next.date) return document.getElementById("table-date")?.focus();
    if (next.time) return document.getElementById("table-time")?.focus();

    running.current = true;
    setBusy(true);
    const online = navigator.onLine;
    const reply = await portalCall<{ reference: string }>("bookings/tables", {
      json: { venueKey: venue.key, date: typed.date, time: typed.time, people: Number(typed.people), occasion: (typed.occasion || undefined) as TableOccasion | undefined, note: typed.note.trim() || undefined },
    });
    running.current = false;
    setBusy(false);
    if (!reply.ok) {
      setFailure(bookingFailure(reply, online, text));
      return router.refresh();
    }
    setSent(reply.data.reference);
    setTyped(start);
    router.refresh();
  }

  if (sent) return <BookingSent reference={sent} text={text} />;
  return (
    <form noValidate onSubmit={submit} className="member-form">
      {places.length > 1 ? (
        <Select id="table-place" label={text.bookPlace} value={venue.key} onChange={(place) => change({ place, time: "" })} options={places.map((item) => [item.key, item.name])} />
      ) : <p><strong translate="no">{venue.name}</strong></p>}
      <TextField id="table-date" label={text.bookDay} hint={fillText(text.bookDatesHint, [portalDate(language, window_.from), portalDate(language, window_.lastDay)])} error={errors.date ?? (closed ? text.bookClosedDay : undefined)}>
        {(described) => <Input {...described} type="date" min={window_.from} max={window_.lastDay} className="member-input" value={typed.date} onChange={(event) => change({ date: event.target.value })} />}
      </TextField>
      <div className="member-field">
        <p id="table-time-label" className="member-field__label">{text.bookTime}</p>
        <div ref={times} id="table-time" tabIndex={-1} role="group" aria-labelledby="table-time-label" className="member-choice">
          {venue.tableTimes.map((time) => (
            <Button key={time} type="button" variant="outline" aria-pressed={typed.time === time} className="member-choice__item" onClick={() => change({ time })}><Pill of={time} /><span>{portalTime(time)}</span></Button>
          ))}
        </div>
        {errors.time ? <Problem>{errors.time}</Problem> : null}
      </div>
      <Select id="table-people" label={text.bookPeople} value={typed.people} onChange={(people) => change({ people })} options={Array.from({ length: MAX_PARTY }, (_, index) => [String(index + 1), String(index + 1)])} />
      <p>{fillText(text.bookMorePeople, [MAX_PARTY])}</p>
      <Select id="table-occasion" label={text.bookOccasion} value={typed.occasion} onChange={(occasion) => change({ occasion })} options={[["", text.bookNotSpecial], ...TABLE_OCCASIONS.map((key) => [key, text[OCCASION[key]]])]} />
      <TextField id="table-note" label={text.bookNoteLabel}>
        {(described) => <textarea {...described} className="member-input member-textarea" maxLength={NOTE_LENGTH} value={typed.note} onChange={(event) => change({ note: event.target.value })} />}
      </TextField>
      <p>{text.bookRequestOnly}</p>
      {failure ? <Problem>{failure}</Problem> : null}
      <Button type="submit" loading={busy} data-needs-internet="" className="member-button"><span>{text.bookSend}</span></Button>
    </form>
  );
}
