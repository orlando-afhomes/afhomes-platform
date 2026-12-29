"use client";

import { useState } from "react";
import { CalendarCheck, CalendarMinus, Check, Lock } from "lucide-react";
import type { EntranceDesk } from "@/data/contracts/vip-work";
import { addDaysToDate } from "@/shared/lib/dates";
import { formatDate } from "@/shared/lib/format-date";
import { formatPeso, parsePesoToCentavos } from "@/shared/lib/money";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { Choice, EntranceDialog, Step, Sum, useEntranceSend } from "./entrance-parts";

/** The app totals the tickets and card payments; the supervisor counts only the cash. Its expected cash stays hidden until then. */
export function CloseDayDialog({ desk, onClose }: { desk: EntranceDesk; onClose: () => void }) {
  const { action, error, setError, send } = useEntranceSend();
  const [picked, setPicked] = useState("");
  const [cash, setCash] = useState("");
  const [note, setNote] = useState("");
  const [expected, setExpected] = useState<number>();
  const [done, setDone] = useState<{ date: string; tickets: number; money: number }>();

  // The oldest open day first, so none is left behind.
  const day = desk.days.find((item) => item.date === picked) ?? desk.days[0];
  const yesterday = addDaysToDate(desk.today, -1)!;
  const nameOf = (date: string) => (date === desk.today ? `Today, ${formatDate(date)}` : date === yesterday ? `Yesterday, ${formatDate(date)}` : formatDate(date));
  const counted = cash.trim() ? parsePesoToCentavos(cash) : null;
  const gap = expected !== undefined && counted !== null ? counted - expected : 0;
  const unpaid = day?.unpaid.length ?? 0;
  const same = gap === 0 && unpaid === 0;

  const pick = (date: string) => { setPicked(date); setCash(""); setNote(""); setExpected(undefined); setError(undefined); };
  const check = async () => {
    const result = await send("count", { date: day!.date });
    if (result?.expected) setExpected(result.expected.cashCentavos);
  };
  const close = async () => {
    const closing = { date: day!.date, tickets: day!.tickets, money: counted! + day!.cardCentavos + day!.ewalletCentavos };
    if (await send("close", { date: closing.date, cash: cash.trim(), note: same ? "" : note.trim() })) setDone(closing);
  };

  return (
    <EntranceDialog title="Close Day" description="Count the cash at the end of the day." onClose={onClose}
      done={done ? (
        <>
          <h3 role="status" className="tw:m-0 tw:text-2xl tw:font-bold tw:text-primary">Day Closed</h3>
          <p className="tw:m-0">{formatDate(done.date)} is closed with {done.tickets} ticket{done.tickets === 1 ? "" : "s"} and {formatPeso(done.money)}.</p>
          <Button type="button" size="lg" variant="outline" onClick={onClose}><Check aria-hidden="true" />Done</Button>
        </>
      ) : undefined}
      summary={
        <>
          {expected === undefined ? (
            <>
              <h3 className="tw:m-0 tw:text-lg tw:font-semibold">Count First</h3>
              <p className="tw:m-0 tw:text-muted-foreground">Enter the cash, then press Check Count.</p>
            </>
          ) : (
            <>
              <h3 role="status" className={cn("tw:m-0 tw:text-2xl tw:font-bold", same ? "tw:text-primary" : "tw:text-destructive")}>{same ? "Everything Matches" : "Please Check"}</h3>
              <dl className="close-day__compare tw:m-0 tw:flex tw:flex-col tw:gap-2">
                <Sum label="Cash You Counted" value={formatPeso(counted ?? 0)} />
                <Sum label="Cash Marked Paid" value={formatPeso(expected)} />
              </dl>
              {gap ? <p className="tw:m-0 tw:font-semibold tw:text-destructive">{formatPeso(Math.abs(gap))} {gap < 0 ? "missing" : "extra"}</p> : null}
              {unpaid ? <p className="tw:m-0 tw:font-semibold tw:text-destructive">{unpaid} guest{unpaid === 1 ? "" : "s"} not marked paid</p> : null}
            </>
          )}
          <div className="tw:mt-auto tw:flex tw:flex-col tw:gap-2">
            {error ? <p role="alert" className="tw:m-0 tw:text-destructive">{error}</p> : null}
            {expected === undefined ? (
              <Button type="button" size="lg" disabled={!day || counted === null || action.isPending} onClick={() => void check()}><Check aria-hidden="true" />Check Count</Button>
            ) : (
              <>
                <p className="tw:m-0 tw:font-semibold">After closing, this day can&apos;t be changed.</p>
                <Button type="button" size="lg" disabled={counted === null || (!same && !note.trim()) || action.isPending} onClick={() => void close()}><Lock aria-hidden="true" />Close Day</Button>
              </>
            )}
          </div>
        </>
      }>
      {day ? (
        <>
          <Step number={1} title="Which Day?">
            <Choice label="Which Day" value={day.date} options={desk.days.map((item) => [item.date, nameOf(item.date), item.date === desk.today ? CalendarCheck : CalendarMinus])} onPick={pick} />
          </Step>
          <Step number={2} title="From The App">
            <dl className="close-day__totals tw:m-0 tw:flex tw:flex-col tw:gap-2">
              <Sum label="Tickets" value={String(day.tickets)} />
              <Sum label="Card" value={formatPeso(day.cardCentavos)} />
              <Sum label="E-wallet" value={formatPeso(day.ewalletCentavos)} />
            </dl>
            {unpaid ? (
              <div className="close-day__unpaid tw:rounded-xl tw:border tw:border-destructive/40 tw:bg-destructive/5 tw:p-3">
                <div className="tw:font-semibold tw:text-destructive">Not Marked Paid</div>
                {day.unpaid.map((item) => <div key={item.slip}>{item.name} · {formatPeso(item.feeCentavos)}</div>)}
              </div>
            ) : null}
          </Step>
          <Step number={3} title="Count The Cash">
            <label className="tw:flex tw:flex-col tw:gap-2 tw:font-medium">Cash In The Drawer
              <Input inputMode="decimal" placeholder="0" className="tw:text-lg tw:font-semibold" value={cash} aria-invalid={(!!cash.trim() && counted === null) || undefined}
                onChange={(event) => { setCash(event.target.value.replace(/[^\d.]/g, "")); setError(undefined); }} />
            </label>
          </Step>
          {expected !== undefined && !same ? (
            <Step number={4} title="Explain The Difference">
              <label className="tw:flex tw:flex-col tw:gap-2 tw:font-medium">What Happened?
                <Textarea rows={2} value={note} placeholder="Example: One guest left without paying." onChange={(event) => setNote(event.target.value)} />
              </label>
            </Step>
          ) : null}
        </>
      ) : <p className="tw:m-0 tw:py-8 tw:text-muted-foreground">All days are closed.</p>}
    </EntranceDialog>
  );
}
