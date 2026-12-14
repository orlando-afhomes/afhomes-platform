"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { AllowanceTerms } from "@/modules/commissions/allowances";
import type { PayrollPosition } from "@/modules/commissions/payroll-settings";
import { useOperation } from "@/data/business-queries";
import { ApiRequestError, apiFetch } from "@/data/http/client";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { StandardDateField, TextField } from "@/shared/forms/modern";
import { centavosToInputText, formatMoneyInput, formatPeso, parsePesoToCentavos, parsePercentToBasisPoints } from "@/shared/lib/money";
import { Button } from "@/shared/ui/button";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";

type Leader = { memberId: string; name: string; position: PayrollPosition };
type Profile = {
  memberId: string; position: PayrollPosition; version: number;
  appointmentDate: string | null; engagementEndDate: string | null;
  suspensionPeriods: Array<{ startDate: string; endDate: string | null }>;
  overrides: { ba: number | null; pa: number | null; pbRateBp: number | null };
};
type View = { profiles: Profile[]; positionTerms: Record<PayrollPosition, { version: number; terms: AllowanceTerms }> };
const path = "/commissions/payroll-settings";
const optionalMoney = (text: string) => (text.trim() ? parsePesoToCentavos(text) : null);

function usePayrollSettings() {
  return useQuery({ queryKey: ["payroll-settings"], retry: false, queryFn: ({ signal }) => apiFetch<View>(path, { signal }) });
}

function useSave(onSaved: () => Promise<unknown>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [changed, setChanged] = useState(false);
  async function submit(body: unknown) {
    setError(undefined);
    setPending(true);
    try {
      await apiFetch(path, { method: "POST", body });
      await onSaved();
      return true;
    } catch (failure) {
      setError(failure instanceof ApiRequestError ? failure.message : "The settings could not be saved.");
      return false;
    } finally {
      setPending(false);
    }
  }
  function markChanged() {
    setChanged(true);
  }
  return { pending, error, changed, submit, markChanged };
}

/** One IST leader's payroll inputs (doc 08 section 15). This screen never sets a payroll total. */
export function PayrollSettingsButton({ leader }: { leader: Leader }) {
  const allowed = useOperation("commission.rates.manage");
  const query = usePayrollSettings();
  const [open, setOpen] = useState(false);
  const [closed, setClosed] = useState<Array<{ startDate: string; endDate: string }>>([]);
  const [period, setPeriod] = useState({ startDate: "", endDate: "", open: false });
  const [reason, setReason] = useState("");
  const [form, setForm] = useState({ appointmentDate: "", engagementEndDate: "", ba: "", pa: "", pbRate: "" });
  const { pending, error, changed, submit, markChanged } = useSave(() => query.refetch());
  const { confirmRun, dialog } = useConfirmRun();
  const saved = query.data?.profiles.find((item) => item.memberId === leader.memberId);

  function start() {
    setForm({
      appointmentDate: saved?.appointmentDate ?? "", engagementEndDate: saved?.engagementEndDate ?? "",
      ba: centavosToInputText(saved?.overrides.ba), pa: centavosToInputText(saved?.overrides.pa),
      pbRate: saved?.overrides.pbRateBp != null ? String(saved.overrides.pbRateBp / 100) : "",
    });
    setClosed((saved?.suspensionPeriods ?? []).flatMap((item) => (item.endDate ? [{ startDate: item.startDate, endDate: item.endDate }] : [])));
    setPeriod({ startDate: "", endDate: "", open: false });
    setReason("");
    setOpen(true);
  }
  function close() {
    if (!changed) return setOpen(false);
    confirmRun({ title: "Discard settings?", description: "The unsaved changes are not saved.", confirmText: "Discard", danger: true, action: () => setOpen(false), successTitle: "Settings discarded", errorTitle: "Could not discard" });
  }
  async function save() {
    if (!reason.trim()) return;
    const overrides = { ba: optionalMoney(form.ba), pa: optionalMoney(form.pa), pbRateBp: form.pbRate.trim() ? parsePercentToBasisPoints(form.pbRate) : null };
    if ((form.ba.trim() && overrides.ba === null) || (form.pa.trim() && overrides.pa === null) || (form.pbRate.trim() && overrides.pbRateBp === null)) return;
    const savedProfile = await submit({
      kind: "profile", memberId: leader.memberId, version: saved?.version ?? 0, reason: reason.trim(),
      appointmentDate: form.appointmentDate || null, engagementEndDate: form.engagementEndDate || null,
      suspensionPeriods: [...closed, ...(period.startDate ? [{ startDate: period.startDate, endDate: period.open ? null : period.endDate || null }] : [])],
      overrides,
    });
    if (savedProfile) setOpen(false);
  }

  return <>
    <Button variant="outline" onClick={start} disabled={!allowed || query.isPending}>{`Payroll settings`}</Button>
    {dialog}
    {open ? <FormDialog open title={`Payroll settings · ${leader.name}`} description="Appointment, engagement end, suspensions and personal BA, PA or PB overrides. This screen never sets a payroll total."
      submitText="Save settings" size="lg" scrollBody pending={pending} error={error} onClose={close} onSubmit={() => void save()}>
      <StandardDateField label="Appointment date" value={form.appointmentDate} onChange={(value) => { markChanged(); setForm({ ...form, appointmentDate: value }); }} />
      <StandardDateField label="Engagement end date" value={form.engagementEndDate} onChange={(value) => { markChanged(); setForm({ ...form, engagementEndDate: value }); }} />
      <TextField label="BA override (PHP)" value={form.ba} onChange={(value) => { markChanged(); setForm({ ...form, ba: formatMoneyInput(value) }); }} hint="Leave blank to use the position's BA amount." />
      <TextField label="PA override (PHP)" value={form.pa} onChange={(value) => { markChanged(); setForm({ ...form, pa: formatMoneyInput(value) }); }} hint="Leave blank to use the position's PA amount." />
      <TextField label="PB rate override (%)" value={form.pbRate} onChange={(value) => { markChanged(); setForm({ ...form, pbRate: value }); }} hint="Leave blank to use the position's PB rate. A zero is kept as zero." />
      {closed.map((item, index) => <p key={`${item.startDate}-${index}`} className="tw:text-sm">Suspension {item.startDate} to {item.endDate}
        <Button type="button" variant="ghost" size="sm" onClick={() => { markChanged(); setClosed(closed.filter((_, at) => at !== index)); }}>Remove</Button></p>)}
      <StandardDateField label="New suspension start" value={period.startDate} onChange={(value) => { markChanged(); setPeriod({ ...period, startDate: value }); }} />
      {!period.open ? <StandardDateField label="New suspension end (inclusive)" value={period.endDate} onChange={(value) => { markChanged(); setPeriod({ ...period, endDate: value }); }} /> : null}
      <label className="tw:flex tw:items-center tw:gap-2 tw:text-sm"><input type="checkbox" checked={period.open} onChange={(event) => { markChanged(); setPeriod({ ...period, open: event.target.checked }); }} /> Suspension still open</label>
      <TextField label="Reason for change" value={reason} onChange={setReason} required maxLength={500} />
    </FormDialog> : null}
  </>;
}

/** The live BA, PA and PB figures for one position. A closed month is never changed. */
export function PositionTermsButton({ position }: { position: PayrollPosition }) {
  const allowed = useOperation("commission.rates.manage");
  const query = usePayrollSettings();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [terms, setTerms] = useState<Record<string, string>>({});
  const { pending, error, changed, submit, markChanged } = useSave(() => query.refetch());
  const { confirmRun, dialog } = useConfirmRun();
  const saved = query.data?.positionTerms?.[position];

  function start() {
    if (!saved) return;
    setTerms({ baTarget: centavosToInputText(saved.terms.baTarget), paTarget: centavosToInputText(saved.terms.paTarget), pbTarget: centavosToInputText(saved.terms.pbTarget), ba: centavosToInputText(saved.terms.ba), pa: centavosToInputText(saved.terms.pa), pbRate: String(saved.terms.pbRateBp / 100) });
    setReason("");
    setOpen(true);
  }
  function close() {
    if (!changed) return setOpen(false);
    confirmRun({ title: "Discard settings?", description: "The unsaved changes are not saved.", confirmText: "Discard", danger: true, action: () => setOpen(false), successTitle: "Settings discarded", errorTitle: "Could not discard" });
  }
  async function save() {
    if (!reason.trim()) return;
    const amounts = { baTarget: optionalMoney(terms.baTarget ?? ""), paTarget: optionalMoney(terms.paTarget ?? ""), pbTarget: optionalMoney(terms.pbTarget ?? ""), ba: optionalMoney(terms.ba ?? ""), pa: optionalMoney(terms.pa ?? "") };
    const pbRateBp = parsePercentToBasisPoints(terms.pbRate ?? "");
    if (Object.values(amounts).some((item) => item === null) || pbRateBp === null) return;
    const done = await submit({ kind: "position", position, version: saved?.version ?? 0, reason: reason.trim(), terms: { ...amounts, pbRateBp } });
    if (done) setOpen(false);
  }

  return <>
    <Button variant="outline" onClick={start} disabled={!allowed || query.isPending}>{`Position terms`}</Button>
    {dialog}
    {open && saved ? <FormDialog open title={`Position terms · ${position}`} description="The live BA, PA and PB figures. A closed month is never changed." submitText="Save terms" size="lg" scrollBody pending={pending} error={error} onClose={close} onSubmit={() => void save()}>
      {([["baTarget", "BA target (PHP)"], ["paTarget", "PA target (PHP)"], ["pbTarget", "PB target (PHP)"], ["ba", "BA amount (PHP)"], ["pa", "PA amount (PHP)"]] as const).map(([key, label]) =>
        <TextField key={key} label={label} value={terms[key] ?? ""} onChange={(value) => { markChanged(); setTerms({ ...terms, [key]: formatMoneyInput(value) }); }} required />)}
      <TextField label="PB rate (%)" value={terms.pbRate ?? ""} onChange={(value) => { markChanged(); setTerms({ ...terms, pbRate: value }); }} required hint="A percent with at most two decimals, for example 1.25." />
      <TextField label="Reason for change" value={reason} onChange={setReason} required maxLength={500} />
      <p className="tw:text-sm tw:text-muted-foreground">Current: BA {formatPeso(saved.terms.ba)} · PA {formatPeso(saved.terms.pa)} · PB {saved.terms.pbRateBp / 100}%</p>
    </FormDialog> : null}
  </>;
}
