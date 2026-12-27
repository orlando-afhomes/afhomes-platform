"use client";

import { useState } from "react";
import { CalendarDays, CalendarRange } from "lucide-react";
import { DateRangeFields } from "@/shared/components/modern/date-fields";
import { manilaToday } from "@/shared/lib/dates";
import { Button } from "@/shared/ui/button";

/** Months the graphs cover: January of this year to today (owner decision 2026-12-23). */
export function useGraphPeriod() {
  const [range, setRange] = useState(() => ({ from: `${manilaToday().slice(0, 4)}-01-01`, to: manilaToday() }));
  // The server answers at most five years.
  const valid = Boolean(range.from && range.to) && range.from <= range.to && Number(range.to.slice(0, 4)) - Number(range.from.slice(0, 4)) < 5;
  const since = (start: (today: string) => string) => setRange({ from: start(manilaToday()), to: manilaToday() });
  const fields = (
    <>
      <DateRangeFields from={range.from} to={range.to} onChange={setRange} />
      <div className="tw:flex tw:gap-2">
        <Button type="button" variant="info" className="tw:h-11" onClick={() => since((today) => `${today.slice(0, 7)}-01`)}><CalendarDays aria-hidden="true" data-icon="inline-start" />This month</Button>
        <Button type="button" variant="violet" className="tw:h-11" onClick={() => since((today) => `${today.slice(0, 4)}-01-01`)}><CalendarRange aria-hidden="true" data-icon="inline-start" />This year</Button>
      </div>
    </>
  );
  return { range, valid, fields };
}
