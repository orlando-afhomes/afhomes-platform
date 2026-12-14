"use client";

import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PayrollCommand } from "@/server/services/payroll-input";
import type { LeaderPayrollView, PayrollRowView } from "@/data/contracts/leader-payroll";
import type { DetailSection } from "@/shared/components/modern/record-sheet";
import { FormDialog, ReasonDialog } from "@/shared/components/modern/form-dialog";
import { MoneyField, SelectField, StandardDateField, TextField } from "@/shared/forms/modern";
import { formatDate } from "@/shared/lib/format-date";
import { formatPeso, parsePesoToCentavos } from "@/shared/lib/money";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/shared/lib/file-data";
import { PayrollSettingsButton, PositionTermsButton } from "../components/payroll-settings";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { apiFetch } from "@/data/http/client";
import { useOperation } from "@/data/business-queries";
import { Money } from "@/shared/components/modern/money";
import { QueryState } from "@/shared/components/modern/query-state";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { manilaToday } from "@/shared/lib/dates";
import { EMPTY } from "@/shared/lib/empty-value";
import { humanize } from "@/shared/lib/humanize";
import { Badge } from "@/shared/ui/badge";
import { Button, buttonVariants } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

const path = "/commissions/payroll";
const formats = [["csv", "CSV"], ["xlsx", "XLSX"], ["pdf", "PDF"], ["print", "Print"]] as const;

export function PayrollExports({ month, memberId, paymentId }: { month: string; memberId?: string; paymentId?: string }) {
  return <div role="group" aria-label={paymentId ? "Payment receipt exports" : memberId ? "Leader exports" : "Register exports"} className="tw:flex tw:flex-wrap tw:gap-2">
    {(paymentId ? formats.slice(2) : formats).map(([format, label]) => {
      const params = new URLSearchParams({ month, format });
      if (memberId) params.set("memberId", memberId);
      if (paymentId) params.set("paymentId", paymentId);
      return <a key={format} href={`/api/v1${path}/export?${params}`} className={buttonVariants({ variant: "outline", size: "sm" })}
        target={format === "print" ? "_blank" : undefined} rel={format === "print" ? "noopener noreferrer" : undefined}>{label}</a>;
    })}
  </div>;
}

type PaymentCommand = Extract<PayrollCommand, { action: "record-payment" }>;
type RowForm = { action: "withhold" | "request-early" | "record-payment" | "correct"; advanceId?: string; limit?: number };
const methods = (["cash", "bank-transfer", "check", "other"] as const).map((value) => ({ value, label: humanize(value) }));
const positions = ["SM", "SSM", "SVD"] as const;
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
  const label = record ? "Record payment" : "Request early BA";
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
      <TextField label="Payment reference" value={reference} onChange={setReference} maxLength={120} required disabled={pending} />
      <div className="tw:flex tw:flex-col tw:gap-1.5">
        <Label htmlFor="payroll-proof">Payment proof</Label>
        <Input id="payroll-proof" type="file" accept="image/*,application/pdf" disabled={uploading || pending} onChange={(event) => void chooseProof(event.target.files?.[0])} />
        <p className="tw:text-xs tw:text-muted-foreground">{proofName ? `${proofName} uploaded.` : `Image or PDF up to ${MAX_UPLOAD_LABEL}. It stays private.`}</p>
      </div>
      <TextField label="Payment proof reference" value={proof} onChange={setProof} maxLength={240} required disabled={pending} hint="Filled by the upload. Paste a proof reference only when it was uploaded earlier." />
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
    <MoneyField label="BA adjustment (PHP)" value={ba} onChange={setBa} disabled={pending} />
    <MoneyField label="PA adjustment (PHP)" value={pa} onChange={setPa} disabled={pending} />
    <MoneyField label="PB adjustment (PHP)" value={pb} onChange={setPb} disabled={pending} />
    <TextField label="Correction reference" value={reference} onChange={setReference} maxLength={120} required disabled={pending} />
    <TextField label="Reason for correction" value={reason} onChange={setReason} maxLength={500} required disabled={pending} />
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
  const { identity, status, validMonth, signedIn, query } = useLeaderPayrollRegister(month);
  const canManageSettings = useOperation("commission.rates.manage");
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
  const busy = command.isPending || query.isFetching;
  const hasIssues = register?.issues.length || register?.rows.some((row) => row.issues.length);
  const paymentLimit = detail ? detail.balanceCentavos - detail.payments.reduce((sum, payment) => sum + (payment.confirmed ? 0 : payment.amountCentavos), 0) : 0;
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
    ...([['Qualifying period', detail.qualifying], ['Extended period', detail.extended]] as const).map(([title, part]) => ({ title, rows: [
      { label: "Eligible days", value: part.days },
      { label: "Team contract price", value: <Money value={part.teamTcpCentavos} /> },
      { label: "Collections", value: <Money value={part.collectionsCentavos} /> },
      { label: "Assumed credit", value: <Money value={part.assumedCreditCentavos} /> },
    ] })),
    ...(detail.issues.length ? [{ title: "Issues to resolve", rows: detail.issues.map((issue) => ({ label: "Issue", value: issue })) }] : []),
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
    ...(detail.sources.length ? [{ title: "Source records", rows: detail.sources.map((source) => ({ label: `${humanize(source.kind)} · ${formatDate(source.date)}`, value: <><Money value={source.amountCentavos} /><span className="tw:block tw:break-all tw:text-xs tw:text-muted-foreground">{source.id}</span></> })) }] : []),
  ] : [];

  return <section aria-label="Leader payroll" className="tw:grid tw:min-w-0 tw:gap-4">
    {dialog}
    <div className="tw:flex tw:flex-wrap tw:items-end tw:justify-between tw:gap-3">
      <div className="tw:grid tw:gap-2">
        <Label htmlFor={monthId}>Payroll month</Label>
        <Input id={monthId} type="month" value={month} disabled={command.isPending} onChange={(event) => {
          setMonth(event.currentTarget.value);
          setMemberId(null);
        }} />
      </div>
      <div className="tw:flex tw:flex-wrap tw:items-end tw:gap-3">
        {canManageSettings ? <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
          <span className="tw:text-sm tw:font-medium">Position terms</span>
          {positions.map((position) => <div key={position} role="group" aria-label={`${position} position terms`} className="tw:flex tw:items-center tw:gap-1">
            <span className="tw:text-xs tw:font-semibold tw:text-muted-foreground">{position}</span>
            <PositionTermsButton position={position} />
          </div>)}
        </div> : null}
        {register ? <PayrollExports month={register.month} /> : null}
      </div>
    </div>
    {validMonth ? <QueryState isLoading={status === "loading" || query.isLoading} error={query.error} onRetry={() => void query.refetch()}>
      {register ? <>
        <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-x-3 tw:gap-y-1 tw:text-sm">
          <span className="tw:font-medium">Month status</span>
          <Badge variant="outline">{humanize(register.lifecycle) || EMPTY}</Badge>
          {!register.liveEnabled ? <span className="tw:text-muted-foreground">Payment actions are unavailable.</span> : null}
          {register.canPrepare && register.lifecycle === "draft" ? <Button type="button" size="sm" disabled={busy || !register.liveEnabled || Boolean(hasIssues) || !register.rows.length}
            onClick={() => confirm({ action: "prepare", month }, "Prepare payroll", `Prepare the ${month} register for approval. This does not record a payment.`, "Payroll prepared.")}>Prepare payroll</Button> : null}
          {register.liveEnabled && register.canApprove && register.lifecycle === "closed" ? <Button type="button" size="sm" variant="success" disabled={command.isPending || query.isFetching}
            onClick={() => confirm({ action: "approve", month }, "Approve payroll", `Approve the ${month} register for payment. This does not record a payment.`, "Payroll approved.")}>Approve payroll</Button> : null}
        </div>
        {register.issues.length ? <div role="alert" className="tw:rounded-lg tw:border tw:border-border tw:p-3 tw:text-sm">
          <p className="tw:font-semibold">Resolve these issues before preparing payroll</p>
          <ul className="tw:list-disc tw:pl-5">{register.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>
        </div> : null}
        <div className="tw:min-w-0 tw:rounded-lg tw:border tw:border-border tw:bg-card">
          <Table aria-label="Monthly leader payroll register">
            <TableHeader><TableRow>
              <TableHead scope="col">Leader</TableHead>
              <TableHead scope="col">Status</TableHead>
              <TableHead scope="col" className="tw:text-right">Net payroll</TableHead>
              <TableHead scope="col" className="tw:text-right">Balance</TableHead>
            </TableRow></TableHeader>
            <TableBody>{register.rows.length ? register.rows.map((row) => <TableRow key={row.memberId}>
              <TableCell>
                <Button type="button" variant="link" size="sm" aria-haspopup="dialog" className="tw:px-0" onClick={() => setMemberId(row.memberId)}>{row.memberName}</Button>
                {row.position ? <span className="tw:block tw:text-xs tw:text-muted-foreground">{humanize(row.position)}</span> : null}
              </TableCell>
              <TableCell><Badge variant="outline">{row.status}</Badge>{row.issues.length ? <span className="tw:block tw:text-xs tw:text-destructive">Needs review</span> : null}</TableCell>
              <TableCell className="tw:text-right">{row.issues.length ? EMPTY : <Money value={row.netCentavos} />}</TableCell>
              <TableCell className="tw:text-right">{row.issues.length ? EMPTY : <Money value={row.balanceCentavos} />}</TableCell>
            </TableRow>) : <TableRow>
              <TableCell colSpan={4} className="tw:whitespace-normal tw:py-6 tw:text-center tw:text-muted-foreground">No payroll rows for this month.</TableCell>
            </TableRow>}</TableBody>
          </Table>
        </div>
      </> : null}
    </QueryState> : <p className="tw:text-sm tw:text-muted-foreground">Choose a payroll month.</p>}
    {detail && register ? <>
      <RecordDetailsSheet open={!form} onClose={() => setMemberId(null)} title={detail.memberName} subtitle={`Leader payroll for ${register.month}`} sections={sections}
        footer={<div className="tw:flex tw:flex-wrap tw:gap-2">
          <PayrollExports month={register.month} memberId={detail.memberId} />
          {canManageSettings ? <PayrollSettingsButton leader={{ memberId: detail.memberId, name: detail.memberName, position: detail.position }} /> : null}
          {register.canWithhold ? <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => {
            if (detail.withholdingReason) {
              setMemberId(null);
              confirm({ action: "withhold", memberId: detail.memberId, month, reason: null }, "Remove BA withholding", `Remove the withholding for ${detail.memberName}.`, "BA withholding removed.");
            } else setForm({ action: "withhold" });
          }}>{detail.withholdingReason ? "Remove BA withholding" : "Withhold BA"}</Button> : null}
          {register.canCorrect ? <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setForm({ action: "correct" })}>Correct payroll</Button> : null}
          {register.liveEnabled && register.canRequestEarly && !detail.issues.length && !detail.withholdingReason ? <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setForm({ action: "request-early" })}>Request early BA</Button> : null}
          {register.liveEnabled && register.canRecordPayment && register.lifecycle === "released" && paymentLimit > 0 && !detail.excessEarlyBaCentavos ? <Button type="button" size="sm" disabled={busy} onClick={() => setForm({ action: "record-payment", limit: paymentLimit })}>Record payment</Button> : null}
        </div>} />
      {form?.action === "withhold" ? <ReasonDialog open title="Withhold BA" description={`Enter the reason for withholding ${detail.memberName}'s basic allowance.`}
        confirmText="Withhold BA" successText="BA withheld." onClose={() => setForm(null)}
        onSubmit={(reason) => command.mutateAsync({ action: "withhold", memberId: detail.memberId, month, reason })} />
        : form?.action === "correct" ? <CorrectionForm row={detail} month={month} close={() => setForm(null)} submit={command.mutateAsync} />
        : form ? <PaymentForm form={form} row={detail} month={month} close={() => setForm(null)} submit={command.mutateAsync} /> : null}
    </> : null}
  </section>;
}
