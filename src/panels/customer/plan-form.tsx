"use client";

import { useEffect, useState } from "react";
import { MAX_OPEN_STAYS, MAX_PARTY } from "@/modules/booking/rules";
import type { MemberBookings, VenueKey } from "@/modules/booking/types";
import { fillText, portalDate, portalNumber } from "@/modules/customer-portal/fill-text";
import type { PortalLanguage } from "@/modules/customer-portal/types";
import { planVisit, PLAN_TICKS, readPlan, type PlaceState, type SavedPlan } from "@/modules/customer-portal/visit-plan";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Input } from "@/shared/ui/input";
import { PageLink } from "./page-link";
import { clearPlan, loadPlan, savePlan } from "./plan-store";
import type { PlanText } from "./plan-text";
import { TextField } from "./text-field";

/** `soon` is the word for a place that is not open yet. */
export type PlanPlace = { key: VenueKey; name: string; open: boolean; soon: string };
type Props = { bookings: MemberBookings; places: readonly PlanPlace[]; /** The card discount in words. */ discount: string; language: PortalLanguage; text: PlanText };

const EMPTY: SavedPlan = { day: "", people: 1, ticks: [] };

export function PlanForm({ bookings, places, discount, language, text }: Props) {
  const window_ = bookings.window!;
  const [plan, setPlan] = useState(EMPTY);
  /** As typed, so the field can be empty for a moment. */
  const [people, setPeople] = useState("1");

  useEffect(() => {
    const saved = readPlan(loadPlan(), window_);
    if (!saved) return;
    // The saved plan is only known in the browser, after the server's page is shown.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPlan(saved);
    setPeople(String(saved.people));
    // Only when the page opens: a later refresh must not undo what the member is choosing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const change = (values: Partial<SavedPlan>) => {
    const next = { ...plan, ...values };
    setPlan(next);
    savePlan(next);
  };
  const countOk = /^\d+$/.test(people) && Number(people) >= 1 && Number(people) <= MAX_PARTY;
  const dayOk = plan.day >= window_.from && plan.day <= window_.lastDay;
  const visit = dayOk && countOk ? planVisit(bookings, plan.day, plan.people, places) : null;
  const words: Record<Exclude<PlaceState, "soon">, string> = {
    call: text.planCall, closed: text.planClosed, many: fillText(text.planMany, [plan.people]), full: text.planFull, open: text.placeOpen,
  };
  const ticks = { card: text.planCard, id: text.planId, asked: text.planAsked };

  return (
    <div className="member-form">
      <TextField id="plan-day" label={text.bookDay} hint={fillText(text.bookDatesHint, [portalDate(language, window_.from), portalDate(language, window_.lastDay)])}>
        {(described) => <Input {...described} type="date" min={window_.from} max={window_.lastDay} className="member-input" value={plan.day} onChange={(event) => change({ day: event.target.value })} />}
      </TextField>
      <TextField id="plan-people" label={text.bookPeople} hint={fillText(text.bookMorePeople, [MAX_PARTY])} error={countOk ? undefined : fillText(text.planPeople, [MAX_PARTY])}>
        {(described) => (
          <Input
            {...described} type="number" inputMode="numeric" min={1} max={MAX_PARTY} className="member-input" value={people}
            onChange={(event) => {
              const { value } = event.target;
              setPeople(value);
              if (/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= MAX_PARTY) change({ people: Number(value) });
            }}
          />
        )}
      </TextField>

      <div role="status" className="member-column">
        {!visit ? (dayOk ? null : <p className="member-lead">{text.planPick}</p>) : (
          <>
            <h2>{portalDate(language, plan.day)}</h2>
            <p>{{ weekday: text.planWeekday, weekend: text.planWeekend, holiday: fillText(text.planHoliday, [visit.holiday ?? ""]) }[visit.dayKind]}</p>
            <p>{fillText(text.planPoints, [portalNumber(visit.points)])}</p>
            {bookings.points.firstStay ? <p>{text.bookFirst}</p> : null}
            {visit.places.map(({ key, state, ask }) => {
              const place = places.find((item) => item.key === key)!;
              return (
                <section key={key} aria-labelledby={`plan-${key}`} className="member-panel member-booking">
                  <h3 id={`plan-${key}`} translate="no">{place.name}</h3>
                  <p className="member-booking__status">{state === "soon" ? place.soon : words[state]}</p>
                  {ask === "table" ? <PageLink href={`/customer/bookings/table?date=${plan.day}`}>{text.bookTable}</PageLink> : null}
                  {ask === "room" ? (bookings.blocked === "limit_stays" ? <p>{fillText(text.bookLimit, [MAX_OPEN_STAYS])}</p> : <PageLink href={`/customer/bookings/room?date=${plan.day}`}>{text.bookRoom}</PageLink>) : null}
                  {/* The waiting list, or two rooms. */}
                  {state === "full" || state === "many" ? <PageLink href="/customer/bookings">{text.bookLink}</PageLink> : null}
                </section>
              );
            })}
            <h2>{text.placeCard}</h2>
            <ul className="member-list">
              <li>{discount}</li>
              <li>{text.placeCard2}</li>
              {plan.people > 1 ? <li>{text.planGuests}</li> : null}
            </ul>
          </>
        )}
      </div>

      <section aria-labelledby="plan-bring" className="member-column">
        <h2 id="plan-bring">{text.planBring}</h2>
        {PLAN_TICKS.map((tick) => (
          <label key={tick} className="member-tick">
            <Checkbox checked={plan.ticks.includes(tick)} onCheckedChange={(checked) => change({ ticks: PLAN_TICKS.filter((item) => (item === tick ? checked : plan.ticks.includes(item))) })} />
            <span>{ticks[tick]}</span>
          </label>
        ))}
      </section>
      <Button type="button" variant="outline" className="member-button member-button--quiet" onClick={() => { clearPlan(); setPlan(EMPTY); setPeople("1"); }}><span>{text.planClear}</span></Button>
    </div>
  );
}
