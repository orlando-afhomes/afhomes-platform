"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useStayPointsAction, useStayPointsVenues } from "@/data/business-queries";
import type { CardHolder } from "@/data/contracts/member-qr";
import type { StayPointsAction } from "@/data/contracts/stay-points";
import { manilaToday } from "@/modules/accreditation/dates";
import { priceBill } from "@/modules/customer-portal/price";
import type { MemberReceipt } from "@/modules/customer-portal/types";
import type { OutletType } from "@/modules/settings/lists";
import { WAIVER_GROUNDS } from "@/modules/stay-points/types";
import type { PointsTranche, WaiverRequest } from "@/modules/stay-points/types";
import { DetailList, DetailRow } from "@/shared/components/modern/detail-list";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { ImagePreview } from "@/shared/components/modern/image-preview";
import { Money } from "@/shared/components/modern/money";
import { MoneyField, SelectField, StandardDateField, TextAreaField, TextField } from "@/shared/forms/modern";
import { parsePesoToCentavos } from "@/shared/lib/money";
import { outletItems } from "./outlet-options";

/** Cardholder fields shared by the loyalty actions and the resort-bill dialog. A scanned code opens only that card for the bill. */
export type LoyaltyHolder = { membershipId: string; holderName: string; vipNumber: string; holder?: CardHolder; scannedCode?: string };

export type StayPointsDialogKind = { kind: "bill" } | { kind: "refund"; id: string } | { kind: "request" }
  | { kind: "grant" | "refuse"; id: string };

/** What the member should pay, to help the cashier. It is only a guide and nothing of it is saved. */
function PriceGuide({ amount, excluded, percent }: { amount: string; excluded: string; percent: number | null }) {
  const totalCentavos = parsePesoToCentavos(amount);
  const excludedCentavos = excluded ? parsePesoToCentavos(excluded) : 0;
  if (percent === null || !totalCentavos || excludedCentavos === null) return null;
  const price = priceBill({ totalCentavos, excludedCentavos, saleCentavos: 0 }, percent);
  return (
    <section aria-label="Price guide" className="tw:rounded-xl tw:border tw:border-border tw:bg-muted/40 tw:px-4 tw:py-2">
      <DetailList>
        <DetailRow term={`VIP discount (${percent}%)`}><Money value={price.discountCentavos} /></DetailRow>
        <DetailRow term="Member pays"><strong><Money value={price.payCentavos} /></strong></DetailRow>
        <DetailRow term="Counts toward points"><Money value={price.countsCentavos} /></DetailRow>
      </DetailList>
      <p className="tw:m-0 tw:py-2 tw:text-sm tw:text-muted-foreground">This is only a guide. Items already on sale get no VIP discount. The cashier&apos;s bill is final.</p>
    </section>
  );
}

type DialogProps = Parameters<typeof StayPointsDialog>[0];

/**
 * The bill form with its places and its save. Mount it only for people who enter bills: the places are asked for on mount, and an
 * answer given before the permission is known would leave the list empty.
 */
export function BillDialog(props: Pick<DialogProps, "membershipId" | "selectedHolder" | "earnPoints" | "discountPercent" | "receipt" | "onClose"> & { gold?: boolean }) {
  const action = useStayPointsAction();
  const venues = useStayPointsVenues(true);
  return <StayPointsDialog gold={false} {...props} dialog={{ kind: "bill" }} venues={venues.data ?? []} venuesError={venues.isError} tranches={[]} pending={action.isPending} submit={action.mutateAsync} />;
}

/** The form for one Stay Points action: a bill, a refund, or a gift exception. */
export function StayPointsDialog({ dialog, membershipId, gold, venues, tranches, pending, submit, onClose, selectedHolder, earnPoints = false, discountPercent, receipt, venuesError = false }: {
  venuesError?: boolean;
  earnPoints?: boolean;
  selectedHolder?: Omit<LoyaltyHolder, "membershipId">;
  /** The VIP discount in the member's own contract. Without it, the price guide is left out. */
  discountPercent?: number | null;
  /** A receipt the member sent: it fills the form in, and its printed number becomes the bill's number. */
  receipt?: MemberReceipt;
  dialog: StayPointsDialogKind; membershipId: string; gold: boolean; venues: { id: string; name: string; type: OutletType }[]; tranches: PointsTranche[];
  pending: boolean; submit: (input: StayPointsAction) => Promise<unknown>; onClose: () => void;
}) {
  // The date a bill is entered is almost always today, so start there; staff can still change it.
  const [date, setDate] = useState(() => (receipt?.date ?? (dialog.kind === "bill" ? manilaToday() : "")));
  const [reference, setReference] = useState("");
  const [amount, setAmount] = useState(receipt ? (receipt.grossCentavos / 100).toFixed(2) : "");
  const [excluded, setExcluded] = useState("");
  const [pickedVenue, setVenue] = useState(receipt?.venueId ?? "");
  // A place that was closed since the member sent the receipt is not offered, so staff must pick again.
  const venue = venues.some((item) => item.id === pickedVenue) ? pickedVenue : "";
  const [holder, setHolder] = useState<"primary" | "supplementary">(selectedHolder?.holder ?? "primary");
  const [reason, setReason] = useState(receipt ? "Receipt sent by the member in the app." : "");
  const [tranche, setTranche] = useState("");
  const [ground, setGround] = useState<WaiverRequest["ground"]>();
  const [error, setError] = useState<string>();

  const titles = { bill: receipt ? "Save as Bill" : "Earn Points", refund: "Record resort bill refund", request: "Record exception request", grant: "Approve Gift Exception", refuse: "Decline Gift Exception" };
  const venueLabel = earnPoints ? "Location" : "AFhomes Direct Operation";
  const save = async () => {
    try {
      if (dialog.kind === "bill" || dialog.kind === "refund") {
        const amountCentavos = parsePesoToCentavos(amount);
        if (amountCentavos === null) throw new Error("Enter the amount in pesos.");
        if (dialog.kind === "refund") await submit({ action: "refund", spendId: dialog.id, date, amountCentavos, reason });
        else {
          const excludedCentavos = excluded ? parsePesoToCentavos(excluded) : 0;
          if (excludedCentavos === null) throw new Error("Enter exclusions in pesos.");
          if (!venue) throw new Error(`Choose the ${venueLabel}.`);
          if (!reason.trim()) throw new Error("Write a short note about this bill.");
          await submit({
            action: "enter", membershipId, venueId: venue, date, grossCentavos: amountCentavos, excludedCentavos, holder,
            scannedCode: selectedHolder?.scannedCode, ...(receipt ? { receiptId: receipt.id } : {}), description: reason.trim(),
          });
        }
      } else if (dialog.kind === "request") {
        if (!ground) throw new Error("Choose a ground for the exception.");
        await submit({ action: "request-waiver", membershipId, tranche: Number(tranche), date, ground, supportingReference: reference });
      } else {
        await submit({ action: "decide-waiver", waiverId: dialog.id, granted: dialog.kind === "grant", releaseDate: date || null, reason });
      }
      toast.success(earnPoints ? "Purchase submitted. Any eligible points will be added after review." : dialog.kind === "bill" ? "Bill saved for approval." : "Saved.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save.");
    }
  };

  return <FormDialog open title={titles[dialog.kind]} submitText={earnPoints ? "Submit for Review" : "Save"} submitVariant={dialog.kind === "grant" ? "success" : dialog.kind === "refuse" ? "destructive" : "default"} pending={pending} error={error} onClose={onClose} onSubmit={() => void save()}>
    {dialog.kind !== "refuse" ? <StandardDateField required label={dialog.kind === "bill" ? (earnPoints ? "Purchase Date" : "Bill date") : dialog.kind === "refund" ? "Refund date" : dialog.kind === "grant" ? "Next administrative cycle date" : "Date written request received"} value={date} onChange={setDate} /> : null}
    {dialog.kind === "bill" ? <>
      <SelectField label={venueLabel} required value={venue} options={outletItems(venues)} onChange={setVenue} error={venuesError ? "The places could not be loaded. Close this and try again." : undefined} />
      {selectedHolder ? <p>{selectedHolder.holderName} · {selectedHolder.vipNumber}</p> : gold ? <SelectField label="Cardholder" value={holder} options={[{ value: "primary", label: "Primary" }, { value: "supplementary", label: "Extra cardholder" }]} onChange={(value) => setHolder(value === "supplementary" ? value : "primary")} /> : null}
      <TextField label={earnPoints ? "Receipt Number" : "Official receipt number"} value={receipt?.receiptNumber ?? "Assigned automatically when saved"} onChange={() => undefined} disabled
        hint={receipt ? "The number the member typed. Check it against the paper receipt. It cannot be edited." : "The system issues the receipt number. It cannot be edited."} />
      {receipt?.photoUrl ? <ImagePreview src={receipt.photoUrl} contentType="image/webp" label={`Receipt ${receipt.receiptNumber}`} /> : null}
      <MoneyField label="Total Bill Amount" required value={amount} onChange={setAmount} hint="The full bill before any discount." />
      <MoneyField label="Amount Not Eligible for Points" value={excluded} onChange={setExcluded} hint="Exclude taxes, government fees, gratuities, points, and other amounts that do not qualify." />
      <PriceGuide amount={amount} excluded={excluded} percent={discountPercent ?? null} />
      <TextAreaField placeholder="Lunch for four at the restaurant" label="Notes" required maxLength={300} value={reason} onChange={setReason} hint="A few words about the bill, such as what was bought." />
    </> : null}
    {dialog.kind === "refund" ? <MoneyField label="Qualifying amount refunded" required value={amount} onChange={setAmount} /> : null}
    {dialog.kind === "refund" || dialog.kind === "grant" || dialog.kind === "refuse" ? <TextAreaField placeholder={dialog.kind === "refund" ? "Why was money refunded on this bill?" : dialog.kind === "grant" ? "Why is this exception granted?" : "Why is this request refused?"} label="Written reason" required value={reason} onChange={setReason} /> : null}
    {dialog.kind === "request" ? <>
      <SelectField label="Year" required value={tranche} options={tranches.map((item) => ({ value: String(item.number), label: `Year ${item.number}` }))} onChange={setTranche} />
      <SelectField label="Ground" required value={ground} options={WAIVER_GROUNDS.map((item) => ({ value: item, label: item }))} onChange={(value) => setGround(WAIVER_GROUNDS.find((item) => item === value))} />
      <TextField placeholder="Document number that supports the request" label="Supporting document reference" required value={reference} onChange={setReference} />
    </> : null}
  </FormDialog>;
}
