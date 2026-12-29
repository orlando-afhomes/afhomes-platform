"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronDown, CircleCheck } from "lucide-react";
import { cleanReceiptNumber, RECEIPT_MAX_CENTAVOS } from "@/modules/customer-portal/receipts";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { MoneyField, readPeso } from "./money-field";
import { portalCall, type PortalReply } from "./portal-call";
import type { ReceiptText } from "./receipt-text";
import { Problem, TextField } from "./text-field";

export type ReceiptDates = { from: string | null; to: string };
type Props = { places: { id: string; name: string }[]; dates: ReceiptDates; text: ReceiptText };

const EMPTY = { place: "", date: "", amount: "", number: "" };
type Field = keyof typeof EMPTY;
const FIELDS: readonly Field[] = ["place", "date", "amount", "number"];

/** The member copies four things from a paper receipt. It is only a message to staff: it counts after they check it. */
export function ReceiptForm({ places, dates, text }: Props) {
  const router = useRouter();
  const [typed, setTyped] = useState(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  /** A second tap can come before the screen shows that the first one is running. */
  const running = useRef(false);

  /** "Send another receipt" was tapped: the button is gone, so the first field takes the focus. */
  const again = useRef(false);
  useEffect(() => {
    if (done || !again.current) return;
    again.current = false;
    document.getElementById("receipt-place")?.focus();
  }, [done]);

  // Next.js keeps a page it left in memory; the next visit starts with the form, not the thank-you.
  useEffect(() => () => setDone(false), []);

  const change = (field: Field) => (value: string) => {
    setTyped((now) => ({ ...now, [field]: value }));
    setErrors((now) => ({ ...now, [field]: undefined }));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (running.current) return;
    const grossCentavos = readPeso(typed.amount) ?? 0;
    const receiptNumber = cleanReceiptNumber(typed.number);
    const next = {
      place: typed.place ? undefined : text.needPlace,
      date: typed.date && typed.date <= dates.to && (!dates.from || typed.date >= dates.from) ? undefined : text.needDate,
      amount: grossCentavos > 0 && grossCentavos <= RECEIPT_MAX_CENTAVOS ? undefined : text.amountWrong,
      number: receiptNumber ? undefined : text.needNumber,
    };
    setErrors(next);
    setFailure(null);
    const wrong = FIELDS.find((field) => next[field]);
    if (wrong) return document.getElementById(`receipt-${wrong}`)?.focus();

    running.current = true;
    setBusy(true);
    const online = navigator.onLine;
    const reply = await portalCall<{ id: string }>("receipts", { json: { venueId: typed.place, date: typed.date, grossCentavos, receiptNumber } });
    running.current = false;
    setBusy(false);
    if (!reply.ok) return setFailure(failureWords(reply, online, text));
    setTyped(EMPTY);
    setDone(true);
    // My purchases lists it now.
    router.refresh();
  }

  if (done) return <Thanks text={text} onAnother={() => { again.current = true; setDone(false); }} />;
  return (
    <form noValidate onSubmit={submit} className="member-form">
      <TextField id="receipt-place" label={text.receiptPlace} error={errors.place}>
        {(described) => (
          <div className="member-select">
            <select {...described} className="member-input" value={typed.place} onChange={(event) => change("place")(event.target.value)}>
              <option value="" disabled>{text.choosePlace}</option>
              {places.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
            <ChevronDown aria-hidden="true" />
          </div>
        )}
      </TextField>
      <TextField id="receipt-date" label={text.receiptDate} error={errors.date}>
        {(described) => <Input {...described} type="date" min={dates.from ?? undefined} max={dates.to} className="member-input" value={typed.date} onChange={(event) => change("date")(event.target.value)} />}
      </TextField>
      <MoneyField id="receipt-amount" label={text.receiptAmount} error={errors.amount} wrong={text.amountWrong} value={typed.amount} onChange={change("amount")} />
      <TextField id="receipt-number" label={text.receiptNumber} hint={text.receiptNumberHint} error={errors.number}>
        {(described) => <Input {...described} placeholder={text.receiptNumberExample} className="member-input member-input--number" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} value={typed.number} onChange={(event) => change("number")(event.target.value)} />}
      </TextField>
      <p>{text.keepPaper}</p>
      {failure ? <Problem>{failure}</Problem> : null}
      <Button type="submit" loading={busy} data-needs-internet="" className="member-button"><span>{text.sendReceipt}</span></Button>
    </form>
  );
}

function failureWords(reply: Extract<PortalReply<unknown>, { ok: false }>, online: boolean, text: ReceiptText): string {
  if (reply.code === "receipt_exists") return text.receiptExists;
  if (reply.code === "too_many_receipts") return text.receiptsWaiting;
  if (reply.code === "card_stopped") return text.counterStopped;
  // The answer was lost on the way, so the receipt may have arrived.
  const unsure = reply.reason === "offline" && !online ? text.noInternet : text.receiptUnsure;
  return { offline: unsure, failed: unsure, robot: unsure, refused: text.signedOut, busy: text.tooMany, weak: text.receiptCheck }[reply.reason];
}

function Thanks({ text, onAnother }: { text: ReceiptText; onAnother: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
  }, []);
  return (
    <div className="member-form member-thanks">
      <CircleCheck aria-hidden="true" />
      <h2 ref={title} tabIndex={-1}>{text.receiptThanks}</h2>
      <p>{text.receiptThanksText}</p>
      <Link href="/customer/purchases" className="member-button">{text.seePurchases}</Link>
      <Button type="button" variant="outline" className="member-button member-button--quiet" onClick={onAnother}><span>{text.anotherReceipt}</span></Button>
      <Link href="/customer" className="member-button member-button--plain">{text.goHome}</Link>
    </div>
  );
}
