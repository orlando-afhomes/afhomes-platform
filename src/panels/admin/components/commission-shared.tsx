"use client";

import { receiptNumberExample } from "@/shared/forms/example-text";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { useBulkCommissionPayout, useCommissionAction, useCommissionPayoutEvidence, useCommissionPayoutLists, useCommissions, useOperation, usePayCommissionEarly, type BulkCommissionResult } from "@/data/business-queries";
import type { CommissionView } from "@/data/contracts/commission-repository";
import { formatBasisPoints, formatPeso, parsePercentToBasisPoints } from "@/shared/lib/money";
import { manilaToday } from "@/shared/lib/dates";
import { readFileAsDataUrl } from "@/shared/lib/file-data";
import type { ColumnDef } from "@/shared/components/modern/data-table";
import { FieldShell, PercentField, SelectField, StandardDateField, TakePictureButton, TextField, describedBy, useFieldIds } from "@/shared/forms/modern";
import { Banknote, FileText, HandCoins, Landmark, Smartphone, WalletCards, type LucideIcon } from "lucide-react";
import { Input } from "@/shared/ui/input";
import { FilePicker } from "@/shared/forms/modern/file-picker";
import { BizBadge } from "@/shared/components/business/biz-badge";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import type { RowActionTone } from "@/shared/components/modern/row-menu";
import { Money } from "@/shared/components/modern/money";
import { ImagePreview } from "@/shared/components/modern/image-preview";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { PAYOUT_RELEASE_THRESHOLD_BP } from "@/modules/commissions/rules";
import { IGP_STAGE_LABELS } from "@/modules/igp/commissions";
import { paybackNeedsCheck, selectedPayouts, type SellerPayout } from "@/modules/commissions/payout-net";
import { PAYOUT_METHODS, commissionRoleLabel, commissionStatusLabel, type PayoutMethod } from "@/modules/commissions/types";
import { formatDate } from "@/shared/lib/format-date";
import { designationLabel } from "@/modules/sales-network/display";

export const RELEASE_PERCENT = PAYOUT_RELEASE_THRESHOLD_BP / 100;

// Payout proof is stored as a data URL in the database; the API caps it at 4M characters, so the file stays small.
const MAX_PAYOUT_PROOF_BYTES = 2.5 * 1024 * 1024;
const MAX_PAYOUT_PROOF_LABEL = "2.5 MB";

/** A workflow action, shown in the row menu and as a footer button; `tone` colors both (rule: success approves or pays, warning adjusts, danger cancels). */
export type CommissionMenuItem = { key: string; label: string; tone?: RowActionTone; icon: LucideIcon; onClick: () => void };

const TONE_VARIANT: Record<RowActionTone, "default" | "destructive" | "warning" | "success" | "info"> = {
  default: "default",
  danger: "destructive",
  warning: "warning",
  success: "success",
  info: "info",
};

/** Footer buttons for a details sheet, one per action, colored by purpose. */
export function menuItemButtons(items: CommissionMenuItem[]): ReactNode {
  return <DetailActions actions={items.map((item) => ({
    ...item,
    next: ["payout", "confirm", "hold", "collect"].includes(item.key),
    variant: TONE_VARIANT[item.tone ?? "default"],
  }))} />;
}

/** Month input (value stays YYYY-MM). Browsers without a month picker fall back to typing the same format. */
export function MonthField({ label, value, onChange, required, hint }: { label: string; value: string; onChange: (value: string) => void; required?: boolean; hint?: string }) {
  const ids = useFieldIds();
  return (
    <FieldShell ids={ids} label={label} required={required} hint={hint}>
      <Input id={ids.id} type="month" value={value} placeholder="YYYY-MM" aria-required={required ? "true" : undefined} aria-describedby={describedBy(ids, undefined, hint)} className="tw:h-11" onChange={(event) => onChange(event.target.value)} />
    </FieldShell>
  );
}

/** Five single-value columns; designation, type, rate, payout and hold details live in CommissionDetailsSheet. */
export const COMMISSION_COLUMNS: ColumnDef<CommissionView, unknown>[] = [
    { id: "recipient", header: "Seller", cell: ({ row }) => <span className="tw:font-semibold">{row.original.recipientName}</span> },
    { id: "customer", header: "Sale", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row }) => row.original.customerName },
    { id: "amount", header: "Amount", cell: ({ row }) => <Money value={row.original.amountCentavos} /> },
    { id: "status", header: "Status", cell: ({ row }) => <BizBadge status={row.original.status} label={commissionStatusLabel(row.original.status)} /> },
    { id: "release", header: "Ready-to-Pay Date", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => (row.original.payoutReleaseDate ? formatDate(row.original.payoutReleaseDate) : "—") },
];


export function payoutNote(item: CommissionView): string | null {
  return item.status === "approved" && !item.payout && !releaseOpen(item) ? (item.payoutReleaseDate ? `Payout opens ${formatDate(item.payoutReleaseDate)}` : `Payout opens the month after ${item.stage === "full" ? "full payment" : `${RELEASE_PERCENT}%`} is verified`) : null;
}

/** Details sheet shared by Commissions and Commission Payouts; the footer buttons come from the page's own actions. */
export function CommissionDetailsSheet({ detail, onClose, items }: { detail: CommissionView | null; onClose: () => void; items: CommissionMenuItem[] }): ReactNode {
  // Proof bytes load only for this open panel, never with the commission list.
  const evidence = useCommissionPayoutEvidence(detail?.payout?.reference ? detail.id : null);
  const proofSrc = evidence.data?.dataUrl ?? detail?.payout?.evidenceFileDataUrl ?? null;
  const proofName = evidence.data?.fileName ?? detail?.payout?.evidenceFileName ?? null;
  return (
      <RecordDetailsSheet
        open={detail !== null}
        onClose={onClose}
        title={detail ? detail.recipientName : "Commission"}
        subtitle={detail ? `Sale: ${detail.customerName}` : undefined}
        badge={detail ? <BizBadge status={detail.status} label={commissionStatusLabel(detail.status)} /> : undefined}
        icon={<HandCoins />}
        sections={
          detail
            ? [
                {
                  title: "Commission",
                  rows: [
                    { label: "Position", value: designationLabel(detail.recipientDesignation) },
                    { label: "Commission type", value: detail.role ? `${commissionRoleLabel(detail.role)} (${detail.role})` : null },
                    ...(detail.product === "IGP" && detail.stage ? [{ label: "Stage", value: IGP_STAGE_LABELS[detail.stage] }] : []),
                    { label: "Contract value", value: <Money value={detail.basisCentavos} /> },
                    { label: "Sale number", value: detail.saleReference },
                    { label: "Rate", value: formatBasisPoints(detail.percentBp) },
                    ...(detail.carriedCentavos ? [{ label: "Already paid on the old number", value: <Money value={detail.carriedCentavos} /> }] : []),
                    { label: "Amount", value: <Money value={detail.amountCentavos} /> },
                  ],
                },
                {
                  title: "Payout",
                  rows: [
                    { label: "Ready-to-pay date", value: detail.payoutReleaseDate ? formatDate(detail.payoutReleaseDate) : null },
                    { label: "Payout", value: detail.payout ? (detail.payout.confirmedAt ? "Confirmed" : "Waiting for confirmation") : payoutNote(detail) },
                    { label: "Payout reference", value: detail.payout?.reference },
                    { label: "Proof", value: <ImagePreview src={proofSrc} fileName={proofName} label="Payout proof" /> },
                    { label: "On hold because", value: detail.holdReason, wide: true },
                  ],
                },
              ]
            : []
        }
        history={detail?.previousPayouts?.map((payout, index) => ({
          key: `${payout.voidedAt}-${index}`, when: formatDate(payout.voidedAt),
          text: `Payout voided · ${payout.reference} · ${payout.reason}`,
        }))}
        footer={detail && items.length > 0 ? menuItemButtons(items) : undefined}
      />
  );
}

/** Payout may be recorded once the release date (first day of the month after 40% was verified) has arrived. */
export function releaseOpen(item: CommissionView): boolean {
  return item.payoutReleaseDate !== null && manilaToday() >= item.payoutReleaseDate;
}

export function AdjustDialog({ commission, onClose }: { commission: CommissionView; onClose: () => void }) {
  const action = useCommissionAction();
  const [rate, setRate] = useState(String(commission.percentBp / 100));
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const send = async () => {
    const percentBp = parsePercentToBasisPoints(rate);
    if (percentBp === null || percentBp > 10_000) return setError("Enter a percentage from 0 to 100.");
    if (!reason.trim()) return setError("A reason is required.");
    try {
      await action.mutateAsync({ id: commission.id, action: "adjust", percentBp, reason: reason.trim() });
      toast.success("Commission rate updated.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not update the commission rate.");
    }
  };
  const role = commission.role ? `${commissionRoleLabel(commission.role)} (${commission.role})` : "Commission";
  return (
    <FormDialog open title="Edit Rate" description={`${commission.recipientName} · ${role}`} submitText="Save Rate" submitVariant="warning" pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void send()}>
      <PercentField label="Rate (%)" required hint="Changes only this commission record. The amount is recalculated automatically. Enter 0 for an approved zero." value={rate} onChange={setRate} />
      <TextField label="Reason" required placeholder="Corrected rate per management approval" value={reason} onChange={setReason} />
    </FormDialog>
  );
}

/** Approved, no payout yet, and the payout day has come. */
export function readyToPay(item: CommissionView): boolean {
  return item.status === "approved" && !item.payout && releaseOpen(item);
}

/** A payout was recorded but its disbursement is not confirmed yet (approved or held). */
export function awaitingConfirmation(item: CommissionView): boolean {
  return Boolean(item.payout && !item.payout.confirmedAt) && (item.status === "approved" || item.status === "on_hold");
}

export function canAdjustCommission(item: CommissionView) {
  return !item.approvedBy && !item.approvedAt && !item.payout && (item.status === "released" || item.status === "on_hold");
}

export function canCancelCommission(item: CommissionView) {
  return (item.status === "approved" || item.status === "on_hold") && !(item.payout && !item.payout.confirmedAt);
}

export function hasCommissionActions(item: CommissionView, canApprove: boolean, canPayout: boolean, canPayEarly: boolean) {
  return (canPayEarly && item.status === "released" && !item.payout)
    || (canPayout && (readyToPay(item) || awaitingConfirmation(item)))
    || (canApprove && (canAdjustCommission(item) || canCancelCommission(item) || item.status === "on_hold"));
}

/** "3 recorded" or "2 recorded, 1 not recorded: <reason>". */
export function bulkSummary(result: BulkCommissionResult, verb: string): string {
  const done = `${result.done} ${verb}`;
  if (!result.failed.length) return done;
  const reasons = [...new Set(result.failed.map(({ reason }) => reason))].join(" ");
  return `${done}, ${result.failed.length} not ${verb}: ${reasons}`;
}

const PAYOUT_METHOD_ICONS: Record<PayoutMethod, LucideIcon> = {
  "Bank Transfer": Landmark,
  GCash: Smartphone,
  Maya: WalletCards,
  Cash: Banknote,
  Cheque: FileText,
};

/** One seller's net payout, with the payback taken out of it underneath. */
export function NetPayout({ row }: { row: SellerPayout }) {
  return (
    <span className="tw:grid">
      <Money value={row.netCentavos} />
      {row.paybackCentavos ? <span className="tw:text-xs tw:font-normal tw:text-muted-foreground">{formatPeso(row.grossCentavos)} less {formatPeso(row.paybackCentavos)} payback</span> : null}
    </span>
  );
}

/**
 * Records one payout for each commission with the same date, method, reference and proof
 * (doc 08 §11.3). Each commission is recorded on its own, with its own checks and audit entry.
 */
export function PayoutDialog({ commissions, onClose }: { commissions: CommissionView[]; onClose: () => void }) {
  const bulk = useBulkCommissionPayout();
  const canSeeLists = useOperation("commission.payout.prepare");
  const lists = useCommissionPayoutLists(canSeeLists);
  const all = useCommissions();
  const [reference, setReference] = useState("");
  const [method, setMethod] = useState("");
  const [date, setDate] = useState(manilaToday());
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [error, setError] = useState<string | undefined>();
  const single = commissions.length === 1;
  const proofRequired = commissions.some((item) => Boolean(item.releaseDate));
  const cashReference = method === "Cash";
  const chooseMethod = (value: string) => {
    setMethod(value);
    // A cash payout has no document to type, so the system fills its reference; other methods need the real one.
    setReference(value === "Cash" ? cashPayoutReference() : "");
  };
  const chooseProof = (file: File) => {
    if (file.size > MAX_PAYOUT_PROOF_BYTES) {
      setError(`Choose a proof file up to ${MAX_PAYOUT_PROOF_LABEL}.`);
      return;
    }
    setError(undefined);
    setProofFile(file);
  };
  const send = async () => {
    try {
      if (proofRequired && !proofFile) return setError("Choose a payment proof file.");
      // Read at submit so a quick click never races the file read.
      const evidenceDataUrl = proofFile ? await readFileAsDataUrl(proofFile) : undefined;
      const result = await bulk.mutateAsync({
        kind: "payout",
        ids: commissions.map(({ id }) => id),
        reference,
        method: method || null,
        payoutDate: date,
        evidenceFileName: proofFile?.name ?? "",
        evidenceDataUrl,
      });
      // Nothing recorded: keep the form open with the reason so it can be corrected.
      if (result.done === 0) return setError([...new Set(result.failed.map(({ reason }) => reason))].join(" "));
      if (single) toast.success("Payout recorded. Confirm paid out to mark it Paid.");
      else if (result.failed.length) notify.warning(bulkSummary(result, "recorded"));
      else toast.success(bulkSummary(result, "recorded"), { description: "Confirm paid out to mark them Paid." });
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not record.");
    }
  };
  const gross = commissions.reduce((sum, item) => sum + item.amountCentavos, 0);
  const sellers = lists.data && all.data ? selectedPayouts(commissions, all.data, lists.data) : null;
  const payback = sellers?.reduce((sum, row) => sum + row.paybackCentavos, 0) ?? 0;
  const checkByHand = Boolean(lists.data && all.data && paybackNeedsCheck(commissions, all.data, lists.data));
  const loadingPaybacks = !sellers && (all.isLoading || (canSeeLists && lists.isLoading));
  return (
    <FormDialog open title={single ? "Record Payout" : `Record Payout for ${commissions.length} commissions`}
      submitText="Record Payout" pending={bulk.isPending} error={error} onClose={onClose} onSubmit={() => void send()}>
      <div className="tw:flex tw:items-center tw:gap-3 tw:rounded-xl tw:border tw:border-border tw:bg-muted/40 tw:p-3">
        <span aria-hidden="true" className="tw:flex tw:size-11 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-lg tw:bg-(--color-brand-soft) tw:text-primary"><HandCoins className="tw:size-5" /></span>
        <div className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col">
          <span className="tw:truncate tw:text-sm tw:font-medium">{single ? commissions[0].recipientName : `${commissions.length} commissions`}</span>
          <span className="tw:text-xs tw:text-muted-foreground">{single ? "Payout total" : "Total payout"}</span>
        </div>
        <strong className="tw:text-lg tw:tabular-nums">{loadingPaybacks ? "…" : formatPeso(gross - payback)}</strong>
      </div>
      {payback ? (
        <dl className="tw:m-0 tw:grid tw:grid-cols-[1fr_auto] tw:gap-x-3 tw:gap-y-1 tw:text-sm">
          <dt>Commission amount</dt><dd className="tw:m-0 tw:text-right tw:tabular-nums">{formatPeso(gross)}</dd>
          <dt>Payback taken out</dt><dd className="tw:m-0 tw:text-right tw:tabular-nums">{formatPeso(payback)}</dd>
          <dt className="tw:font-semibold">Net to pay</dt><dd className="tw:m-0 tw:text-right tw:font-semibold tw:tabular-nums">{formatPeso(gross - payback)}</dd>
        </dl>
      ) : null}
      {!single && sellers ? (
        <ul aria-label="Net to pay per seller" className="tw:m-0 tw:grid tw:max-h-48 tw:list-none tw:gap-1 tw:overflow-y-auto tw:p-0 tw:text-sm">
          {sellers.map((row) => (
            <li key={row.memberId} className="tw:flex tw:items-start tw:justify-between tw:gap-3"><span>{row.name}</span><span className="tw:text-right tw:font-medium tw:tabular-nums"><NetPayout row={row} /></span></li>
          ))}
        </ul>
      ) : null}
      {checkByHand ? <p role="alert" className="tw:text-sm">A payout on this seller&apos;s list was voided, and the list also takes a payback out. Check how much payback was already taken before you send the money.</p> : null}
      {!sellers && !loadingPaybacks ? <p role="alert" className="tw:text-sm">The paybacks taken out could not be shown, so this is the full amount. Check the approved payout list before you send the money.</p> : null}
      {!single ? <p className="tw:text-xs tw:text-muted-foreground">To leave a commission out, close this and use Record payout on each row you want to pay.</p> : null}
      <div className="tw:grid tw:gap-3 tw:sm:grid-cols-2">
        <SelectField label="Payment method" required={proofRequired} value={method} placeholder="Search or choose a method"
          options={PAYOUT_METHODS.map((item) => ({ value: item, label: item, icon: PAYOUT_METHOD_ICONS[item] }))} onChange={chooseMethod} />
        <StandardDateField label="Payout date" required value={date} onChange={setDate} />
      </div>
      <TextField placeholder={receiptNumberExample(method)} label="Payment reference" required value={reference} disabled={cashReference} onChange={setReference}
        hint={cashReference ? "Generated by the system for a cash payout." : undefined} />
      <div className="tw:grid tw:gap-2">
        <FilePicker label={proofRequired ? "Payment proof (required)" : "Payment proof"} fileName={proofFile?.name}
          accept="image/*,application/pdf" disabled={bulk.isPending} onSelect={chooseProof}
          onClear={() => { setProofFile(null); setError(undefined); }} />
        <TakePictureButton onCapture={chooseProof} facingMode="environment" className="tw:min-h-11 tw:sm:min-h-8" />
        <p className="tw:text-xs tw:text-muted-foreground">Image or PDF up to {MAX_PAYOUT_PROOF_LABEL}; Finance can view it full size.</p>
      </div>
    </FormDialog>
  );
}

/** Cash payouts have no issued document number, so the system stamps a reference (owner instruction 2026-12-10). */
export function cashPayoutReference(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `CASH-${part("year")}${part("month")}${part("day")}-${part("hour")}${part("minute")}${part("second")}`;
}

/**
 * Pays one released commission at once, outside the month-end list (doc 08 amendment 2026-12-08). One step records the
 * payout and marks it Paid; paybacks owed by a signed IST come out first.
 */
export function PayEarlyDialog({ commission, onClose }: { commission: CommissionView; onClose: () => void }) {
  const pay = usePayCommissionEarly();
  const [reference, setReference] = useState("");
  const [method, setMethod] = useState("");
  const [date, setDate] = useState(manilaToday());
  const [reason, setReason] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [error, setError] = useState<string | undefined>();
  const cashReference = method === "Cash";
  const chooseMethod = (value: string) => {
    setMethod(value);
    // A cash payout has no document to type, so the system fills its reference; other methods need the real one.
    setReference(value === "Cash" ? cashPayoutReference() : "");
  };
  const chooseProof = (file: File | undefined) => {
    if (!file) return setProofFile(null);
    if (file.size > MAX_PAYOUT_PROOF_BYTES) return setError(`Choose a proof file up to ${MAX_PAYOUT_PROOF_LABEL}.`);
    setError(undefined);
    setProofFile(file);
  };

  const send = async () => {
    if (!method) return setError("Choose the payment method.");
    if (!reason.trim()) return setError("Enter the reason for paying early.");
    try {
      const evidenceDataUrl = proofFile ? await readFileAsDataUrl(proofFile) : undefined;
      const result = await pay.mutateAsync({ id: commission.id, reference, method, payoutDate: date, reason: reason.trim(), evidenceFileName: proofFile?.name, evidenceDataUrl });
      const paid = commission.amountCentavos - result.paybackCentavos;
      toast.success(result.paybackCentavos
        ? `Paid early: ${formatPeso(paid)} after ${formatPeso(result.paybackCentavos)} payback was taken out.`
        : `Paid early: ${formatPeso(paid)}.`);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not pay early.");
    }
  };
  return (
    <FormDialog open title="Payout Early" description={commission.recipientName} submitText="Pay Now" submitVariant="success" pending={pay.isPending} error={error} onClose={onClose} onSubmit={() => void send()}>
      <div className="tw:flex tw:items-center tw:gap-3 tw:rounded-xl tw:border tw:border-border tw:bg-muted/40 tw:p-3">
        <span aria-hidden="true" className="tw:flex tw:size-11 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-lg tw:bg-(--color-brand-soft) tw:text-primary"><HandCoins className="tw:size-5" /></span>
        <div className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col">
          <span className="tw:truncate tw:text-sm tw:font-medium">{commission.recipientName}</span>
          <span className="tw:text-xs tw:text-muted-foreground">Released commission, paid now and marked Paid</span>
        </div>
        <strong className="tw:text-lg tw:tabular-nums">{formatPeso(commission.amountCentavos)}</strong>
      </div>
      <p className="tw:text-xs tw:text-muted-foreground">Paybacks this seller owes under a signed addendum are taken out first, so the amount paid can be lower.</p>
      <div className="tw:grid tw:gap-3 tw:sm:grid-cols-2">
        <SelectField label="Payment method" required value={method} placeholder="Search or choose a method"
          options={PAYOUT_METHODS.map((item) => ({ value: item, label: item, icon: PAYOUT_METHOD_ICONS[item] }))} onChange={chooseMethod} />
        <StandardDateField label="Payout date" required value={date} onChange={setDate} />
      </div>
      <TextField placeholder={receiptNumberExample(method)} label="Payment reference" required value={reference} disabled={cashReference} onChange={setReference}
        hint={cashReference ? "Generated by the system for a cash payout." : undefined} />
      <TextField label="Reason for paying early" required placeholder="Why is this paid before month-end?" value={reason} onChange={setReason} />
      <div className="tw:grid tw:gap-2">
        <FilePicker label="Payment proof (optional)" fileName={proofFile?.name} accept="image/*,application/pdf"
          disabled={pay.isPending} onSelect={chooseProof} onClear={() => { setProofFile(null); setError(undefined); }} />
        <p className="tw:text-xs tw:text-muted-foreground">The proof is kept with the payout and can be viewed full size. Up to {MAX_PAYOUT_PROOF_LABEL}.</p>
      </div>
    </FormDialog>
  );
}

export function HoldDialog({ commission, onClose }: { commission: CommissionView; onClose: () => void }) {
  const action = useCommissionAction();
  const [decision, setDecision] = useState<"keep" | "cancel" | "restore">("keep");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const send = async () => {
    if (!reason.trim()) return setError("A reason is required.");
    try {
      await action.mutateAsync({ id: commission.id, action: "hold", decision, reason: reason.trim() });
      toast.success("Hold resolved.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not resolve.");
    }
  };
  return (
    <FormDialog open title="Resolve Hold" description={commission.holdReason ?? "This commission is on hold."} submitText="Save Decision" pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void send()}>
      <SelectField label="Decision" required value={decision} options={[{ value: "keep", label: "Keep on hold" }, { value: "restore", label: "Restore to Approved" }, { value: "cancel", label: "Cancel commission" }]} onChange={setDecision} />
      <TextField placeholder={decision === "cancel" ? "Why should this commission be cancelled?" : decision === "restore" ? "Why can this commission be released?" : "Why does the hold stay?"} label="Reason" required value={reason} onChange={setReason} />
    </FormDialog>
  );
}
