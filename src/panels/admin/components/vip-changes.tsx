"use client";

import { useEffect, useState } from "react";
import { CalendarPlus, Check, Download, XCircle } from "lucide-react";
import { toast } from "sonner";
import { useOperation, useUploadNotice, useVipProducts, useVipRequestAction, useVipRequests } from "@/data/business-queries";
import type { MembershipView } from "@/data/contracts/membership-repository";
import type { ExtraYearsPreviewRow, VipRequestRow } from "@/data/contracts/vip-requests";
import type { PointsLedger } from "@/modules/stay-points/types";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { DetailActions, type DetailAction } from "@/shared/components/modern/detail-actions";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { QueryState } from "@/shared/components/modern/query-state";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { FilePicker } from "@/shared/forms/modern/file-picker";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/shared/forms/modern";
import { EMPTY } from "@/shared/lib/empty-value";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/shared/lib/file-data";
import { formatDate } from "@/shared/lib/format-date";
import { cn } from "@/shared/lib/utils";
import { Button, buttonVariants } from "@/shared/ui/button";
import { YearsPreview } from "./years-preview";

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
  const upload = useUploadNotice();
  const look = useVipRequestAction();
  const action = useVipRequestAction();
  const [off, setOff] = useState<string[]>([]);
  const [years, setYears] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [notice, setNotice] = useState("");
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<{ key: string; rows: ExtraYearsPreviewRow[] } | null>(null);
  const [error, setError] = useState<string>();
  const codes = (products.data ?? []).map((product) => product.code).filter((code) => !off.includes(code));
  const complete = Boolean(notice && Number(years) && (membership || codes.length));
  const key = JSON.stringify([years, notice, membership?.id ?? codes]);
  // Only the preview of what is on screen counts; a late answer for older inputs is dropped.
  const rows = complete && preview?.key === key ? preview.rows : null;
  const ready = rows?.filter((row) => !row.skipped) ?? [];
  const lookUp = look.mutateAsync;

  useEffect(() => {
    if (!complete) return;
    let live = true;
    lookUp({ action: "preview-years", years: Number(years), notice, productCodes: membership ? [] : codes, membershipId: membership?.id ?? null })
      .then((result) => { if (live) { setPreview({ key, rows: result.preview }); setError(undefined); } })
      .catch((failure) => { if (live) setError(messageOf(failure)); });
    return () => { live = false; };
    // The key holds every input of the preview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, complete, lookUp]);

  const chooseFile = async (next: File) => {
    const problem = !["application/pdf", "image/jpeg", "image/png"].includes(next.type) ? "Choose a PDF, JPG or PNG file."
      : next.size === 0 ? "The selected file is empty."
      : next.size > MAX_UPLOAD_BYTES ? `Choose a file up to ${MAX_UPLOAD_LABEL}.` : undefined;
    if (problem) return setError(problem);
    setError(undefined);
    setFile(next);
    setNotice("");
    try {
      setNotice((await upload.mutateAsync({ file: next })).noticeId);
    } catch (failure) {
      setFile(null);
      setError(messageOf(failure));
    }
  };

  const submit = async () => {
    if (!ready.length) return setError(rows ? "None of these cards can take this notice." : "Choose a card level, enter the years and upload the signed notice first.");
    try {
      const result = await action.mutateAsync({ action: "request-years", years: Number(years), notice, reason, membershipIds: ready.map((row) => row.membershipId) });
      toast.success(`${result.done} card(s) sent for approval.`);
      onClose();
    } catch (failure) {
      setError(messageOf(failure));
    }
  };

  return (
    <FormDialog open size="xl" title="Add Extra Card Years" description={`${membership ? `${membership.customerName}. ` : ""}Adds validity time only. No extra gift points.`}
      submitText="Request Approval" pending={action.isPending || upload.isPending} error={error} scrollBody onClose={onClose} onSubmit={() => void submit()}>
      <div className="tw:grid tw:gap-6 tw:md:grid-cols-[18rem_minmax(0,1fr)]">
        <section aria-label="Details" className="tw:flex tw:min-w-0 tw:flex-col tw:gap-4 tw:md:border-r tw:md:border-border tw:md:pr-6">
          {membership ? null : (
            <fieldset className="tw:m-0 tw:border-0 tw:p-0">
              <legend className="tw:mb-2 tw:p-0 tw:text-sm tw:font-medium">Card Levels</legend>
              <div className="tw:grid tw:grid-cols-3 tw:gap-2">
                {(products.data ?? []).map((product) => {
                  const on = !off.includes(product.code);
                  return (
                    <Button key={product.code} type="button" variant="outline" aria-pressed={on} className={cn("tw:min-h-11 tw:px-1", !on && "tw:bg-card tw:text-muted-foreground")}
                      onClick={() => setOff((current) => (on ? [...current, product.code] : current.filter((code) => code !== product.code)))}>
                      {on ? <Check aria-hidden="true" /> : null}{product.name.replace(/ VIP$/, "")}
                    </Button>
                  );
                })}
              </div>
            </fieldset>
          )}
          {membership ? null : <hr className="tw:m-0 tw:h-px tw:shrink-0 tw:border-0 tw:bg-border" />}
          <TextField label="Extra Years" required placeholder="Example: 1" value={years} onChange={setYears} />
          <hr className="tw:m-0 tw:h-px tw:shrink-0 tw:border-0 tw:bg-border" />
          <FilePicker variant="field" label="Signed Notice (Required)" fileName={file?.name} accept="application/pdf,image/jpeg,image/png"
              hint={`PDF, JPG or PNG, up to ${MAX_UPLOAD_LABEL}`} disabled={action.isPending || upload.isPending}
              onSelect={(next) => void chooseFile(next)} onClear={() => { setFile(null); setNotice(""); setError(undefined); }} />
          <hr className="tw:m-0 tw:h-px tw:shrink-0 tw:border-0 tw:bg-border" />
          <TextAreaField placeholder="Why are extra years given?" label="Reason" required value={reason} onChange={setReason} />
        </section>
        <YearsPreview rows={rows} levels={(products.data ?? []).map((product) => product.name)}
          emptyText={complete ? "Loading the preview…" : !membership && !codes.length ? "Choose a card level to see the cards." : "Enter the years and upload the signed notice to see the cards."} />
      </div>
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
      <TextField placeholder="ID type and number you checked" label="ID Checked" required value={idCheck} onChange={setIdCheck} />
      <CheckboxField label="I checked that the ID matches the cardholder." checked={checked} onChange={setChecked} />
      <TextAreaField placeholder="Why is the contact changing?" label="Reason" required value={reason} onChange={setReason} />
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
      <TextField placeholder="500" label="Points" required value={points} onChange={setPoints} />
      <TextAreaField placeholder="Why are points added or taken away?" label="Reason" required value={reason} onChange={setReason} />
      <TextField placeholder="Document number that supports this" label="Supporting Document" required value={reference} onChange={setReference} />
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
      <TextField placeholder="Signed Upgrade Agreement number" label="Upgrade Agreement" required value={agreement} onChange={setAgreement} />
      <TextAreaField placeholder="Which upgrade are these points for?" label="Reason" required value={reason} onChange={setReason} />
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
          {canApprove && waitingYears.length > 1 ? <Button type="button" variant="success" onClick={() => open(true, waitingYears.map((item) => item.id))}>{`Approve All (${waitingYears.length})`}</Button> : null}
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
          { label: row.kind === "extra_years" ? "Signed notice" : row.kind === "contact_change" ? "ID checked" : row.kind === "upgrade_credit" ? "Upgrade Agreement" : "Supporting document", value: row.noticeId
            ? <span className="tw:flex tw:flex-wrap tw:items-center tw:gap-2"><span className="tw:wrap-anywhere">{row.reference}</span><a href={`/api/v1/memberships/requests/notice/${row.noticeId}`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>View File</a></span>
            : row.reference },
          { label: "Decision note", value: row.decisionNote },
        ] }] : []}
        footer={actions.length ? <DetailActions actions={actions} /> : undefined} />
      {decision ? (
        <FormDialog open title={decision.approved ? "Approve Request" : "Reject Request"} description={decision.ids.length > 1 ? `${decision.ids.length} requests` : undefined}
          submitText={decision.approved ? "Approve" : "Reject"} submitVariant={decision.approved ? "success" : "destructive"} pending={action.isPending} error={error} onClose={() => setDecision(null)} onSubmit={() => void save()}>
          <TextAreaField placeholder="Why is this approved or rejected?" label="Note" required={!decision.approved} value={note} onChange={setNote} />
        </FormDialog>
      ) : null}
    </QueryState>
  );
}
