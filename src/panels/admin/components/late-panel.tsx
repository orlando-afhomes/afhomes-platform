"use client";

import { useState } from "react";
import { CalendarCog, Check, RefreshCw, Ban, XCircle } from "lucide-react";
import { toast } from "sonner";
import { useLatePaymentAction, useLatePayments, useOperation } from "@/data/business-queries";
import type { DateFixKind, DateFixRequest, DateFixSide, LatePaymentAction, LatePaymentRow } from "@/data/contracts/late-payment";
import { exceedsLateLimit } from "@/modules/finance/rules";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { DetailActions, type DetailAction } from "@/shared/components/modern/detail-actions";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { QueryState } from "@/shared/components/modern/query-state";
import { RecordDetailsSheet, type DetailSection } from "@/shared/components/modern/record-sheet";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { SelectField, StandardDateField, TextAreaField, TextField } from "@/shared/forms/modern";
import { EMPTY } from "@/shared/lib/empty-value";
import { formatDate } from "@/shared/lib/format-date";
import { formatPeso } from "@/shared/lib/money";

function reviewStatus(row: LatePaymentRow): { status: string; label: string } {
  switch (row.review?.status) {
    case "held": return { status: "on_hold", label: "Gifts On Hold" };
    case "lost": return { status: "forfeited", label: "Gifts Lost" };
    case "cleared": return { status: "active", label: "Cleared" };
    default: return exceedsLateLimit(row.late) ? { status: "on_hold", label: "Over Limit" } : { status: "pending", label: "Within Limit" };
  }
}

const pendingFixes = (row: LatePaymentRow) => row.requests.filter((request) => request.status === "pending");

const columns: ColumnDef<LatePaymentRow, unknown>[] = [
  { id: "name", header: "Cardholder", cell: ({ row }) => <span className="tw:font-semibold">{row.original.customerName}</span> },
  { id: "card", header: "Card Number", cell: ({ row }) => <span className="tw:font-mono">{row.original.cardId ?? EMPTY}</span> },
  { id: "count", header: "Late Payments", cell: ({ row }) => row.original.late.count },
  { id: "days", header: "Days Late", cell: ({ row }) => row.original.late.days },
  { id: "status", header: "Status", cell: ({ row }) => { const status = reviewStatus(row.original); return <StatusBadge status={status.status} label={status.label} />; } },
  { id: "fix", header: "Date Fix", cell: ({ row }) => (pendingFixes(row.original).length ? <StatusBadge status="pending" label="Waiting For Approval" /> : EMPTY) },
];

const sideText = (side: DateFixSide) =>
  `${side.count} late, ${side.days} days${side.overLimit ? " (over limit)" : ""}. Full payment: ${side.fullSettlementDate ? formatDate(side.fullSettlementDate) : "not yet"}. Card valid until: ${side.validUntil ? formatDate(side.validUntil) : "not started"}.`;

const fixTitle = (request: DateFixRequest) => `${request.kind === "payment_date" ? "Receipt date" : "Due date"} · ${request.label}`;

type Dialog = { kind: "request" } | { kind: "approve" | "reject"; request: DateFixRequest } | { kind: "loss" };

/** Late installments, the gift hold and the two-person date fix (doc 09, 2026-12-27). */
export function LatePaymentsPanel() {
  const query = useLatePayments();
  const action = useLatePaymentAction();
  const canRequest = useOperation("vip.datefix.request");
  const canApprove = useOperation("vip.datefix.approve");
  const canReview = useOperation("vip.latepay.review");
  const { confirmRun, dialog: confirmation } = useConfirmRun();
  const [openId, setOpenId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const rows = query.data ?? [];
  const row = rows.find((item) => item.membershipId === openId);

  const recheck = (target: LatePaymentRow) => confirmRun({
    title: "Recheck The Late Payments?", description: "The hold is removed only if the payments are now within the limit.",
    confirmText: "Recheck", tone: "success", successTitle: "Hold removed.", errorTitle: "Still on hold",
    action: () => action.mutateAsync({ action: "recheck", membershipId: target.membershipId }),
  });

  const actions: (DetailAction & { key: string })[] = row ? [
    ...(canReview && row.review?.status === "held" ? [
      { key: "recheck", label: "Recheck", icon: RefreshCw, variant: "success" as const, onClick: () => recheck(row) },
      { key: "loss", label: "Confirm Loss", icon: Ban, variant: "destructive" as const, onClick: () => setDialog({ kind: "loss" }) },
    ] : []),
    ...(canRequest ? [{ key: "request", label: "Change Date", icon: CalendarCog, onClick: () => setDialog({ kind: "request" }) }] : []),
    ...(canApprove ? pendingFixes(row).flatMap((request) => [
      { key: `approve-${request.id}`, label: "Approve Date", icon: Check, variant: "success" as const, onClick: () => setDialog({ kind: "approve", request }) },
      { key: `reject-${request.id}`, label: "Reject Date", icon: XCircle, variant: "destructive" as const, onClick: () => setDialog({ kind: "reject", request }) },
    ]) : []),
  ] : [];

  const sections: DetailSection[] = row ? [
    {
      title: "Summary",
      rows: [
        { label: "Late payments", value: `${row.late.count} (limit 3)` },
        { label: "Days late in total", value: `${row.late.days} (limit 90)` },
        ...(row.review ? [{ label: "Last review", value: `${reviewStatus(row).label} on ${formatDate(row.review.date)}` }] : []),
        ...(row.review?.reason ? [{ label: "Written reason", value: row.review.reason }] : []),
        ...(row.late.noDueDate.length ? [{ label: "Warning: not counted, no due date", value: row.late.noDueDate.join(", ") }] : []),
      ],
    },
    ...(row.late.lines.length ? [{
      title: "Late Installments",
      rows: row.late.lines.map((line) => ({ label: `${line.label} · due ${formatDate(line.dueDate)}`, value: `${line.settledDate ? `Paid ${formatDate(line.settledDate)}` : "Not yet paid"}, ${line.days} days late` })),
    }] : []),
    ...row.requests.map((request) => ({
      title: `Date Fix · ${fixTitle(request)}`,
      rows: [
        { label: "Status", value: request.status === "pending" ? "Waiting for approval" : request.status === "approved" ? "Approved" : "Rejected" },
        { label: "Old date", value: request.from ? formatDate(request.from) : "No date" },
        { label: "New date", value: formatDate(request.to) },
        { label: "Reason", value: request.reason },
        { label: "Proof", value: request.proofReference },
        ...(request.effect ? [{ label: "Now", value: sideText(request.effect.before) }, { label: "After approval", value: sideText(request.effect.after) }] : []),
        ...(request.decision?.note ? [{ label: "Decision note", value: request.decision.note }] : []),
      ],
    })),
  ] : [];

  return (
    <QueryState isLoading={query.isLoading} error={query.error}>
      <DataTable data={rows} columns={columns} getRowId={(item) => item.membershipId} caption="Late Payments" emptyText="No late payments."
        onRowOpen={(item) => setOpenId(item.membershipId)} getRowLabel={(item) => `Open late payments of ${item.customerName}`} />
      <RecordDetailsSheet open={row !== undefined} onClose={() => setOpenId(null)} title={row?.customerName ?? "Late Payments"} subtitle={row?.cardId ?? undefined}
        badge={row ? <StatusBadge status={reviewStatus(row).status} label={reviewStatus(row).label} /> : undefined}
        sections={sections} footer={actions.length ? <DetailActions actions={actions} /> : undefined} />
      {row && dialog ? <LateDialog dialog={dialog} row={row} pending={action.isPending} submit={action.mutateAsync} onClose={() => setDialog(null)} /> : null}
      {confirmation}
    </QueryState>
  );
}

function LateDialog({ dialog, row, pending, submit, onClose }: {
  dialog: Dialog; row: LatePaymentRow; pending: boolean; submit: (input: LatePaymentAction) => Promise<unknown>; onClose: () => void;
}) {
  const [kind, setKind] = useState<DateFixKind>("payment_date");
  const [target, setTarget] = useState("");
  const [newDate, setNewDate] = useState("");
  const [reason, setReason] = useState("");
  const [proof, setProof] = useState("");
  const [error, setError] = useState<string>();
  const titles = { request: "Request Date Fix", approve: "Approve Date Fix", reject: "Reject Date Fix", loss: "Confirm Loss Of Gifts" };
  const options = kind === "payment_date"
    ? row.receipts.map((item) => ({ value: item.id, label: `${item.label} · ${formatDate(item.paidDate)} · ${formatPeso(item.amountCentavos)}` }))
    : row.dueDates.map((item) => ({ value: String(item.seq), label: `${item.label} · ${item.dueDate ? formatDate(item.dueDate) : "no date"}` }));

  const save = async () => {
    try {
      if (dialog.kind === "request") await submit({ action: "request-fix", membershipId: row.membershipId, kind, target, newDate, reason, proofReference: proof });
      else if (dialog.kind === "loss") await submit({ action: "confirm-loss", membershipId: row.membershipId, reason });
      else await submit({ action: "decide-fix", requestId: dialog.request.id, approved: dialog.kind === "approve", note: reason });
      toast.success(dialog.kind === "request" ? "Date fix sent for approval." : "Saved.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save.");
    }
  };

  return (
    <FormDialog open title={titles[dialog.kind]} submitText={dialog.kind === "request" ? "Send For Approval" : titles[dialog.kind]}
      submitVariant={dialog.kind === "approve" ? "success" : dialog.kind === "request" ? "default" : "destructive"} pending={pending} error={error} onClose={onClose} onSubmit={() => void save()}>
      {dialog.kind === "request" ? (
        <>
          <SelectField label="What Is Wrong" required value={kind} options={[{ value: "payment_date", label: "Receipt date" }, { value: "due_date", label: "Due date" }]}
            onChange={(value) => { setKind(value === "due_date" ? "due_date" : "payment_date"); setTarget(""); }} />
          <SelectField label={kind === "payment_date" ? "Receipt" : "Scheduled Payment"} required value={target} options={options} onChange={setTarget} />
          <StandardDateField label="Correct Date" required value={newDate} onChange={setNewDate} />
          <TextAreaField placeholder="How do you know the date is wrong?" label="Reason" required value={reason} onChange={setReason} />
          <TextField placeholder="Folder or file holding the proof" label="Where The Proof Is Kept" required value={proof} onChange={setProof} />
        </>
      ) : null}
      {dialog.kind === "approve" && dialog.request.effect ? (
        <>
          <InfoNote>{`Now: ${sideText(dialog.request.effect.before)}`}</InfoNote>
          <InfoNote>{`After approval: ${sideText(dialog.request.effect.after)}`}</InfoNote>
        </>
      ) : null}
      {dialog.kind === "approve" || dialog.kind === "reject" ? <TextAreaField placeholder="Why is this approved or rejected?" label="Note" required={dialog.kind === "reject"} value={reason} onChange={setReason} /> : null}
      {dialog.kind === "loss" ? <TextAreaField placeholder="Why does the member lose the gift?" label="Written Reason" required value={reason} onChange={setReason} /> : null}
    </FormDialog>
  );
}
