"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { usePaymentSchemes, useVipProducts } from "@/data/business-queries";
import { useMembers } from "@/data/queries";
import { buildSchedule } from "@/modules/contracts/rules";
import { PAYMENT_METHODS, PAYMENT_PURPOSES, type PaymentPurpose } from "@/modules/finance/types";
import { dueGifts, oldSchedule, paidOf, settledOn } from "@/modules/history/entry";
import { METHOD_UNKNOWN, type OldReceipt, type OldRowView, type OldSale } from "@/modules/history/types";
import { computeValidityEnd } from "@/modules/membership/rules";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { CheckboxField, MoneyField, PointsField, SelectField, StandardDateField, TextAreaField, TextField } from "@/shared/forms/modern";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import { manilaToday } from "@/modules/accreditation/dates";
import { centavosToInputText, formatPeso, parsePesoToCentavos } from "@/shared/lib/money";
import { Button } from "@/shared/ui/button";
import { CheckNotes, FormPart, toggled } from "./old-check";
import { EMPTY_PERSON, PersonFields } from "./old-person";

const EMPTY: OldSale = {
  different: [], confirmed: [], customerId: "", person: EMPTY_PERSON, customerNumber: "", vipNumber: "", contractDate: "", productCode: "", schemeId: "", classification: "S",
  priceCentavos: 0, reservationCentavos: 0, downCentavos: 0, months: 0, dueDates: {}, validityYears: 0, raNumber: "", sellerId: "", referrerId: "", receipts: [], receiptNote: "",
  card: "none", activationDate: "", claimDate: "", endDate: "", padDate: "", padStay: false, gifts: [],
};
const NEW_RECEIPT: OldReceipt = { number: "", noNumber: false, date: "", amountCentavos: 0, method: "", purpose: "installment" };
const METHODS = [...PAYMENT_METHODS, METHOD_UNKNOWN].map((value) => ({ value, label: value }));
const PURPOSES = PAYMENT_PURPOSES.map((value) => ({ value, label: humanize(value) }));
const CARDS = [{ value: "none", label: "No card yet" }, { value: "pending", label: "Fully paid, card not active" }, { value: "active", label: "Active card" }] as const;
const count = (text: string) => Number(text.replace(/\D/g, "")) || 0;

/** Keeps what is typed as text, and gives the amount in centavos. */
function Peso({ label, value, onChange }: { label: string; value: number; onChange: (centavos: number) => void }) {
  const [text, setText] = useState(value ? centavosToInputText(value) : "");
  return <MoneyField label={label} required value={text} onChange={(next) => { setText(next); onChange(parsePesoToCentavos(next) ?? 0); }} />;
}

/** One VIP sale from before this system, with every receipt and the facts of the card. */
export function SaleDialog({ row, pending, error, onSave, onClose }: { row: OldRowView | null; pending: boolean; error?: string; onSave: (input: OldSale) => void; onClose: () => void }) {
  const members = useMembers();
  const products = useVipProducts().data ?? [];
  const schemes = usePaymentSchemes().data ?? [];
  const [input, setInput] = useState<OldSale>((row?.input as OldSale | null) ?? EMPTY);
  // Receipts keep their own key, so removing one never mixes the typed amounts.
  const [keys, setKeys] = useState(() => input.receipts.map((_, index) => index));
  const [plan, setPlan] = useState(0);
  const change = (part: Partial<OldSale>) => setInput((current) => ({ ...current, ...part }));
  const changeReceipt = (index: number, part: Partial<OldReceipt>) => setInput((current) => ({ ...current, receipts: current.receipts.map((item, at) => (at === index ? { ...item, ...part } : item)) }));
  const product = products.find((item) => item.code === input.productCode);
  const today = manilaToday();
  const paid = paidOf(input);
  const settled = settledOn(input);
  const gifts = dueGifts(input, products, today);
  const lines = oldSchedule(input, { products, schemes }).schedule;
  const sellers = (members.data ?? []).map((member) => ({ value: member.id, label: `${member.displayName} (${member.aaNumber ?? member.designation})` }));

  /** Fills the amounts of today's plan as a start; the signed contract decides. */
  const choose = (productCode: string, schemeId: string) => {
    const level = products.find((item) => item.code === productCode);
    const scheme = schemes.find((item) => item.id === schemeId);
    const built = level && scheme ? buildSchedule(level, scheme) : null;
    const of = (purpose: PaymentPurpose) => (built?.schedule ?? []).filter((line) => line.purpose === purpose);
    change({
      productCode, schemeId, ...(level && !input.validityYears ? { validityYears: level.validityYears } : {}),
      ...(built && !built.errors.length ? { priceCentavos: built.priceCentavos, reservationCentavos: of("reservation")[0]?.amountCentavos ?? 0, downCentavos: of("down_payment")[0]?.amountCentavos ?? 0, months: of("installment").length, dueDates: {} } : {}),
    });
    setPlan((current) => current + 1);
  };
  const setClaim = (claimDate: string) => change({ claimDate, endDate: claimDate ? computeValidityEnd(claimDate, input.validityYears) ?? "" : "" });
  const giftAt = (index: number, gift: OldSale["gifts"][number]) => change({ gifts: gifts.map((_, at) => (at === index ? gift : input.gifts[at] ?? null)) });

  return (
    <FormDialog open size="lg" scrollBody title={row ? "Edit Old VIP Sale" : "Add Old VIP Sale"} description="Type what is on the signed contract and the receipts. You can save it now and finish it later."
      submitText="Save Record" pending={pending} error={error} onClose={onClose} onSubmit={() => onSave(input)}>
      {row?.check ? (
        <CheckNotes check={row.check} different={input.different} confirmed={input.confirmed} onAnswer={{
          same: (match) => change({ customerId: match.id }),
          different: (match, on) => change({ different: toggled(input.different, match.id, on) }),
          confirm: (ask, on) => change({ confirmed: toggled(input.confirmed, ask.key, on) }),
        }} />
      ) : null}
      <FormPart title="Customer">
        {input.customerId ? (
          <div className="tw:sm:col-span-2">
            <InfoNote title="Same Person">This sale is added to {row?.check?.matches.find((item) => item.id === input.customerId)?.name ?? row?.name ?? "the chosen customer"}.{" "}
              <Button type="button" variant="link" className="tw:h-auto tw:p-0" onClick={() => change({ customerId: "" })}>Type Another Person</Button></InfoNote>
          </div>
        ) : (
          <>
            <PersonFields value={input.person} onChange={(person) => change({ person })} />
            <TextField label="Old Customer ID" value={input.customerNumber} onChange={(customerNumber) => change({ customerNumber })} hint="Leave empty to get the next number." />
          </>
        )}
      </FormPart>
      <FormPart title="Sale">
        <TextField label="VIP Number" required value={input.vipNumber} onChange={(vipNumber) => change({ vipNumber: vipNumber.toUpperCase() })} hint="Exactly as on the card." />
        <StandardDateField label="Contract Date" required value={input.contractDate} onChange={(contractDate) => change({ contractDate })} />
        <SelectField label="Card Level" required value={input.productCode || undefined} options={products.map((item) => ({ value: item.code as string, label: item.name }))} onChange={(code) => choose(code, input.schemeId)} />
        <SelectField label="Payment Plan" required value={input.schemeId || undefined} options={schemes.map((item) => ({ value: item.id, label: item.label }))} onChange={(id) => choose(input.productCode, id)} />
        <SelectField label="Contract Type" required value={input.classification} options={[{ value: "S", label: "Standard" }, { value: "N", label: "Non-Standard" }]} onChange={(classification) => change({ classification })} />
        <TextField label="RA Number" value={input.raNumber} onChange={(raNumber) => change({ raNumber })} />
        <Peso key={`price-${plan}`} label="Price On The Contract" value={input.priceCentavos} onChange={(priceCentavos) => change({ priceCentavos })} />
        <Peso key={`fee-${plan}`} label="Reservation Fee" value={input.reservationCentavos} onChange={(reservationCentavos) => change({ reservationCentavos })} />
        <Peso key={`down-${plan}`} label="Down Payment" value={input.downCentavos} onChange={(downCentavos) => change({ downCentavos })} />
        <TextField label="Number Of Monthly Payments" required inputMode="numeric" value={String(input.months)} onChange={(text) => change({ months: count(text) })} hint="0 for a cash sale." />
        <TextField label="Years The Card Is Valid" required inputMode="numeric" value={input.validityYears ? String(input.validityYears) : ""} onChange={(text) => change({ validityYears: count(text) })} />
        <SelectField label="Seller" required loading={members.isLoading} value={input.sellerId || undefined} options={sellers} onChange={(sellerId) => change({ sellerId })} hint="Save old sellers first." />
        <SelectField label="Referrer" allowClear loading={members.isLoading} value={input.referrerId || undefined} options={sellers} onChange={(referrerId) => change({ referrerId })} />
      </FormPart>
      {lines.length ? (
        <details className="tw:rounded-lg tw:border tw:p-3">
          <summary className="tw:cursor-pointer tw:text-sm tw:font-semibold">Due Dates (Optional)</summary>
          <p className="tw:my-2 tw:text-sm tw:text-muted-foreground">Type only the dates on the signed contract. A wrong date shows a late payment.</p>
          <div className="tw:grid tw:gap-4 tw:sm:grid-cols-2">
            {lines.map((line) => <StandardDateField key={line.seq} label={`${line.label}, ${formatPeso(line.amountCentavos)}`} value={input.dueDates[String(line.seq)] ?? ""} onChange={(date) => change({ dueDates: { ...input.dueDates, [line.seq]: date } })} />)}
          </div>
        </details>
      ) : null}
      <section aria-label="Receipts" className="tw:flex tw:flex-col tw:gap-3 tw:border-b tw:pb-5">
        <h3 className="tw:m-0 tw:text-sm tw:font-semibold">Receipts</h3>
        {input.receipts.map((receipt, index) => (
          <div key={keys[index]} className="tw:grid tw:gap-3 tw:rounded-lg tw:border tw:p-3 tw:sm:grid-cols-3">
            <TextField label={`Receipt ${index + 1} Number`} required={!receipt.noNumber} disabled={receipt.noNumber} value={receipt.number} onChange={(number) => changeReceipt(index, { number })} />
            <StandardDateField label="Receipt Date" required value={receipt.date} onChange={(date) => changeReceipt(index, { date })} />
            <Peso label="Amount" value={receipt.amountCentavos} onChange={(amountCentavos) => changeReceipt(index, { amountCentavos })} />
            <SelectField label="Paid By" required value={receipt.method || undefined} options={METHODS} onChange={(method) => changeReceipt(index, { method })} />
            <SelectField label="Payment For" required value={receipt.purpose} options={PURPOSES} onChange={(purpose) => changeReceipt(index, { purpose })} />
            <div className="tw:flex tw:items-end tw:justify-between tw:gap-2">
              <CheckboxField label="No number on record" checked={receipt.noNumber} onChange={(noNumber) => changeReceipt(index, { noNumber, ...(noNumber ? { number: "" } : {}) })} />
              <Button type="button" variant="outline" aria-label={`Remove receipt ${index + 1}`} className="tw:min-h-11" onClick={() => { change({ receipts: input.receipts.filter((_, at) => at !== index) }); setKeys(keys.filter((_, at) => at !== index)); }}><Trash2 aria-hidden="true" /></Button>
            </div>
          </div>
        ))}
        <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3">
          <Button type="button" variant="outline" className="tw:min-h-11 tw:sm:min-h-8" onClick={() => { change({ receipts: [...input.receipts, NEW_RECEIPT] }); setKeys([...keys, Math.max(-1, ...keys) + 1]); }}><Plus aria-hidden="true" />Add Receipt</Button>
          <p aria-live="polite" className="tw:m-0 tw:text-sm">Paid {formatPeso(paid)}. Balance {formatPeso(Math.max(0, input.priceCentavos - paid))}.</p>
        </div>
        {input.receipts.some((item) => item.noNumber) ? <TextAreaField label="Why Some Receipts Have No Number" placeholder="Example: the old receipt book was lost" required value={input.receiptNote} onChange={(receiptNote) => change({ receiptNote })} /> : null}
      </section>
      <FormPart title="Card" note={settled ? `Fully paid on ${formatDate(settled)}.` : "A card needs full payment first."}>
        <SelectField label="Card" required value={input.card} options={CARDS} onChange={(card) => change({ card })} />
        {input.card === "active" ? (
          <>
            <StandardDateField label="Activation Date" required value={input.activationDate} onChange={(activationDate) => change({ activationDate })} />
            <StandardDateField label="Claim Date" value={input.claimDate} onChange={setClaim} hint="Leave empty if the card was not claimed yet." />
            {input.claimDate ? <StandardDateField label="Last Valid Day" required value={input.endDate} onChange={(endDate) => change({ endDate })} /> : null}
            <StandardDateField label="First Use" value={input.padDate} onChange={(padDate) => change({ padDate })} hint="The first gift year starts here. Leave empty if it is not known." />
            {input.padDate ? <CheckboxField label="The first use was a stay" checked={input.padStay} onChange={(padStay) => change({ padStay })} /> : null}
          </>
        ) : null}
      </FormPart>
      {input.card === "active" && gifts.length && product ? (
        <section aria-label="Gift Years" className="tw:flex tw:flex-col tw:gap-3">
          <h3 className="tw:m-0 tw:text-sm tw:font-semibold">Gift Years Already Given</h3>
          <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">Tick a year only when the paper shows it was given. The normal Stay Points rule applies to the others.</p>
          {gifts.map((date, index) => {
            const gift = input.gifts[index] ?? null;
            return (
              <div key={date} className="tw:grid tw:gap-3 tw:rounded-lg tw:border tw:p-3 tw:sm:grid-cols-3">
                <CheckboxField label={`Year ${index + 1}, ${formatDate(date)}`} checked={Boolean(gift)} onChange={(on) => giftAt(index, on ? { weekday: 0, weekend: 0 } : null)} />
                {gift ? <PointsField label="Weekday Points Left" required value={String(gift.weekday)} onChange={(text) => giftAt(index, { ...gift, weekday: count(text) })} hint={`Of ${product.weekdayPointsPerCycle.toLocaleString("en-US")}`} /> : null}
                {gift ? <PointsField label="Weekend Points Left" required value={String(gift.weekend)} onChange={(text) => giftAt(index, { ...gift, weekend: count(text) })} hint={`Of ${product.weekendPointsPerCycle.toLocaleString("en-US")}`} /> : null}
              </div>
            );
          })}
        </section>
      ) : null}
    </FormDialog>
  );
}
