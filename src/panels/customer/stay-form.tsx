"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronDown } from "lucide-react";
import { MAX_NIGHTS, NOTE_LENGTH, planStay } from "@/modules/booking/rules";
import type { MemberBookings, MemberRoom, StayPlan } from "@/modules/booking/types";
import { fillText, portalDate, portalDateTime, portalNumber } from "@/modules/customer-portal/fill-text";
import type { PortalLanguage } from "@/modules/customer-portal/types";
import { cutoffDeadline, nightsOfStay } from "@/modules/redemption/rules";
import { addDaysToDate } from "@/shared/lib/dates";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { bookingFailure } from "./booking-failure";
import { BookingSent } from "./booking-sent";
import type { StayText } from "./booking-text";
import { shortPeso } from "./format";
import { Pill, useGlide } from "./glide";
import { portalCall } from "./portal-call";
import { Problem, TextField } from "./text-field";

type Props = { bookings: MemberBookings; language: PortalLanguage; text: StayText };
type Field = "room" | "arrive" | "leave";

/** The same pricing rule the server uses, fed with the card's own points, prices and discount. */
export function memberPlan(bookings: MemberBookings, room: MemberRoom, checkIn: string, checkOut: string, usePoints: boolean): StayPlan {
  return planStay({
    checkIn, checkOut, usePoints, available: bookings.points, prices: room.prices, discountPercent: bookings.discountPercent,
    holidays: new Set(bookings.holidays.map((item) => item.date)),
  });
}

export function StayForm({ bookings, language, text }: Props) {
  const router = useRouter();
  const search = useSearchParams();
  const window_ = bookings.window!;
  const places = bookings.venues.filter((venue) => venue.kind === "rooms" && bookings.rooms.some((room) => room.venueKey === venue.key));
  // "Ask for this room" on the waiting list arrives with the room and the night.
  const asked = bookings.rooms.find((room) => room.key === search.get("room"));
  const lastArrival = addDaysToDate(window_.to, -1)!;
  // The visit planner sends only the day, which may have been typed by hand.
  const typedDate = search.get("date") ?? "";
  const askedDate = asked || (typedDate >= window_.from && typedDate <= lastArrival) ? typedDate : "";
  const start = () => ({
    place: asked?.venueKey ?? (places.length === 1 ? places[0].key : ""), room: asked?.key ?? "",
    arrive: askedDate, leave: askedDate ? (addDaysToDate(askedDate, 1) ?? "") : "", guests: 1, note: "",
  });
  const [typed, setTyped] = useState(start);
  const [pay, setPay] = useState<boolean | null>(null);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [joined, setJoined] = useState<string[]>([]);
  const [now] = useState(() => Date.now());
  /** A second tap can come before the screen shows that the first one is running. */
  const running = useRef(false);

  // Next.js keeps a page it left in memory; the next visit starts with the form, not the thank-you.
  useEffect(() => () => setSent(null), []);

  const venue = places.find((item) => item.key === typed.place);
  const rooms = bookings.rooms.filter((item) => item.venueKey === venue?.key);
  const room = rooms.find((item) => item.key === typed.room);
  const earliestLeave = addDaysToDate(typed.arrive || window_.from, 1)!;
  const longest = addDaysToDate(typed.arrive || window_.from, MAX_NIGHTS)!;
  const latestLeave = typed.arrive && longest < window_.to ? longest : window_.to;

  const arriveOk = typed.arrive >= window_.from && typed.arrive <= lastArrival;
  const leaveOk = arriveOk && typed.leave >= earliestLeave && typed.leave <= latestLeave;
  const nights = leaveOk ? nightsOfStay(typed.arrive, typed.leave) : [];
  const closed = Boolean(venue) && nights.some((night) => venue!.closedDates.includes(night));
  const full = room ? nights.filter((night) => room.fullNights.includes(night)) : [];
  const hasPoints = Boolean(room?.prices.length);
  // Points first when the card has any for these nights, until the member chooses.
  const best = room && nights.length ? memberPlan(bookings, room, typed.arrive, typed.leave, true) : null;
  const pointsPay = Boolean(best && best.weekdayPoints + best.weekendPoints);
  const usePoints = hasPoints && (pay ?? pointsPay);
  const ways = useGlide<HTMLDivElement>(String(usePoints));
  const plan = room && nights.length && !closed && !full.length ? memberPlan(bookings, room, typed.arrive, typed.leave, usePoints) : null;
  const points = plan ? plan.weekdayPoints + plan.weekendPoints : 0;
  const cutoff = venue && plan ? cutoffDeadline(venue, typed.arrive) : 0;
  const holidayName = (date: string) => bookings.holidays.find((item) => item.date === date)?.name;

  const change = (values: Partial<typeof typed>) => {
    setTyped((before) => ({ ...before, ...values }));
    setErrors({});
    setFailure(null);
  };
  const arrive = (value: string) => {
    const next = value ? (addDaysToDate(value, 1) ?? "") : "";
    const keep = typed.leave > value && typed.leave <= (addDaysToDate(value || window_.from, MAX_NIGHTS) ?? "");
    change({ arrive: value, leave: keep ? typed.leave : next });
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (running.current) return;
    const next = {
      room: room ? undefined : text.bookNeedRoom,
      arrive: arriveOk ? (closed ? text.bookClosedDay : undefined) : text.bookNeedArrive,
      leave: leaveOk ? undefined : fillText(text.bookNeedLeave, [MAX_NIGHTS]),
    };
    setErrors(next);
    setFailure(null);
    const wrong = (["room", "arrive", "leave"] as const).find((field) => next[field]);
    if (wrong) return document.getElementById(`stay-${wrong}`)?.focus();
    if (!plan) return;

    running.current = true;
    setBusy(true);
    const online = navigator.onLine;
    const reply = await portalCall<{ reference: string }>("bookings/stays", {
      json: {
        roomKey: room!.key, checkIn: typed.arrive, checkOut: typed.leave, guests: Math.min(typed.guests, room!.maxGuests), usePoints,
        note: typed.note.trim() || undefined,
        expected: { weekdayPoints: plan.weekdayPoints, weekendPoints: plan.weekendPoints, moneyNights: plan.moneyNights, moneyCentavos: plan.moneyCentavos },
      },
    });
    running.current = false;
    setBusy(false);
    if (!reply.ok) {
      setFailure(bookingFailure(reply, online, text));
      // The plan on the screen is read again from the server.
      return router.refresh();
    }
    setSent(reply.data.reference);
    setTyped(start());
    router.refresh();
  }

  async function join(date: string) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFailure(null);
    const online = navigator.onLine;
    const reply = await portalCall("bookings/waits", { json: { roomKey: room!.key, date } });
    running.current = false;
    setBusy(false);
    if (reply.ok) setJoined((before) => [...before, `${room!.key}:${date}`]);
    else setFailure(bookingFailure(reply, online, text));
    router.refresh();
  }

  if (sent) return <BookingSent reference={sent} text={text} />;
  const onList = (date: string) => joined.includes(`${room!.key}:${date}`) || bookings.waits.some((wait) => wait.roomKey === room!.key && wait.date === date);
  return (
    <form noValidate onSubmit={submit} className="member-form">
      {places.length > 1 ? (
        <Select id="stay-place" label={text.bookPlace} choose={text.bookChoose} value={typed.place} onChange={(place) => { change({ place, room: "" }); setPay(null); }} options={places.map((item) => [item.key, item.name])} />
      ) : <p><strong translate="no">{places[0].name}</strong></p>}
      <Select id="stay-room" label={text.bookRoomType} choose={text.bookChoose} error={errors.room} value={room?.key ?? ""} onChange={(key) => { change({ room: key, guests: 1 }); setPay(null); }} options={rooms.map((item) => [item.key, item.name])} />
      <TextField id="stay-arrive" label={text.bookArriveDay} hint={fillText(text.bookDatesHint, [portalDate(language, window_.from), portalDate(language, lastArrival)])} error={errors.arrive ?? (closed ? text.bookClosedDay : undefined)}>
        {(described) => <Input {...described} type="date" min={window_.from} max={lastArrival} className="member-input" value={typed.arrive} onChange={(event) => arrive(event.target.value)} />}
      </TextField>
      <TextField id="stay-leave" label={text.bookLeaveDay} error={errors.leave}>
        {(described) => <Input {...described} type="date" min={earliestLeave} max={latestLeave} className="member-input" value={typed.leave} onChange={(event) => change({ leave: event.target.value })} />}
      </TextField>
      <Select id="stay-guests" label={text.bookGuests} value={String(Math.min(typed.guests, room?.maxGuests ?? 1))} onChange={(value) => change({ guests: Number(value) })} options={Array.from({ length: room?.maxGuests ?? 1 }, (_, index) => [String(index + 1), String(index + 1)])} />

      {full.map((date) => (
        <div key={date} className="member-booking__confirm">
          <Problem>{fillText(text.bookFull, [portalDate(language, date)])}</Problem>
          {onList(date) ? <p role="status">{fillText(text.bookJoined, [portalDate(language, date)])}</p> : (
            <Button type="button" loading={busy} data-needs-internet="" className="member-button member-button--quiet" onClick={() => join(date)}><span>{fillText(text.bookJoin, [portalDate(language, date)])}</span></Button>
          )}
        </div>
      ))}

      {hasPoints ? (
        <div className="member-field">
          <p id="stay-pay" className="member-field__label">{text.bookHowPay}</p>
          <div ref={ways} role="group" aria-labelledby="stay-pay" className="member-choice">
            {([[true, text.bookUsePoints], [false, text.bookUseMoney]] as const).map(([value, words]) => (
              <Button key={words} type="button" variant="outline" aria-pressed={usePoints === value} className="member-choice__item" onClick={() => { setPay(value); setFailure(null); }}><Pill of={String(value)} /><span>{words}</span></Button>
            ))}
          </div>
          <p>{fillText(text.bookHave, [portalNumber(bookings.points.weekday), portalNumber(bookings.points.weekend)])}</p>
        </div>
      ) : null}
      {usePoints && bookings.points.firstStay ? <p>{text.bookFirst}</p> : null}
      {usePoints && bookings.firstStayNeedsCentavos ? <p>{fillText(text.bookFirstNeeds, [shortPeso(bookings.firstStayNeedsCentavos)])}</p> : null}

      {plan ? (
        <section aria-labelledby="stay-plan" aria-live="polite" className="member-panel member-booking">
          <h2 id="stay-plan">{text.bookPlan}</h2>
          <ul>
            {plan.nights.map((night) => (
              <li key={night.date} className="member-rows__item">
                <div>
                  <p className="member-rows__title">{portalDate(language, night.date)}</p>
                  <p className="member-rows__small">
                    {{ weekday: text.bookNightWeekday, weekend: text.bookNightWeekend, holiday: text.bookNightHoliday }[night.reason]}
                    {night.reason === "holiday" && holidayName(night.date) ? <span translate="no">: {holidayName(night.date)}</span> : null}
                  </p>
                </div>
                <p className="member-rows__amount">
                  {night.cashCentavos === null ? text.bookPriceLater : [
                    ...(night.points ? [`${portalNumber(night.points)} ${text.pointsWord}`] : []), ...(night.cashCentavos ? [shortPeso(night.cashCentavos)] : []),
                  ].join(" + ")}
                </p>
              </li>
            ))}
          </ul>
          <dl className="member-facts">
            {points ? <div><dt>{text.bookTotalPoints}</dt><dd>{portalNumber(points)}</dd></div> : null}
            {plan.moneyNights ? <div><dt>{text.youPay}</dt><dd>{plan.moneyCentavos === null ? text.bookPriceLater : shortPeso(plan.moneyCentavos)}</dd></div> : null}
          </dl>
          {usePoints && points && plan.moneyNights ? <p>{text.bookMixed}</p> : null}
          {points && plan.moneyNights && bookings.discountPercent ? <p>{text.bookNoDiscount}</p> : null}
          {plan.nights.length > 1 ? <p>{text.bookLateArrive}</p> : null}
          {points && !(bookings.points.firstStay) ? <p>{cutoff > now ? fillText(text.bookFreeUntil, [portalDateTime(language, cutoff), portalNumber(points)]) : text.bookSoon}</p> : null}
        </section>
      ) : null}

      <TextField id="stay-note" label={text.bookNoteLabel}>
        {(described) => <textarea {...described} className="member-input member-textarea" maxLength={NOTE_LENGTH} value={typed.note} onChange={(event) => change({ note: event.target.value })} />}
      </TextField>
      <p>{text.bookRequestOnly}</p>
      {failure ? <Problem>{failure}</Problem> : null}
      <Button type="submit" loading={busy} data-needs-internet="" className="member-button"><span>{text.bookSend}</span></Button>
    </form>
  );
}


export function Select({ id, label, choose, error, value, onChange, options }: { id: string; label: string; choose?: string; error?: string; value: string; onChange: (value: string) => void; options: (readonly string[])[] }) {
  return (
    <TextField id={id} label={label} error={error}>
      {(described) => (
        <div className="member-select">
          <select {...described} className="member-input" value={value} onChange={(event) => onChange(event.target.value)}>
            {choose ? <option value="" disabled>{choose}</option> : null}
            {options.map(([key, words]) => <option key={key} value={key}>{words}</option>)}
          </select>
          <ChevronDown aria-hidden="true" />
        </div>
      )}
    </TextField>
  );
}
