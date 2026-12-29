"use client";

import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PayrollCommand } from "@/server/services/payroll-input";
import type { LeaderPayrollView, PayrollRowView } from "@/data/contracts/leader-payroll";
import type { DetailSection } from "@/shared/components/modern/record-sheet";
import { FormDialog, ReasonDialog } from "@/shared/components/modern/form-dialog";
import { MoneyField, SelectField, StandardDateField, TextField } from "@/shared/forms/modern";
import { formatDate } from "@/shared/lib/format-date";
import { formatBasisPoints, formatPeso, parsePesoToCentavos } from "@/shared/lib/money";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/shared/lib/file-data";
import { PayrollSettingsDialog } from "../components/payroll-settings";
import { PeriodBadge, RateDialog, periodLabel, useAllowanceRates, type RateTarget } from "../components/rate-dialog";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { apiFetch } from "@/data/http/client";
import { useOperation } from "@/data/business-queries";
import { Money } from "@/shared/components/modern/money";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { QueryState } from "@/shared/components/modern/query-state";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { manilaToday } from "@/shared/lib/dates";
import { EMPTY } from "@/shared/lib/empty-value";
import { humanize } from "@/shared/lib/humanize";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { FilePicker } from "@/shared/forms/modern/file-picker";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { initialsOf } from "@/shared/forms/formatting/text";
import { Ban, CalendarDays, CalendarPlus, ChevronDown, Download, FileDown, FileSpreadsheet, FileText, HandCoins, Pencil, Percent, Printer, Scale, Settings2, TriangleAlert, Users, Wallet } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { RowActionsMenu, type RowActionItem } from "@/shared/components/modern/row-menu";

const path = "/commissions/payroll";
const formats = [["csv", "CSV"], ["xlsx", "XLSX"], ["pdf", "PDF"], ["print", "Print"]] as const;

/** Month-state pill: draft waits, closed is ready for approval, released is approved for payment. */
const PAYMENT_BADGE: Record<PayrollRowView["status"], string> = { Calculated: "submitted", Released: "approved", "Partially Paid": "pending", Paid: "paid" };
const EXPORT_ICONS = { csv: FileText, xlsx: FileSpreadsheet, pdf: FileDown, print: Printer } as const;

export function PayrollExports({ month, memberId, paymentId, scope, triggerClassName, triggerLabel = "Export" }: { month: string; memberId?: string; paymentId?: string; scope?: "allowances"; triggerClassName?: string; triggerLabel?: string }) {
  return <div role="group" aria-label={scope ? "Allowance report exports" : paymentId ? "Payment receipt exports" : memberId ? "Leader exports" : "Register exports"} className="tw:flex tw:flex-wrap tw:gap-2">
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" variant="outline" size="sm" className={triggerClassName} />}>
        <Download aria-hidden="true" /> {triggerLabel} <ChevronDown aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="tw:min-w-44">
        {(scope ? formats.slice(0, 2) : paymentId ? formats.slice(2) : formats).map(([format, label]) => {
          const params = new URLSearchParams({ month, format });
          if (memberId) params.set("memberId", memberId);
          if (paymentId) params.set("paymentId", paymentId);
          if (scope) params.set("scope", scope);
          const Icon = EXPORT_ICONS[format];
          return <DropdownMenuItem key={format} className="tw:min-h-11 tw:sm:min-h-8"
            render={<a href={`/api/v1${path}/export?${params}`} target={format === "print" ? "_blank" : undefined} rel={format === "print" ? "noopener noreferrer" : undefined} />}>
            <Icon aria-hidden="true" /> {label}
          </DropdownMenuItem>;
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;
}

type PaymentCommand = Extract<PayrollCommand, { action: "record-payment" }>;
type RowForm = { action: "withhold" | "request-early" | "record-payment" | "correct"; memberId?: string; advanceId?: string; limit?: number };
/** One row's action list, rendered by the row menu and the details footer. */
type LeaderAction = RowActionItem & { next?: boolean };
const methods = (["cash", "bank-transfer", "check", "other"] as const).map((value) => ({ value, label: humanize(value) }));
const correctionDirections = [
  { value: "deduct", label: "Deduct from the next open month" },
  { value: "add", label: "Add to the next open month" },
] as const;

function PaymentForm({ form, row, month, close, submit }: {
  form: RowForm; row: PayrollRowView; month: string; close: () => void; submit: (body: PayrollCommand) => Promise<unknown>;
}) {
  const [amount, setAmount] = useState("");
  const [paidOn, setPaidOn] = useState(manilaToday);
  const [method, setMethod] = useState<PaymentCommand["method"]>("cash");
  const [reference, setReference] = useState("");
  const [proof, setProof] = useState("");
  const [proofName, setProofName] = useState("");
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const record = form.action === "record-payment";
  const label = record ? "Record Payment" : "Request Early BA";
  async function chooseProof(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) return setError(`Choose a proof file up to ${MAX_UPLOAD_LABEL}.`);
    setError(undefined);
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const uploaded = await apiFetch<{ proofId: string; fileName: string }>(`${path}/evidence?${new URLSearchParams({ month, memberId: row.memberId })}`, { method: "POST", form: body });
      setProof(uploaded.proofId);
      setProofName(uploaded.fileName);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The proof could not be uploaded.");
    } finally {
      setUploading(false);
    }
  }
  async function save() {
    if (pending || uploading) return;
    const amountCentavos = parsePesoToCentavos(amount);
    if (!amountCentavos) return setError("Enter a positive amount in pesos.");
    if (form.limit !== undefined && amountCentavos > form.limit) return setError(`Enter ${formatPeso(form.limit)} or less.`);
    if (record && (!paidOn || !method || !reference.trim() || !proof.trim())) return setError("Enter the payment date, method, reference and proof.");
    setError(undefined);
    setPending(true);
    const period = { month, memberId: row.memberId, amountCentavos };
    try {
      await submit(record ? { action: "record-payment", ...period, paidOn, method, reference: reference.trim(), proof: proof.trim(), ...(form.advanceId ? { advanceId: form.advanceId } : {}) }
        : { action: "request-early", ...period });
      close();
    } catch (error) {
      setError(error instanceof Error ? error.message : "The change could not be saved.");
    } finally {
      setPending(false);
    }
  }
  return <FormDialog open title={label} description={record ? `Record an external payment to ${row.memberName}. This does not confirm disbursement.` : `Request an early basic allowance for ${row.memberName}.`}
    submitText={label} onClose={close} onSubmit={() => void save()} pending={pending || uploading} error={error}>
    <MoneyField label="Amount (PHP)" value={amount} onChange={setAmount} required disabled={pending} />
    {record ? <>
      <StandardDateField label="Payment date" value={paidOn} onChange={setPaidOn} required disabled={pending} />
      <SelectField label="Method" value={method} options={methods} onChange={setMethod} required disabled={pending} />
      <TextField placeholder={method === "cash" ? "Cash voucher number" : "Bank or e-wallet reference number"} label="Payment reference" value={reference} onChange={setReference} maxLength={120} required disabled={pending} />
      <div className="tw:flex tw:flex-col tw:gap-1.5">
        <FilePicker label="Payment proof" fileName={proofName || undefined} accept="image/*,application/pdf" disabled={uploading || pending}
          onSelect={(file) => void chooseProof(file)} onClear={() => { setProof(""); setProofName(""); setError(undefined); }} />
        <p className="tw:text-xs tw:text-muted-foreground">Image or PDF up to {MAX_UPLOAD_LABEL}. It stays private.</p>
      </div>
      <TextField placeholder="Filled in by the upload above" label="Payment proof reference" value={proof} onChange={setProof} maxLength={240} required disabled={pending} hint="Filled by the upload. Paste a proof reference only when it was uploaded earlier." />
    </> : null}
  </FormDialog>;
}

function CorrectionForm({ row, month, close, submit }: {
  row: PayrollRowView; month: string; close: () => void; submit: (body: PayrollCommand) => Promise<unknown>;
}) {
  const [ba, setBa] = useState("");
  const [pa, setPa] = useState("");
  const [pb, setPb] = useState("");
  const [direction, setDirection] = useState<"deduct" | "add">("deduct");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  async function save() {
    if (pending) return;
    const amounts = [ba, pa, pb].map((value) => (value.trim() ? parsePesoToCentavos(value) : 0));
    if (amounts.some((value) => value === null)) return setError("Enter each adjustment in pesos.");
    if (!amounts.some((value) => value !== 0)) return setError("Enter at least one nonzero adjustment.");
    if (!reference.trim() || !reason.trim()) return setError("Enter a reference and a reason.");
    const sign = direction === "deduct" ? -1 : 1;
    setError(undefined);
    setPending(true);
    try {
      await submit({
        action: "correct", month, memberId: row.memberId,
        baCentavos: sign * (amounts[0] ?? 0), paCentavos: sign * (amounts[1] ?? 0), pbCentavos: sign * (amounts[2] ?? 0),
        reference: reference.trim(), reason: reason.trim(),
      });
      close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The correction could not be saved.");
    } finally {
      setPending(false);
    }
  }
  return <FormDialog open title="Correct closed payroll" description={`Correct ${row.memberName}'s locked ${month} figures. The dated adjustment posts in the next open month; the closed month is never rewritten.`}
    submitText="Record correction" onClose={close} onSubmit={() => void save()} pending={pending} error={error}>
    <SelectField label="Direction" value={direction} options={[...correctionDirections]} onChange={setDirection} required disabled={pending} />
    <MoneyField placeholder="1,000.00" label="BA adjustment (PHP)" value={ba} onChange={setBa} disabled={pending} />
    <MoneyField placeholder="1,000.00" label="PA adjustment (PHP)" value={pa} onChange={setPa} disabled={pending} />
    <MoneyField placeholder="1,000.00" label="PB adjustment (PHP)" value={pb} onChange={setPb} disabled={pending} />
    <TextField placeholder="Correction paper number" label="Correction reference" value={reference} onChange={setReference} maxLength={120} required disabled={pending} />
    <TextField placeholder="What was wrong in the payroll?" label="Reason for correction" value={reason} onChange={setReason} maxLength={500} required disabled={pending} />
  </FormDialog>;
}

const payrollQueryKey = (identityId: string, month: string) => ["leader-payroll", identityId, month];

/** One payroll month's register. The Commissions tab and the read-only Reports tab share this read. */
export function useLeaderPayrollRegister(month: string) {
  const { identity, status } = useDevIdentity();
  const validMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
  const signedIn = status === "signed-in";
  const query = useQuery({
    queryKey: payrollQueryKey(identity.id, month),
    enabled: validMonth && signedIn,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await apiFetch<LeaderPayrollView>(`${path}?${new URLSearchParams({ month })}`, { signal });
      if (response?.month !== month || !Array.isArray(response.rows)) throw new Error("The payroll register could not be read.");
      return response;
    },
  });
  return { identity, status, validMonth, signedIn, query };
}

export function LeaderPayrollPanel() {
  const monthId = useId();
  const [month, setMonth] = useState(() => manilaToday().slice(0, 7));
  const [memberId, setMemberId] = useState<string | null>(null);
  const [form, setForm] = useState<RowForm | null>(null);
  const [settingsFor, setSettingsFor] = useState<PayrollRowView | null>(null);
  const { identity, status, validMonth, signedIn, query } = useLeaderPayrollRegister(month);
  const canManageSettings = useOperation("commission.rates.manage");
  const rates = useAllowanceRates(canManageSettings).data;
  const [overrideForm, setOverrideForm] = useState<Extract<RateTarget, { kind: "override" }> | null>(null);
  const client = useQueryClient();
  const { confirmRun, dialog } = useConfirmRun();
  const command = useMutation({
    mutationFn: (body: PayrollCommand) => apiFetch(path, { method: "POST", body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["leader-payroll", identity.id] }),
  });
  function confirm(body: PayrollCommand, label: string, description: string, successTitle: string) {
    confirmRun({ title: `${label}?`, description, confirmText: label, action: () => command.mutateAsync(body), successTitle, errorTitle: `Could not ${label.toLowerCase()}` });
  }
  const register = validMonth && signedIn && !query.isError ? query.data : undefined;
  const detail = register?.rows.find((row) => row.memberId === memberId);
  const target = form?.memberId ? register?.rows.find((row) => row.memberId === form.memberId) : detail;
  const busy = command.isPending || query.isFetching;
  const hasIssues = register?.issues.length || register?.rows.some((row) => row.issues.length);
  const rowsWithIssues = register?.rows.filter((row) => row.issues.length).length ?? 0;
  // Rows needing review show no amounts, so the cards add up only the payable rows to match the table.
  const payableRows = register?.rows.filter((row) => !row.issues.length) ?? [];
  const netTotal = payableRows.reduce((sum, row) => sum + row.netCentavos, 0);
  const balanceTotal = payableRows.reduce((sum, row) => sum + row.balanceCentavos, 0);
  // One list per payroll row, rendered by the row menu and the details footer.
  const rowActions = (row: PayrollRowView): LeaderAction[] => {
    if (!register) return [];
    const limit = row.balanceCentavos - row.payments.reduce((sum, payment) => sum + (payment.confirmed ? 0 : payment.amountCentavos), 0);
    const items: LeaderAction[] = [
      ...formats.map(([format, label]) => ({
        key: `export-${format}`, label: format === "print" ? "Print" : `Export ${label}`, icon: EXPORT_ICONS[format],
        onClick: () => window.open(`/api/v1${path}/export?${new URLSearchParams({ month: register.month, memberId: row.memberId, format })}`, format === "print" ? "_blank" : undefined, "noopener,noreferrer"),
      })),
      ...(canManageSettings ? [{ key: "settings", label: "Payroll Settings", icon: Settings2, onClick: () => setSettingsFor(row) }] : []),
      ...(register.canWithhold ? [{
        key: "withhold",
        label: row.withholdingReason ? "Release BA" : "Withhold BA",
        icon: Ban,
        disabled: busy,
        onClick: () => {
          if (row.withholdingReason) {
            confirm({ action: "withhold", memberId: row.memberId, month, reason: null }, "Remove BA Withholding", `Remove the withholding for ${row.memberName}.`, "BA withholding removed.");
          } else setForm({ action: "withhold", memberId: row.memberId });
        },
      }] : []),
      ...(register.canCorrect ? [{ key: "correct", label: "Correct Payroll", icon: Pencil, disabled: busy, onClick: () => setForm({ action: "correct", memberId: row.memberId }) }] : []),
      ...(register.liveEnabled && register.canRequestEarly && !row.issues.length && !row.withholdingReason ? [{ key: "early", label: "Early BA", icon: CalendarPlus, disabled: busy, onClick: () => setForm({ action: "request-early", memberId: row.memberId }) }] : []),
      ...(register.liveEnabled && register.canRecordPayment && register.lifecycle === "released" && limit > 0 && !row.excessEarlyBaCentavos ? [{ key: "payment", label: "Record Payment", icon: HandCoins, disabled: busy, onClick: () => setForm({ action: "record-payment", memberId: row.memberId, limit }) }] : []),
    ];
    return items;
  };
  const ownRates = (values: NonNullable<PayrollRowView["override"]>) => [
    ["BA", values.ba === null ? "position rate" : formatPeso(values.ba)],
    ["PA", values.pa === null ? "position rate" : formatPeso(values.pa)],
    ["PB", values.pbRateBp === null ? "position rate" : formatBasisPoints(values.pbRateBp)],
  ].map(([label, value]) => `${label} ${value}`).join(" · ");
  const leaderOverrides = detail && rates ? rates.overrides.filter((item) => item.memberId === detail.memberId) : [];
  const sections: DetailSection[] = detail && register ? [
    { title: "Payroll breakdown", rows: [
      { label: "Position", value: detail.position },
      { label: "Status", value: detail.status },
      { label: "Basic allowance (BA)", value: <Money value={detail.result.baCentavos} /> },
      { label: "Performance allowance (PA)", value: <Money value={detail.result.paCentavos} /> },
      { label: "Performance bonus (PB)", value: <Money value={detail.result.pbCentavos} /> },
      { label: "Deductions", value: <Money value={detail.deductionsCentavos} /> },
      ...(detail.carriedEarlyBaCentavos ? [{ label: "Early BA carried from last month", value: <Money value={-detail.carriedEarlyBaCentavos} /> }] : []),
      ...(detail.adjustmentsCentavos ? [{ label: "Adjustments", value: <Money value={detail.adjustmentsCentavos} /> }] : []),
      { label: "Net payroll", value: <Money value={detail.netCentavos} /> },
      { label: "Confirmed payments", value: <Money value={detail.confirmedCentavos} /> },
      { label: "Balance", value: <Money value={detail.balanceCentavos} /> },
      ...(detail.excessEarlyBaCentavos ? [{ label: "Excess early BA", value: <Money value={detail.excessEarlyBaCentavos} /> }] : []),
      ...(detail.withholdingReason ? [{ label: "BA withholding reason", value: detail.withholdingReason }] : []),
    ] },
    ...(detail.override ? [{ title: "Applied override", rows: [
      { label: "Basic allowance (BA)", value: detail.override.ba === null ? "Position rate" : <Money value={detail.override.ba} /> },
      { label: "Performance allowance (PA)", value: detail.override.pa === null ? "Position rate" : <Money value={detail.override.pa} /> },
      { label: "Performance bonus rate (PB)", value: detail.override.pbRateBp === null ? "Position rate" : formatBasisPoints(detail.override.pbRateBp) },
    ] }] : []),
    ...(leaderOverrides.length ? [{ title: "Overrides", layout: "list" as const, rows: leaderOverrides.map((item) => ({
      label: periodLabel(item, leaderOverrides),
      value: <span className="tw:flex tw:flex-col tw:items-start tw:gap-1"><span>{ownRates(item)}</span><PeriodBadge status={item.status} /></span>,
      action: item.canEdit ? <span className="tw:flex tw:gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => setOverrideForm({ kind: "override", action: "edit", row: item })}>Edit</Button>
        {item.canDelete ? <Button type="button" size="sm" variant="outline" onClick={() => setOverrideForm({ kind: "override", action: "delete", row: item })}>Delete</Button> : null}
      </span> : undefined,
    })) }] : []),
    ...([['Qualifying period', detail.qualifying], ['Extended period', detail.extended]] as const).map(([title, part]) => ({ title, rows: [
      { label: "Eligible days", value: part.days },
      { label: "Team contract price", value: <Money value={part.teamTcpCentavos} /> },
      { label: "Collections", value: <Money value={part.collectionsCentavos} /> },
      { label: "Assumed credit", value: <Money value={part.assumedCreditCentavos} /> },
    ] })),
    ...(detail.issues.length ? [{ title: "Issues to resolve", rows: [], content: <ul className="tw:m-0 tw:flex tw:list-disc tw:flex-col tw:gap-1 tw:pl-5 tw:text-sm tw:font-semibold">{detail.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul> }] : []),
    ...(detail.corrections.length ? [{ title: "Corrections posted to this month", rows: detail.corrections.map((correction) => ({
      label: `${formatDate(correction.date)} · ${correction.reference}`,
      value: <><Money value={correction.baCentavos + correction.paCentavos + correction.pbCentavos} /><span className="tw:block tw:text-xs tw:text-muted-foreground">{correction.reason}</span></>,
    })) }] : []),
    ...detail.payments.map((payment) => ({ title: `Payment ${payment.reference}`, rows: [
      { label: "Amount", value: <Money value={payment.amountCentavos} /> },
      { label: "Paid on", value: formatDate(payment.paidOn) },
      { label: "Method", value: humanize(payment.method) },
      ...(register.canViewProof ? [{ label: "Proof", value: <a className="tw:underline tw:underline-offset-3" href={`/api/v1${path}/evidence/${payment.proofId}?${new URLSearchParams({ month, memberId: detail.memberId })}`} target="_blank" rel="noopener noreferrer">View private proof</a> }] : []),
      { label: "Status", value: payment.confirmed ? "Confirmed" : "Awaiting confirmation" },
      ...(payment.confirmed ? [{ label: "Receipt", value: <PayrollExports month={month} memberId={detail.memberId} paymentId={payment.id} /> }]
        : register.canConfirmPayment && register.liveEnabled ? [{ label: "Action", value: <Button type="button" size="sm" disabled={busy} onClick={() => {
          setMemberId(null);
          confirm({ action: "confirm-payment", month, memberId: detail.memberId, paymentId: payment.id }, "Confirm payment", `Confirm only after ${formatPeso(payment.amountCentavos)} was disbursed to ${detail.memberName}.`, "Payment confirmed.");
        }}>Confirm payment</Button> }] : []),
    ] })),
    ...detail.advances.map((advance, index) => ({ title: `Early BA ${index + 1}`, rows: [
      { label: "Amount", value: <Money value={advance.amountCentavos} /> },
      { label: "Status", value: advance.approved ? "Approved" : "Awaiting approval" },
      ...(!advance.approved && register.canApproveEarly && register.liveEnabled ? [{ label: "Action", value: <Button type="button" size="sm" disabled={busy} onClick={() => {
        setMemberId(null);
        confirm({ action: "approve-early", month, memberId: detail.memberId, advanceId: advance.id }, "Approve early BA", `Approve ${formatPeso(advance.amountCentavos)} for ${detail.memberName}. This does not record a payment.`, "Early BA approved.");
      }}>Approve early BA</Button> }] : []),
      ...(advance.approved && register.canRecordPayment && register.liveEnabled && register.lifecycle === "draft" ? [{ label: "Action", value: <Button type="button" size="sm" disabled={busy} onClick={() => setForm({ action: "record-payment", advanceId: advance.id, limit: advance.amountCentavos })}>Record early BA payment</Button> }] : []),
    ] })),
    ...(detail.sources.length ? [{ title: "Source records", rows: detail.sources.map((source) => ({ label: `${humanize(source.kind)} · ${formatDate(source.date)}`, value: <Money value={source.amountCentavos} /> })) }] : []),
  ] : [];

  return <section aria-label="Leader payroll" className="tw:grid tw:min-w-0 tw:gap-4">
    {dialog}
    <div className="tw:grid tw:gap-3 tw:rounded-2xl tw:border tw:border-border tw:bg-card tw:p-4 tw:shadow-(--shadow-soft) tw:sm:p-5">
      <div className="tw:flex tw:flex-wrap tw:items-end tw:justify-between tw:gap-3">
        <div className="tw:grid tw:gap-1.5">
          <Label htmlFor={monthId} className="tw:text-xs tw:font-semibold tw:text-muted-foreground">Payroll month</Label>
          <div className="tw:relative">
            <CalendarDays aria-hidden="true" className="tw:pointer-events-none tw:absolute tw:top-1/2 tw:left-3 tw:size-4 tw:-translate-y-1/2 tw:text-muted-foreground" />
            <Input id={monthId} type="month" value={month} disabled={command.isPending} className="tw:h-9 tw:w-48 tw:pl-9" onChange={(event) => {
              setMonth(event.currentTarget.value);
              setMemberId(null);
            }} />
          </div>
        </div>
        <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
          {canManageSettings ? <Button type="button" className="tw:h-9" disabled={!rates} onClick={() => setOverrideForm({ kind: "override", action: "add" })}><Percent aria-hidden="true" /> Override</Button> : null}
          {register ? <PayrollExports month={register.month} triggerClassName="tw:h-9" /> : null}
        </div>
      </div>
      {(register?.canPrepare && register.lifecycle === "draft") || (register?.liveEnabled && register.canApprove && register.lifecycle === "closed") ? <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:border-t tw:border-border tw:pt-3">
        {register.canPrepare && register.lifecycle === "draft" ? <Button type="button" size="sm" className="tw:h-8" disabled={busy || !register.liveEnabled || Boolean(hasIssues) || !register.rows.length}
          onClick={() => confirm({ action: "prepare", month }, "Prepare payroll", `Prepare the ${month} register for approval. This does not record a payment.`, "Payroll prepared.")}>Prepare payroll</Button> : null}
        {register.liveEnabled && register.canApprove && register.lifecycle === "closed" ? <Button type="button" size="sm" variant="success" className="tw:h-8" disabled={command.isPending || query.isFetching}
          onClick={() => confirm({ action: "approve", month }, "Approve payroll", `Approve the ${month} register for payment. This does not record a payment.`, "Payroll approved.")}>Approve payroll</Button> : null}
      </div> : null}
    </div>
    {validMonth ? <QueryState isLoading={status === "loading" || query.isLoading} error={query.error} onRetry={() => void query.refetch()}>
      {register ? <>
        <AdminStatGrid>
          <AdminStatCard label="Leaders" description="In this register" value={register.rows.length} icon={Users} tone="brand" />
          <AdminStatCard label="Needs review" description="Rows with issues" value={rowsWithIssues} icon={TriangleAlert} tone={rowsWithIssues ? "warning" : "neutral"} />
          <AdminStatCard label="Net payroll" description="Review rows excluded" value={<Money value={netTotal} />} icon={Wallet} tone="success" />
          <AdminStatCard label="Balance" description="After confirmed payments" value={<Money value={balanceTotal} />} icon={Scale} tone="info" />
        </AdminStatGrid>
        {register.issues.length ? <div role="alert" className="tw:rounded-xl tw:border tw:border-warning/40 tw:bg-warning/10 tw:p-3 tw:text-sm">
          <p className="tw:flex tw:items-center tw:gap-1.5 tw:font-semibold"><TriangleAlert aria-hidden="true" className="tw:size-4 tw:text-[var(--color-warning-strong)]" />Resolve these issues before preparing payroll</p>
          <ul className="tw:my-0 tw:list-disc tw:pl-5">{register.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>
        </div> : null}
        <div className="tw:min-w-0 tw:overflow-hidden tw:rounded-2xl tw:border tw:border-border tw:bg-card tw:shadow-(--shadow-soft)">
          <Table aria-label="Monthly leader payroll register" className="tw:min-w-[36rem] tw:table-fixed">
            <TableHeader><TableRow className="tw:border-b-2 tw:bg-muted/60 tw:hover:bg-muted/60">
              <TableHead scope="col" className="tw:h-12 tw:w-[34%] tw:pl-5 tw:text-sm tw:font-semibold tw:text-foreground">Leader</TableHead>
              <TableHead scope="col" className="tw:h-12 tw:text-center tw:text-sm tw:font-semibold tw:text-foreground">Status</TableHead>
              <TableHead scope="col" className="tw:h-12 tw:text-center tw:text-sm tw:font-semibold tw:text-foreground">Net payroll</TableHead>
              <TableHead scope="col" className="tw:h-12 tw:text-center tw:text-sm tw:font-semibold tw:text-foreground">Balance</TableHead>
              <TableHead scope="col" className="tw:w-16"><span className="tw:sr-only">Actions</span></TableHead>
            </TableRow></TableHeader>
            <TableBody>{register.rows.length ? register.rows.map((row) => <TableRow key={row.memberId} tabIndex={0}
              aria-haspopup="dialog"
              className="tw:cursor-pointer tw:even:bg-muted/25 tw:hover:bg-[var(--color-brand-soft)] tw:focus-visible:outline-2 tw:focus-visible:outline-offset-[-2px] tw:focus-visible:outline-[var(--color-brand-primary)]"
              onClick={() => setMemberId(row.memberId)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                setMemberId(row.memberId);
              }}>
              <TableCell className="tw:py-4 tw:pl-5">
                <span className="tw:flex tw:items-center tw:gap-3">
                  <span aria-hidden="true" className="tw:flex tw:size-11 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-full tw:bg-[var(--color-brand-soft)] tw:text-sm tw:font-bold tw:text-primary">{initialsOf(row.memberName)}</span>
                  <span className="tw:min-w-0">
                    <span className="tw:block tw:truncate tw:text-base tw:font-semibold">{row.memberName}</span>
                    <span className="tw:flex tw:items-center tw:gap-2 tw:text-sm tw:text-muted-foreground">{humanize(row.position)}{row.override ? <Badge variant="outline">Override</Badge> : null}</span>
                  </span>
                </span>
              </TableCell>
              <TableCell className="tw:text-center">
                <StatusBadge status={PAYMENT_BADGE[row.status]} label={row.status} />
                {row.issues.length ? <span className="tw:mt-1 tw:flex tw:items-center tw:justify-center tw:gap-1 tw:text-xs tw:font-medium tw:text-[var(--color-warning-strong)]"><TriangleAlert aria-hidden="true" className="tw:size-3.5" />Needs review</span> : null}
              </TableCell>
              <TableCell className="tw:text-center tw:text-base tw:font-semibold tw:tabular-nums">{row.issues.length ? EMPTY : <Money value={row.netCentavos} />}</TableCell>
              <TableCell className="tw:text-center tw:text-base tw:font-semibold tw:tabular-nums">{row.issues.length ? EMPTY : <Money value={row.balanceCentavos} />}</TableCell>
              <TableCell className="tw:py-2 tw:text-center" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}><RowActionsMenu itemName={row.memberName} extraItems={rowActions(row)} /></TableCell>
            </TableRow>) : <TableRow>
              <TableCell colSpan={5} className="tw:whitespace-normal tw:py-10 tw:text-center tw:text-muted-foreground">
                <Users aria-hidden="true" className="tw:mx-auto tw:mb-2 tw:size-6 tw:text-muted-foreground/60" />
                No payroll rows for this month.
              </TableCell>
            </TableRow>}</TableBody>
          </Table>
        </div>
      </> : null}
    </QueryState> : <p className="tw:text-sm tw:text-muted-foreground">Choose a payroll month.</p>}
    {detail && register ? <>
      <RecordDetailsSheet open={!form && !overrideForm} onClose={() => setMemberId(null)} title={detail.memberName} subtitle={`Leader payroll for ${register.month}`} sections={sections}
        footer={<DetailActions inline actions={rowActions(detail)} />} />
    </> : null}
    {overrideForm && rates ? <RateDialog target={overrideForm} view={rates} initialMonth={month} onClose={() => setOverrideForm(null)} /> : null}
    {settingsFor ? <PayrollSettingsDialog leader={{ memberId: settingsFor.memberId, name: settingsFor.memberName, position: settingsFor.position }} onClose={() => setSettingsFor(null)} /> : null}
    {target ? <>
      {form?.action === "withhold" ? <ReasonDialog placeholder="Why is the basic allowance withheld?" open title="Withhold BA" description={`Enter the reason for withholding ${target.memberName}'s basic allowance.`}
        confirmText="Withhold BA" successText="BA withheld." onClose={() => setForm(null)}
        onSubmit={(reason) => command.mutateAsync({ action: "withhold", memberId: target.memberId, month, reason })} />
        : form?.action === "correct" ? <CorrectionForm row={target} month={month} close={() => setForm(null)} submit={command.mutateAsync} />
        : form ? <PaymentForm form={form} row={target} month={month} close={() => setForm(null)} submit={command.mutateAsync} /> : null}
    </> : null}
  </section>;
}
