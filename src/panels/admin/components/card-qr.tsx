"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, OctagonX, XCircle } from "lucide-react";
import { toast } from "sonner";
import { useCardAction, useCardInfo, useOperation } from "@/data/business-queries";
import type { CardAction, CardCondition, CardInfo } from "@/data/contracts/card-service";
import type { MembershipView } from "@/data/contracts/membership-repository";
import { DetailActions, type DetailAction } from "@/shared/components/modern/detail-actions";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { RecordDetailsSheet, type DetailSection } from "@/shared/components/modern/record-sheet";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/shared/forms/modern";
import { humanize } from "@/shared/lib/humanize";

function QrImage({ code, name }: { code: string; name: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true;
    void QRCode.toDataURL(code, { width: 320, margin: 2 }).then((data) => { if (live) setUrl(data); });
    return () => { live = false; };
  }, [code]);
  if (!url) return null;
  return (
    <a href={url} download={`card-qr-${name.replaceAll(" ", "-")}.png`} className="tw:inline-flex tw:flex-col tw:items-start tw:gap-1">
      {/* eslint-disable-next-line @next/next/no-img-element -- a data URL made in the browser */}
      <img src={url} alt={`Card QR of ${name}`} width={160} height={160} />
      <span className="tw:text-sm tw:underline">Download QR</span>
    </a>
  );
}

/** A card's QR codes, with the lost card report and its second-person approval. */
export function CardQrSheet({ membership, onClose }: { membership: MembershipView; onClose: () => void }) {
  const query = useCardInfo(membership.id);
  const action = useCardAction();
  const canRequest = useOperation("vip.card.request");
  const canApprove = useOperation("vip.card.approve");
  const [dialog, setDialog] = useState<"report" | "approve" | "reject" | null>(null);
  const card = query.data;

  const actions: (DetailAction & { key: string })[] = !card ? [] : [
    ...(canRequest && !card.stopped ? [{ key: "report", label: "Report Lost", icon: OctagonX, variant: "destructive" as const, onClick: () => setDialog("report") }] : []),
    ...(canApprove && card.pending ? [
      { key: "approve", label: "Approve Replacement", icon: Check, variant: "success" as const, onClick: () => setDialog("approve") },
      { key: "reject", label: "Reject Replacement", icon: XCircle, variant: "destructive" as const, onClick: () => setDialog("reject") },
    ] : []),
  ];

  const sections: DetailSection[] = card ? [
    { title: "Card", rows: [{ label: "VIP Number", value: <span className="tw:font-mono">{card.vipNumber}</span> }, { label: "Issue number", value: String(card.issueNumber) }] },
    ...(card.codes.length ? [{ title: "Card QR", rows: card.codes.map((item) => ({ label: `${item.holderName} (${item.holder === "primary" ? "Primary" : "Extra cardholder"})`, value: <QrImage code={item.code} name={item.holderName} /> })) }] : []),
    ...(card.pending ? [{
      title: "Replacement Waiting For Approval",
      rows: [
        { label: "Card was", value: humanize(card.pending.condition) },
        { label: "What happened", value: card.pending.reason },
        { label: "ID checked", value: card.pending.idCheck },
        { label: "Fee receipt", value: card.pending.feeReceipt },
      ],
    }] : []),
  ] : [];

  return (
    <>
      <RecordDetailsSheet open onClose={onClose} title={membership.customerName} subtitle={query.error ? (query.error as Error).message : "Card and QR"}
        badge={card ? <StatusBadge status={card.stopped ? "on_hold" : "active"} label={card.stopped ? "Card Stopped" : "Card Working"} /> : undefined}
        sections={sections} footer={actions.length ? <DetailActions actions={actions} /> : undefined} />
      {card && dialog ? <CardDialog kind={dialog} card={card} pending={action.isPending} submit={(input) => action.mutateAsync({ id: membership.id, input })} onClose={() => setDialog(null)} /> : null}
    </>
  );
}

function CardDialog({ kind, card, pending, submit, onClose }: {
  kind: "report" | "approve" | "reject"; card: CardInfo; pending: boolean; submit: (input: CardAction) => Promise<unknown>; onClose: () => void;
}) {
  const [condition, setCondition] = useState<CardCondition>("lost");
  const [reason, setReason] = useState("");
  const [idCheck, setIdCheck] = useState("");
  const [checked, setChecked] = useState(false);
  const [feeReceipt, setFee] = useState("");
  const [error, setError] = useState<string>();
  const title = { report: "Report Lost Card", approve: "Approve Replacement", reject: "Reject Replacement" }[kind];

  const save = async () => {
    try {
      if (kind === "report") {
        if (!checked) throw new Error("Check the holder's ID first.");
        await submit({ action: "report", condition, reason, idCheck, feeReceipt });
      } else await submit({ action: "decide", requestId: card.pending!.id, approved: kind === "approve", note: reason });
      toast.success(kind === "report" ? "Card stopped. The replacement is waiting for approval." : kind === "approve" ? "New card issue approved." : "Card is working again.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save.");
    }
  };

  return (
    <FormDialog open title={title} description={kind === "report" ? "The card stops working at once." : kind === "approve" ? "The VIP Number stays. The old QR stops working." : "The old card starts working again."}
      submitText={title} submitVariant={kind === "approve" ? "success" : "destructive"} pending={pending} error={error} onClose={onClose} onSubmit={() => void save()}>
      {kind === "report" ? (
        <>
          <SelectField label="Card Was" required value={condition} options={[{ value: "lost", label: "Lost" }, { value: "stolen", label: "Stolen" }, { value: "damaged", label: "Damaged" }]} onChange={(value) => setCondition(value === "stolen" || value === "damaged" ? value : "lost")} />
          <TextAreaField placeholder="How and when was the card lost or damaged?" label="What Happened" required value={reason} onChange={setReason} />
          <TextField placeholder="ID type and number you checked" label="ID Checked" required value={idCheck} onChange={setIdCheck} />
          <CheckboxField label="I checked that the ID matches the cardholder." checked={checked} onChange={setChecked} />
          <TextField placeholder="Receipt number of the replacement fee" label="Fee Receipt Number" value={feeReceipt} onChange={setFee} />
        </>
      ) : <TextAreaField placeholder="Why is this approved or rejected?" label="Note" required={kind === "reject"} value={reason} onChange={setReason} />}
    </FormDialog>
  );
}
