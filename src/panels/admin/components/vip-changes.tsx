"use client";

import { useState } from "react";
import { CalendarPlus, Check, Download, XCircle } from "lucide-react";
import { toast } from "sonner";
import { useOperation, useVipProducts, useVipRequestAction, useVipRequests } from "@/data/business-queries";
import type { MembershipView } from "@/data/contracts/membership-repository";
import type { ExtraYearsPreviewRow, VipRequestRow } from "@/data/contracts/vip-requests";
import type { PointsLedger } from "@/modules/stay-points/types";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { DetailActions, type DetailAction } from "@/shared/components/modern/detail-actions";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { QueryState } from "@/shared/components/modern/query-state";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/shared/forms/modern";
import { EMPTY } from "@/shared/lib/empty-value";
import { formatDate } from "@/shared/lib/format-date";
import { Button } from "@/shared/ui/button";

const messageOf = (failure: unknown) => (failure instanceof Error ? failure.message : "Could not save.");
const KIND_LABEL: Record<VipRequestRow["kind"], string> = { extra_years: "Extra Years", points_correction: "Points Correction", contact_change: "Contact Change", upgrade_credit: "Upgrade Points" };
const STATUS_LABEL: Record<VipRequestRow["status"], string> = { pending: "Waiting For Approval", approved: "Approved", rejected: "Rejected" };
const shown = (row: VipRequestRow, value: string) => (!value ? EMPTY : row.kind === "extra_years" ? formatDate(value) : value);

/** Extra card years for one card (from its row) or for every card of the chosen levels (2026-12-27). */
export function ExtraYearsButton() {
  const allowed = useOperation("vip.change.request");
  const [open, setOpen] = useState(false);
  if (!allowed) return null;
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}><CalendarPlus aria-hidden="true" />Extra Years</Button>
      {open ? <ExtraYearsDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function ExtraYearsDialog({ membership, onClose }: { membership?: MembershipView; onClose: () => void }) {
  const products = useVipProducts();
  const action = useVipRequestAction();
  const [codes, setCodes] = useState<string[]>([]);
  const [years, setYears] = useState("");
  const [notice, setNotice] = useState("");
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<ExtraYearsPreviewRow[] | null>(null);
  const [error, setError] = useState<string>();
  const ready = preview?.filter((row) => !row.skipped) ?? [];
  const change = <T,>(set: (value: T) => void) => (value: T) => { set(value); setPreview(null); setError(undefined); };

  const submit = async () => {
    try {
      if (!preview) {
        const result = await action.mutateAsync({ action: "preview-years", years: Number(years), notice, productCodes: codes, membershipId: membership?.id ?? null });
        setPreview(result.preview);
        setError(undefined);
        return;
      }
      const result = await action.mutateAsync({ action: "request-years", years: Number(years), notice, reason, membershipIds: ready.map((row) => row.membershipId) });
      toast.success(`${result.done} card(s) sent for approval.`);
      onClose();
    } catch (failure) {
      setError(messageOf(failure));
    }
  };

  return (
    <FormDialog open title="Add Extra Card Years" description={membership ? membership.customerName : "All cards of the chosen levels. No extra gift points are added."}
      submitText={preview ? "Send For Approval" : "Preview"} pending={action.isPending} error={error} scrollBody onClose={onClose} onSubmit={() => void submit()}>
      {membership ? null : (products.data ?? []).map((product) => (
        <CheckboxField key={product.code} label={product.name} checked={codes.includes(product.code)}
          onChange={change((checked: boolean) => setCodes((current) => (checked ? [...current, product.code] : current.filter((code) => code !== product.code))))} />
      ))}
      <TextField label="Extra Years" required placeholder="Example: 1" value={years} onChange={change(setYears)} />
      <TextField label="Signed Notice" required value={notice} onChange={change(setNotice)} />
      <TextAreaField label="Reason" required value={reason} onChange={setReason} />
      {preview ? (
        <>
          <InfoNote>{`${ready.length} card(s) will change, ${preview.length - ready.length} skipped.`}</InfoNote>
          <ul className="tw:m-0 tw:flex tw:list-none tw:flex-col tw:gap-1 tw:p-0 tw:text-sm">
            {preview.map((row) => (
              <li key={row.membershipId}>
                <span className="tw:font-semibold">{row.customerName}</span> · {row.level}: {row.skipped ?? (row.from ? `${formatDate(row.from)} to ${formatDate(row.to)}` : "added when the card is claimed")}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </FormDialog>
  );
}

/** A new mobile number or email, after an ID check; a second person approves it. */
export function ContactDialog({ membership, onClose }: { membership: MembershipView; onClose: () => void }) {
  const action = useVipRequestAction();
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [idCheck, setIdCheck] = useState("");
  const [checked, setChecked] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const submit = async () => {
    try {
      if (!checked) throw new Error("Check the holder's ID first.");
      await action.mutateAsync({ action: "request-contact", membershipId: membership.id, mobile, email, idCheck, reason });
      toast.success("Contact change sent for approval.");
      onClose();
    } catch (failure) {
      setError(messageOf(failure));
    }
  };
  return (
    <FormDialog open title="Change Contact" description={`${membership.customerName}. Fill in only what changes.`} submitText="Send For Approval" pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void submit()}>
      <TextField label="New Mobile Number" value={mobile} onChange={setMobile} />
      <TextField label="New Email" value={email} onChange={setEmail} />
      <TextField label="ID Checked" required value={idCheck} onChange={setIdCheck} />
      <CheckboxField label="I checked that the ID matches the cardholder." checked={checked} onChange={setChecked} />
      <TextAreaField label="Reason" required value={reason} onChange={setReason} />
    </FormDialog>
  );
}

/** Adds or takes away points of a gift already given; a second person approves it. */
export function PointsDialog({ membershipId, ledger, onClose }: { membershipId: string; ledger: PointsLedger; onClose: () => void }) {
  const action = useVipRequestAction();
  const gifts = ledger.entries.filter((entry) => entry.type === "release" || entry.type === "waiver_release");
  const options = gifts.map((entry) => ({ value: `${entry.tranche}:${entry.bucket}`, label: `Year ${entry.tranche} · ${entry.bucket === "weekday" ? "Weekday" : "Weekend"}` }));
  const [gift, setGift] = useState("");
  const [direction, setDirection] = useState("add");
  const [points, setPoints] = useState("");
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string>();
  const submit = async () => {
    try {
      const [tranche, bucket] = gift.split(":");
      const amount = Number(points);
      if (!tranche) throw new Error("Choose a yearly gift.");
      if (!Number.isInteger(amount) || amount <= 0) throw new Error("Enter a whole number of points.");
      await action.mutateAsync({ action: "request-points", membershipId, tranche: Number(tranche), bucket: bucket === "weekend" ? "weekend" : "weekday", points: direction === "add" ? amount : -amount, reason, reference });
      toast.success("Points correction sent for approval.");
      onClose();
    } catch (failure) {
      setError(messageOf(failure));
    }
  };
  return (
    <FormDialog open title="Correct Points" description="The balance cannot go below zero." submitText="Send For Approval" pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void submit()}>
      <SelectField label="Yearly Gift" required value={gift} options={options} onChange={setGift} />
      <SelectField label="Correction" required value={direction} options={[{ value: "add", label: "Add points" }, { value: "remove", label: "Take away points" }]} onChange={setDirection} />
      <TextField label="Points" required value={points} onChange={setPoints} />
      <TextAreaField label="Reason" required value={reason} onChange={setReason} />
      <TextField label="Supporting Document" required value={reference} onChange={setReference} />
    </FormDialog>
  );
}

/** The points written in the signed Upgrade Agreement, given once to the new card after a second approval. */
export function UpgradeDialog({ membership, onClose }: { membership: MembershipView; onClose: () => void }) {
  const action = useVipRequestAction();
  const [weekday, setWeekday] = useState("0");
  const [weekend, setWeekend] = useState("0");
  const [agreement, setAgreement] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const submit = async () => {
    try {
      await action.mutateAsync({ action: "request-upgrade", membershipId: membership.id, weekday: Number(weekday), weekend: Number(weekend), agreement, reason });
      toast.success("Upgrade points sent for approval.");
      onClose();
    } catch (failure) {
      setError(messageOf(failure));
    }
  };
  return (
    <FormDialog open title="Upgrade Points" description={`${membership.customerName}. Enter only what the signed Upgrade Agreement says.`} submitText="Send For Approval" pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void submit()}>
      <TextField label="Weekday Points" required placeholder="0" value={weekday} onChange={setWeekday} />
      <TextField label="Weekend Points" required placeholder="0" value={weekend} onChange={setWeekend} />
      <TextField label="Upgrade Agreement" required value={agreement} onChange={setAgreement} />
      <TextAreaField label="Reason" required value={reason} onChange={setReason} />
    </FormDialog>
  );
}

const columns: ColumnDef<VipRequestRow, unknown>[] = [
  { id: "name", header: "Cardholder", cell: ({ row }) => <span className="tw:font-semibold">{row.original.customerName}</span> },
  { id: "kind", header: "Request", cell: ({ row }) => KIND_LABEL[row.original.kind] },
  { id: "change", header: "Change", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row }) => row.original.change },
  { id: "asked", header: "Asked On", meta: { className: "tw:hidden tw:lg:table-cell" }, cell: ({ row }) => formatDate(row.original.createdAt) },
  { id: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} label={STATUS_LABEL[row.original.status]} /> },
];

/** A leading =, +, - or @ would run as a formula in a spreadsheet. */
const csvCell = (value: string) => `"${(/^[=+\-@\t]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;

/** The old and new end dates of approved extra years, for sending the notice to members. */
function downloadNoticeList(rows: VipRequestRow[]) {
  const lines = [["name", "vip_number", "old_end_date", "new_end_date", "notice"], ...rows.map((row) => [row.customerName, row.vipNumber, row.from, row.to, row.reference])];
  const url = URL.createObjectURL(new Blob([lines.map((line) => line.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "extra-years-notice-list.csv";
  link.click();
  URL.revokeObjectURL(url);
}

/** Every extra years, points and contact request, with its second-person decision. */
export function VipRequestsPanel() {
  const query = useVipRequests();
  const action = useVipRequestAction();
  const canApprove = useOperation("vip.change.approve");
  const [openId, setOpenId] = useState<string | null>(null);
  const [decision, setDecision] = useState<{ approved: boolean; ids: string[] } | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const rows = query.data?.items ?? [];
  const row = rows.find((item) => item.id === openId);
  const waitingYears = rows.filter((item) => item.kind === "extra_years" && item.status === "pending");
  const approvedYears = rows.filter((item) => item.kind === "extra_years" && item.status === "approved");

  const open = (approved: boolean, ids: string[]) => { setNote(""); setError(undefined); setDecision({ approved, ids }); };
  const actions: (DetailAction & { key: string })[] = row && canApprove && row.status === "pending" ? [
    { key: "approve", label: "Approve", icon: Check, variant: "success" as const, onClick: () => open(true, [row.id]) },
    { key: "reject", label: "Reject", icon: XCircle, variant: "destructive" as const, onClick: () => open(false, [row.id]) },
  ] : [];

  const save = async () => {
    try {
      const result = await action.mutateAsync({ action: "decide", requestIds: decision!.ids, approved: decision!.approved, note });
      toast.success(`${result.done} request(s) ${decision!.approved ? "approved" : "rejected"}.`);
      setDecision(null);
    } catch (failure) {
      setError(messageOf(failure));
    }
  };

  return (
    <QueryState isLoading={query.isLoading} error={query.error}>
      {(canApprove && waitingYears.length > 1) || approvedYears.length ? (
        <div className="tw:flex tw:flex-wrap tw:gap-2">
          {canApprove && waitingYears.length > 1 ? <Button type="button" variant="success" onClick={() => open(true, waitingYears.map((item) => item.id))}>{`Approve All Extra Years (${waitingYears.length})`}</Button> : null}
          {approvedYears.length ? <Button type="button" variant="outline" onClick={() => downloadNoticeList(approvedYears)}><Download aria-hidden="true" />Notice List</Button> : null}
        </div>
      ) : null}
      <DataTable data={rows} columns={columns} getRowId={(item) => item.id} caption="VIP Requests" emptyText="No requests yet."
        onRowOpen={(item) => setOpenId(item.id)} getRowLabel={(item) => `Open ${KIND_LABEL[item.kind]} request of ${item.customerName}`} />
      <RecordDetailsSheet open={row !== undefined} onClose={() => setOpenId(null)} title={row?.customerName ?? "Request"} subtitle={row ? KIND_LABEL[row.kind] : undefined}
        badge={row ? <StatusBadge status={row.status} label={STATUS_LABEL[row.status]} /> : undefined}
        sections={row ? [{ rows: [
          { label: "VIP Number", value: <span className="tw:font-mono">{row.vipNumber}</span> },
          { label: "Change", value: row.change },
          ...(row.from || row.to ? [{ label: "From", value: shown(row, row.from) }, { label: "To", value: shown(row, row.to) }] : []),
          { label: "Reason", value: row.reason },
          { label: row.kind === "extra_years" ? "Signed notice" : row.kind === "contact_change" ? "ID checked" : row.kind === "upgrade_credit" ? "Upgrade Agreement" : "Supporting document", value: row.reference },
          { label: "Decision note", value: row.decisionNote },
        ] }] : []}
        footer={actions.length ? <DetailActions actions={actions} /> : undefined} />
      {decision ? (
        <FormDialog open title={decision.approved ? "Approve Request" : "Reject Request"} description={decision.ids.length > 1 ? `${decision.ids.length} requests` : undefined}
          submitText={decision.approved ? "Approve" : "Reject"} submitVariant={decision.approved ? "success" : "destructive"} pending={action.isPending} error={error} onClose={() => setDecision(null)} onSubmit={() => void save()}>
          <TextAreaField label="Note" required={!decision.approved} value={note} onChange={setNote} />
        </FormDialog>
      ) : null}
    </QueryState>
  );
}
