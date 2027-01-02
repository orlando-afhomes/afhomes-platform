"use client";

import { useState } from "react";
import { Ban, Check, CircleX, Clock, ReceiptText, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { useMemberReceipts, useOperation, useStayPointsAction } from "@/data/business-queries";
import { useAccessSnapshot } from "@/data/access-snapshot";
import type { StayPointsAction } from "@/data/contracts/stay-points";
import type { ReceiptDeclineReason } from "@/modules/customer-portal/receipts";
import type { MemberReceipt } from "@/modules/customer-portal/types";
import { AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { DetailActions, type DetailAction } from "@/shared/components/modern/detail-actions";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { ImagePreview } from "@/shared/components/modern/image-preview";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { Money } from "@/shared/components/modern/money";
import { QueryState } from "@/shared/components/modern/query-state";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { RowActionsMenu, type RowActionItem } from "@/shared/components/modern/row-menu";
import { StatusBadge, ToneBadge } from "@/shared/components/modern/status-badge";
import { SelectField } from "@/shared/forms/modern";
import { manilaDateOf } from "@/shared/lib/dates";
import { EMPTY } from "@/shared/lib/empty-value";
import { formatDate } from "@/shared/lib/format-date";
import { formatPeso } from "@/shared/lib/money";
import { BillDialog } from "../components/points-dialog";
import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";

/** The three reasons the member's app can show in English and Filipino. */
const DECLINE_LABELS: Record<ReceiptDeclineReason, string> = {
  not_found: "Receipt not found",
  duplicate: "Already recorded",
  not_eligible: "Does not count toward points",
};
const DECLINE_OPTIONS = (Object.keys(DECLINE_LABELS) as ReceiptDeclineReason[]).map((value) => ({ value, label: DECLINE_LABELS[value] }));

const STATUS: Record<MemberReceipt["status"], { status: string; label: string }> = {
  sent: { status: "pending", label: "Waiting" },
  saved: { status: "approved", label: "Saved as Bill" },
  declined: { status: "declined", label: "Declined" },
};
const ReceiptStatus = ({ receipt }: { receipt: MemberReceipt }) => <StatusBadge {...STATUS[receipt.status]} />;

/** The sent time is stored in UTC; staff read the Philippine date. */
const sentOn = (receipt: MemberReceipt) => formatDate(manilaDateOf(receipt.sentAt));

const receiptColumns: ColumnDef<MemberReceipt, unknown>[] = [
  { id: "member", header: "Member", cell: ({ row }) => (
    <span className="tw:flex tw:flex-col"><span className="tw:font-semibold">{row.original.customerName}</span><small className="tw:font-mono tw:text-muted-foreground">{row.original.vipNumber ?? EMPTY}</small></span>
  ) },
  { id: "receipt", header: "Receipt", cell: ({ row }) => (
    <span className="tw:flex tw:flex-col"><span className="tw:font-semibold">{row.original.receiptNumber}</span><small className="tw:text-muted-foreground">{row.original.venueName ?? EMPTY}</small></span>
  ) },
  { id: "date", header: "Bill Date", cell: ({ row }) => formatDate(row.original.date) },
  { id: "amount", header: "Amount", cell: ({ row }) => <Money value={row.original.grossCentavos} /> },
  { id: "status", header: "Status", cell: ({ row }) => {
    const receipt = row.original;
    return (
      <span className="tw:flex tw:flex-col tw:items-start tw:gap-1">
        <ReceiptStatus receipt={receipt} />
        {receipt.numberUsed ? <ToneBadge tone="danger" icon={TriangleAlert}>Number already used</ToneBadge> : null}
        {receipt.similarBill ? <ToneBadge tone="orange" icon={TriangleAlert}>Similar bill</ToneBadge> : null}
        <small className="tw:text-muted-foreground">Sent {sentOn(receipt)}</small>
      </span>
    );
  } },
];

/** Receipts that members of every card sent from their app. They count for nothing until staff save them as a bill. */
export function MemberReceiptsPanel() {
  const receipts = useMemberReceipts();
  const isRowUnread = useUnreadRows<MemberReceipt>("member-receipt");
  const action = useStayPointsAction();
  const access = useAccessSnapshot();
  const canSave = useOperation("stay-points.enter") && access.can("stay-points", "create");
  const canDecline = useOperation("stay-points.approve");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ kind: "save" | "decline"; receipt: MemberReceipt } | null>(null);

  const list = receipts.data ?? [];
  const countOf = (status: MemberReceipt["status"]) => list.filter((item) => item.status === status).length.toLocaleString("en-PH");
  const open = (kind: "save" | "decline", receipt: MemberReceipt) => { setDetailId(null); setDialog({ kind, receipt }); };
  const receiptActions = (receipt: MemberReceipt): (RowActionItem & { variant?: DetailAction["variant"]; next?: boolean })[] => receipt.status !== "sent" ? [] : [
    ...(canSave ? [{ key: "save", label: "Save Bill", description: receipt.numberUsed ? "Number already used" : undefined, icon: Check, variant: "success" as const, next: true, disabled: receipt.numberUsed, onClick: () => open("save", receipt) }] : []),
    ...(canDecline ? [{ key: "decline", label: "Decline Receipt", icon: Ban, tone: "danger" as const, variant: "destructive" as const, onClick: () => open("decline", receipt) }] : []),
  ];
  const receipt = detailId ? list.find((item) => item.id === detailId) : undefined;

  return (
    <QueryState isLoading={receipts.isLoading} error={receipts.error}>
      <AdminStatGrid columns={3}>
        <AdminStatCard label="Waiting" value={countOf("sent")} icon={Clock} tone="accent" />
        <AdminStatCard label="Saved as Bill" value={countOf("saved")} icon={ReceiptText} tone="success" />
        <AdminStatCard label="Declined" value={countOf("declined")} icon={CircleX} tone="info" />
      </AdminStatGrid>
      <InfoNote>Members send these from their app. A receipt counts for nothing until it is saved as a bill and the bill is approved.</InfoNote>
      <DataTable data={list} columns={receiptColumns} getRowId={(row) => row.id} isRowUnread={isRowUnread} emptyText="No receipts from members yet." caption="Member Receipts"
        onRowOpen={(row) => setDetailId(row.id)} getRowLabel={(row) => `Open receipt ${row.receiptNumber} of ${row.customerName}`}
        rowActions={(row) => {
          const actions = receiptActions(row);
          return actions.length ? <RowActionsMenu itemName={`receipt ${row.receiptNumber}`} extraItems={actions} /> : undefined;
        }} />
      {receipt ? <ReadOpenedRecord type="member-receipt" id={receipt.id} /> : null}
      <RecordDetailsSheet
        open={receipt !== undefined}
        onClose={() => setDetailId(null)}
        title={receipt ? `Receipt ${receipt.receiptNumber}` : "Receipt"}
        subtitle={receipt?.customerName}
        badge={receipt ? <ReceiptStatus receipt={receipt} /> : undefined}
        sections={receipt ? [
          ...(receipt.numberUsed || receipt.similarBill ? [{ title: "Check First", tone: "warning" as const, icon: <TriangleAlert />, content: <ReceiptWarnings receipt={receipt} /> }] : []),
          {
            title: "Receipt",
            rows: [
              { label: "Receipt number", value: receipt.receiptNumber },
              { label: "Place", value: receipt.venueName },
              { label: "Bill date", value: formatDate(receipt.date) },
              { label: "Total bill amount", value: <Money value={receipt.grossCentavos} /> },
              { label: "Photo from the member", value: receipt.photoUrl ? <ImagePreview src={receipt.photoUrl} contentType="image/webp" label={`Receipt ${receipt.receiptNumber}`} /> : "None sent" },
            ],
          },
          {
            title: "Member",
            rows: [
              { label: "Name", value: receipt.customerName },
              { label: "Card number", value: receipt.vipNumber },
              { label: "Sent on", value: sentOn(receipt) },
              ...(receipt.declineReason ? [{ label: "Reason the member sees", value: DECLINE_LABELS[receipt.declineReason] }] : []),
            ],
          },
        ] : []}
        // The reason a button is off is written under Check First, so the button keeps its short name here.
        footer={receipt ? <DetailActions actions={receiptActions(receipt).map((item) => (item.key === "save" ? { ...item, label: "Save Bill" } : item))} /> : undefined}
      />
      {dialog?.kind === "save" ? <BillDialog receipt={dialog.receipt} membershipId={dialog.receipt.membershipId} onClose={() => setDialog(null)}
        selectedHolder={{ holderName: dialog.receipt.customerName, vipNumber: dialog.receipt.vipNumber ?? "", holder: "primary" }} /> : null}
      {dialog?.kind === "decline" ? <DeclineReceiptDialog receipt={dialog.receipt} pending={action.isPending} submit={action.mutateAsync} onClose={() => setDialog(null)} /> : null}
    </QueryState>
  );
}

/** Says what is the same, so staff know what to compare with the paper. */
function similarText({ number, grossCentavos, otherCard }: NonNullable<MemberReceipt["similarBill"]>) {
  const bill = `Bill ${number ? `${number} ` : ""}of ${formatPeso(grossCentavos)}`;
  return otherCard
    ? `${bill} on another card has the same number and day. One paper receipt counts on one card only.`
    : `${bill} on this card is from the same place and day. Make sure this is not the same purchase. The member may have typed the amount after the discount.`;
}

function ReceiptWarnings({ receipt }: { receipt: MemberReceipt }) {
  return (
    <div className="tw:flex tw:flex-col tw:gap-2">
      {receipt.numberUsed ? <InfoNote tone="danger" title="Number already used">This receipt number is already on a bill or payment, so it cannot be saved as a bill again.</InfoNote> : null}
      {receipt.similarBill ? <InfoNote tone="warning" title="Similar bill">{similarText(receipt.similarBill)}</InfoNote> : null}
    </div>
  );
}

function DeclineReceiptDialog({ receipt, pending, submit, onClose }: {
  receipt: MemberReceipt; pending: boolean; submit: (input: StayPointsAction) => Promise<unknown>; onClose: () => void;
}) {
  // A number that is already on a bill has only one honest reason, so it is picked first; staff can still change it.
  const [reason, setReason] = useState<ReceiptDeclineReason | "">(receipt.numberUsed ? "duplicate" : "");
  const [error, setError] = useState<string>();
  const save = async () => {
    if (!reason) return setError("Choose a reason.");
    try {
      await submit({ action: "decline-receipt", receiptId: receipt.id, reason });
      toast.success("Receipt declined.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not decline the receipt.");
    }
  };
  return (
    <FormDialog open title="Decline Receipt" description={`Receipt ${receipt.receiptNumber} of ${receipt.customerName}`} submitText="Decline Receipt" submitVariant="destructive"
      pending={pending} error={error} onClose={onClose} onSubmit={() => void save()}>
      <SelectField label="Reason" required value={reason} options={DECLINE_OPTIONS} onChange={(value) => { setReason(value); setError(undefined); }} />
      <InfoNote>The member sees this reason in the app.</InfoNote>
    </FormDialog>
  );
}
