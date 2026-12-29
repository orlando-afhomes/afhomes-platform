"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, Ban, CalendarX, Check, CirclePlus, ClipboardCheck, CreditCard, IdCard, Minus, Moon, PencilLine, Plus, Printer, TriangleAlert, Undo2, User, UserCheck, UserRound, Users, UserX, X, type LucideIcon } from "lucide-react";
import type { EntranceCard, EntranceDesk, VipActionResult } from "@/data/contracts/vip-work";
import { companionFee } from "@/modules/vip-work/rules";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { StandardDateField } from "@/shared/forms/modern/date-field";
import { formatDate } from "@/shared/lib/format-date";
import { formatPeso } from "@/shared/lib/money";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { EntranceSlip, printTicket } from "./entrance-slip";
import { CardFinder, Choice, EntranceDialog, Line, Step, Sum, useEntranceSend } from "./entrance-parts";

const REASONS: [string, LucideIcon][] = [["Card Expired", CalendarX], ["Card Stopped", Ban], ["Not The Cardholder", UserX], ["No Valid ID", IdCard], ["Bad Behavior", TriangleAlert], ["Other", PencilLine]];
const START = { hasCard: true, id: "", refusing: false, comingBack: false, holders: 1, companions: "0", overnight: false, until: "", who: "", reason: "", other: "" };

/** The reason a card's own problem already gives; anything unusual goes in as typed text. */
function reasonOf(problem: string): Pick<typeof START, "reason" | "other"> {
  if (/expired/i.test(problem)) return { reason: "Card Expired", other: "" };
  if (/stopped/i.test(problem)) return { reason: "Card Stopped", other: "" };
  return { reason: "Other", other: problem };
}
const people = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** The gate screen for every guest: find the card, check the ID, then count the people or save the refusal. The server checks every rule again. */
export function RecordVisitDialog({ desk, onClose, onSlip }: { desk: EntranceDesk; onClose: () => void; onSlip: (result: VipActionResult) => void }) {
  const { action, error, setError, send, scan } = useEntranceSend();
  const [cardId, setCardId] = useState<string>();
  const [form, setForm] = useState(START);
  const [done, setDone] = useState<Pick<VipActionResult, "message" | "ticket">>();

  const card = desk.cards.find((item) => item.membershipId === cardId);
  const set = (patch: Partial<typeof START>) => { setForm((current) => ({ ...current, ...patch })); setError(undefined); };

  const pick = (next: EntranceCard) => {
    setCardId(next.membershipId);
    setError(undefined);
    setForm({ ...START, comingBack: !!next.stay, companions: String(next.stay?.companions ?? 0), ...(next.problem ? reasonOf(next.problem) : {}) });
  };
  const reset = () => { setCardId(undefined); setForm(START); setError(undefined); setDone(undefined); };

  const scanned = async (code: string) => {
    const found = await scan(code, desk);
    if (found) pick(found);
  };

  // No card, a card that cannot be used, a face that does not match, or the guard's own call.
  const refusing = !form.hasCard || !!card?.problem || form.id === "no" || form.refusing;
  const who = form.hasCard ? card?.name ?? "" : form.who.trim();
  const reason = form.reason === "Other" ? form.other.trim() : form.reason;
  const back = form.comingBack && !!card?.stay;
  const most = back ? card!.stay!.companions : 100;
  const companions = Math.min(most, Number(form.companions));
  const holders = Math.min(card?.holders.length ?? 1, form.holders);
  const each = card && desk.feeCentavos !== null ? companionFee(desk.feeCentavos, card.discountPercent) : 0;
  const due = back ? 0 : companions * each;
  const ready = !!card && !refusing && form.id === "yes" && desk.feeCentavos !== null && (back || !form.overnight || !!form.until);

  const record = async () => {
    const result = await send("visit", {
      card: card!.membershipId, qr: "", idChecked: "true", holders: String(holders), companions: String(companions),
      departure: !back && form.overnight ? form.until : "", reEntry: back ? "true" : "",
    });
    if (!result) return;
    if (result.slip) onSlip(result);
    setDone(result);
  };
  const refuse = async () => {
    const result = await send("refuse", { card: form.hasCard ? card?.membershipId ?? "" : "", qr: "", who, reason });
    if (result) setDone({ message: "Refusal Saved" });
  };

  return (
    <EntranceDialog title="Record Visit" description="For VIP members arriving at the entrance." onClose={onClose}
      done={done ? (
          <div className="record-visit__done tw:flex tw:w-full tw:flex-wrap tw:items-center tw:justify-center tw:gap-10 tw:text-left">
            <div className="tw:flex tw:max-w-sm tw:flex-col tw:gap-3">
              {done.ticket ? <span aria-hidden="true" className="tw:grid tw:size-16 tw:place-items-center tw:rounded-full tw:bg-primary tw:text-primary-foreground"><Check className="tw:size-8" /></span> : null}
              <h3 role="status" className="tw:m-0 tw:text-3xl tw:font-bold">{done.ticket ? "Visit Recorded" : done.message}</h3>
              <p className="tw:m-0">{done.ticket ? (done.ticket.feeCentavos ? "Give this slip to the guest. They pay at the ticket window." : "Give this slip to the guest.") : `${who} was not let in. Reason: ${reason}.`}</p>
              {done.ticket && done.message.includes("already") ? <p className="tw:m-0 tw:font-semibold tw:text-destructive">{done.message}</p> : null}
              <div className="tw:flex tw:flex-wrap tw:gap-2">
                {done.ticket ? <Button type="button" size="lg" onClick={() => printTicket(done.ticket!)}><Printer aria-hidden="true" />Print Slip</Button> : null}
                <Button type="button" size="lg" variant="outline" onClick={reset}><ArrowRight aria-hidden="true" />Next Guest</Button>
              </div>
            </div>
            {done.ticket ? <EntranceSlip ticket={done.ticket} /> : null}
          </div>
      ) : undefined}
      summary={
        <>
              {refusing ? (
                <>
                  <h3 className="tw:m-0 tw:text-2xl tw:font-bold tw:text-destructive">Do Not Let In</h3>
                  <dl className="record-visit__refusal tw:m-0 tw:flex tw:flex-col tw:gap-2 tw:rounded-xl tw:border tw:border-border tw:bg-card tw:p-4">
                    <Sum label="Guest" value={who || "—"} />
                    <Sum label="VIP Card" value={form.hasCard ? card?.level ?? "—" : "None"} />
                    <Sum label="Reason" value={reason || "—"} />
                  </dl>
                  <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">They can buy a regular ticket instead.</p>
                </>
              ) : !card ? (
                <>
                  <h3 className="tw:m-0 tw:text-lg tw:font-semibold">What Happens Here</h3>
                  <p className="tw:m-0 tw:text-muted-foreground">Find a card to see the fee and tickets.</p>
                </>
              ) : (
                <>
                  <div>
                    <div className="tw:text-muted-foreground">Guest Pays</div>
                    <div aria-live="polite" className="tw:text-5xl tw:font-bold tw:tabular-nums">{desk.feeCentavos === null ? "—" : formatPeso(due)}</div>
                  </div>
                  <dl className="tw:m-0 tw:flex tw:flex-col tw:gap-2">
                    <Sum label={people(holders, "cardholder")} value="Free" />
                    {companions ? <Sum label={back ? people(companions, "companion") : `${people(companions, "companion")} × ${formatPeso(each)}`} value={back ? "Free" : formatPeso(due)} /> : null}
                    <div className="tw:border-t tw:border-border tw:pt-2 tw:font-semibold"><Sum label="Tickets To Give" value={String(holders + companions)} /></div>
                  </dl>
                  {desk.feeCentavos === null ? <InfoNote>Add the entrance fees in VIP Settings first.</InfoNote> : (
                    <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">{back ? "Free because they already paid on their first entry." : `Regular fee is ${formatPeso(desk.feeCentavos)}. The card gives companions ${card.discountPercent}% off.`}</p>
                  )}
                </>
              )}
              <div className="tw:mt-auto tw:flex tw:flex-col tw:gap-2">
                {error ? <p role="alert" className="tw:m-0 tw:text-destructive">{error}</p> : null}
                {refusing ? (
                  <>
                    <Button type="button" size="lg" variant="destructive" disabled={action.isPending || !who || !reason} onClick={() => void refuse()}><Ban aria-hidden="true" />Save Refusal</Button>
                    {form.refusing ? <Button type="button" size="lg" variant="outline" onClick={() => set({ refusing: false, reason: "", other: "" })}><ArrowLeft aria-hidden="true" />Go Back</Button> : null}
                  </>
                ) : card ? (
                  <>
                    <Button type="button" size="lg" disabled={!ready || action.isPending} onClick={() => void record()}><ClipboardCheck aria-hidden="true" />Record Visit</Button>
                    <Button type="button" size="lg" variant="outline" onClick={() => set({ refusing: true })}><Ban aria-hidden="true" />Refuse Entry</Button>
                  </>
                ) : null}
              </div>
        </>
      }>
              <Step number={1} title="Find The Card">
                <Choice label="Did They Show A VIP Card" value={form.hasCard ? "card" : "none"} options={[["card", "Has VIP Card", CreditCard], ["none", "No Card", UserRound]]}
                  onPick={(value) => { setCardId(undefined); set(value === "card" ? START : { ...START, hasCard: false, reason: "Other", other: "No VIP card" }); }} />
                {form.hasCard ? (
                  <CardFinder cards={desk.cards} card={card} busy={action.isPending} onPick={pick} onScan={(code) => void scanned(code)} onReset={reset} />
                ) : (
                  <label className="tw:flex tw:flex-col tw:gap-2 tw:font-medium">Name Of The Guest
                    <Input value={form.who} placeholder="Example: Pedro Garcia" onChange={(event) => set({ who: event.target.value })} />
                  </label>
                )}
              </Step>

              {form.hasCard && !card?.problem ? (
                <Step number={2} title="Check The ID">
                  {card ? (
                    <>
                      <div>
                        {card.holders.slice(0, holders).map((holder, index) => <div key={index} className="tw:text-muted-foreground">{holder.name}{holder.born ? `, born ${formatDate(holder.born)}` : ""}</div>)}
                      </div>
                      <Choice label="Check The ID" value={form.id} options={[["yes", "ID Matches", UserCheck], ["no", "No Match", UserX]]}
                        onPick={(value) => set({ id: value, refusing: false, reason: value === "no" ? "Not The Cardholder" : "", other: "" })} />
                    </>
                  ) : null}
                </Step>
              ) : null}

              {refusing ? (
                <Step number={form.hasCard && !card?.problem ? 3 : 2} title="Why Not Let In?">
                  <Choice label="Reason" value={form.reason} options={REASONS.map(([item, icon]) => [item, item, icon])} onPick={(value) => set({ reason: value, other: "" })} />
                  {form.reason === "Other" ? (
                    <label className="tw:flex tw:flex-col tw:gap-2 tw:font-medium">Write The Reason
                      <Input value={form.other} placeholder="Example: Guest was drunk and shouting" onChange={(event) => set({ other: event.target.value })} />
                    </label>
                  ) : null}
                </Step>
              ) : (
                  <Step number={3} title="Count The People">
                    {card ? (
                      <>
                        {card.stay ? (
                          <div className="record-visit__stay tw:flex tw:flex-col tw:gap-2 tw:rounded-xl tw:bg-muted tw:p-4">
                            <span>This member is staying overnight until <strong>{formatDate(card.stay.until)}</strong>.</span>
                            <Choice label="Type Of Visit" value={back ? "back" : "new"} options={[["back", "Coming Back", Undo2], ["new", "New Visit", CirclePlus]]}
                              onPick={(value) => set(value === "back" ? { comingBack: true, overnight: false, until: "", companions: String(card.stay!.companions) } : { comingBack: false, companions: "0" })} />
                          </div>
                        ) : null}
                        {card.holders.length > 1 ? (
                          <Line title="Cardholders Here" hint="People named on the card. They enter free.">
                            <Choice label="Cardholders Here" value={String(holders)} options={[["1", "1", User], ["2", "2", Users]]} onPick={(value) => set({ holders: Number(value), id: "" })} />
                          </Line>
                        ) : null}
                        <Line title="Companions" hint={back ? `Up to ${most}, same group as before.` : undefined}>
                          <div role="group" aria-label="Number of companions" className="tw:flex tw:items-center tw:gap-1">
                            <Button type="button" variant="outline" size="icon-lg" aria-label="One less companion" disabled={companions <= 0} onClick={() => set({ companions: String(companions - 1) })}><Minus aria-hidden="true" /></Button>
                            <Input inputMode="numeric" aria-label="Companions" className="tw:w-20 tw:text-center tw:text-lg tw:font-semibold" value={form.companions}
                              onFocus={(event) => event.target.select()} onBlur={() => set({ companions: String(companions) })}
                              onChange={(event) => { const digits = event.target.value.replace(/\D/g, "").slice(0, 3); set({ companions: digits && String(Math.min(most, Number(digits))) }); }} />
                            <Button type="button" variant="outline" size="icon-lg" aria-label="One more companion" disabled={companions >= most} onClick={() => set({ companions: String(companions + 1) })}><Plus aria-hidden="true" /></Button>
                          </div>
                        </Line>
                        {back ? null : (
                          <>
                            <Line title="Staying Overnight?">
                              <Choice label="Staying Overnight" value={form.overnight ? "yes" : "no"} options={[["no", "No", X], ["yes", "Yes", Moon]]} onPick={(value) => set({ overnight: value === "yes", until: "" })} />
                            </Line>
                            {form.overnight ? <StandardDateField label="Leaving On" required value={form.until} onChange={(until) => set({ until })} /> : null}
                          </>
                        )}
                      </>
                    ) : null}
                  </Step>
              )}
    </EntranceDialog>
  );
}
