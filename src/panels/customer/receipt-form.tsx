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
import { ReceiptPhoto, type Shot } from "./receipt-photo";
import type { ReceiptText } from "./receipt-text";
import { SendButton, showCheck } from "./send-button";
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
  /** The part that arrived, from 0 to 1: the receipt, then its photo. */
  const [sent, setSent] = useState(0);
  const [done, setDone] = useState(false);
  const [shot, setShot] = useState<Shot | null>(null);
  const [opening, setOpening] = useState(false);
  /** The receipt arrived without its photo: what is needed to send the photo again. */
  const [unsent, setUnsent] = useState<{ id: string; file: Blob } | null>(null);
  /** The same for the cleanup below, which must not run each time it changes. */
  const photoWaits = useRef(false);
  /** A second tap can come before the screen shows that the first one is running. */
  const running = useRef(false);

  /** "Send another receipt" was tapped: the button is gone, so the first field takes the focus. */
  const again = useRef(false);
  useEffect(() => {
    if (done || !again.current) return;
    again.current = false;
    document.getElementById("receipt-place")?.focus();
  }, [done]);

  // Next.js keeps a page it left in memory; the next visit starts with the form, not the thank-you. A photo that still has to be
  // sent keeps the thank-you, because only that screen can send it.
  useEffect(() => () => {
    if (photoWaits.current) return;
    setDone(false);
    setUnsent(null);
  }, []);

  const change = (field: Field) => (value: string) => {
    setTyped((now) => ({ ...now, [field]: value }));
    setErrors((now) => ({ ...now, [field]: undefined }));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (running.current || opening) return;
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
    // The answer to an earlier try was lost, so the receipt is there but its photo is not: only the photo still has to go.
    const id = reply.ok ? reply.data.id : reply.code === "receipt_exists" && shot ? reply.fields?.receiptId : undefined;
    if (id) setSent(shot ? 0.5 : 1);
    // The receipt counts without its photo, so a photo that fails is never shown as a receipt that failed.
    const photoFailed = id && shot ? !(await sendPhoto(id, shot.file)) : false;
    if (id && !photoFailed) {
      setSent(1);
      await showCheck();
    }
    running.current = false;
    setBusy(false);
    setSent(0);
    if (!id) return setFailure(reply.ok ? text.receiptUnsure : failureWords(reply, online, text));
    photoWaits.current = photoFailed;
    setUnsent(photoFailed && shot ? { id, file: shot.file } : null);
    setTyped(EMPTY);
    setShot(null);
    setDone(true);
    // My purchases lists it now.
    router.refresh();
  }

  if (done) return <Thanks text={text} unsent={unsent} onPhotoSent={() => { photoWaits.current = false; }} onAnother={() => { photoWaits.current = false; again.current = true; setUnsent(null); setDone(false); }} />;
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
      <ReceiptPhoto shot={shot} text={text} disabled={busy} opening={opening} onOpening={setOpening} onChange={setShot} />
      <p>{text.keepPaper}</p>
      {failure ? <Problem>{failure}</Problem> : null}
      <SendButton type="submit" sent={sent} loading={busy || opening} data-needs-internet=""><span>{text.sendReceipt}</span></SendButton>
    </form>
  );
}

const sendPhoto = async (id: string, file: Blob): Promise<boolean> => (await portalCall(`receipts/${id}/photo`, { file })).ok;

function failureWords(reply: Extract<PortalReply<unknown>, { ok: false }>, online: boolean, text: ReceiptText): string {
  if (reply.code === "receipt_exists") return text.receiptExists;
  if (reply.code === "too_many_receipts") return text.receiptsWaiting;
  if (reply.code === "card_stopped") return text.counterStopped;
  // The answer was lost on the way, so the receipt may have arrived.
  const unsure = reply.reason === "offline" && !online ? text.noInternet : text.receiptUnsure;
  return { offline: unsure, failed: unsure, robot: unsure, refused: text.signedOut, busy: text.tooMany, weak: text.receiptCheck }[reply.reason];
}

function Thanks({ text, unsent, onPhotoSent, onAnother }: { text: ReceiptText; unsent: { id: string; file: Blob } | null; onPhotoSent: () => void; onAnother: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  const [photo, setPhoto] = useState<"failed" | "busy" | "sent" | null>(unsent ? "failed" : null);
  const resend = async () => {
    if (!unsent) return;
    setPhoto("busy");
    const sent = await sendPhoto(unsent.id, unsent.file);
    if (sent) onPhotoSent();
    setPhoto(sent ? "sent" : "failed");
  };
  useEffect(() => {
    title.current?.focus();
  }, []);
  return (
    <div className="member-form member-thanks">
      <CircleCheck aria-hidden="true" />
      <h2 ref={title} tabIndex={-1}>{text.receiptThanks}</h2>
      <p>{text.receiptThanksText}</p>
      {photo === "failed" ? <Problem>{text.receiptPhotoFailed}</Problem> : null}
      {photo === "failed" || photo === "busy" ? <Button type="button" loading={photo === "busy"} data-needs-internet="" className="member-button" onClick={resend}><span>{text.receiptPhotoAgain}</span></Button> : null}
      <p role="status">{photo === "sent" ? text.receiptPhotoSent : null}</p>
      <Link href="/customer/purchases" className="member-button">{text.seePurchases}</Link>
      <Button type="button" variant="outline" className="member-button member-button--quiet" onClick={onAnother}><span>{text.anotherReceipt}</span></Button>
      <Link href="/customer" className="member-button member-button--plain">{text.goHome}</Link>
    </div>
  );
}
