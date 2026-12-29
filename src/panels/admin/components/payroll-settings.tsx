"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { PayrollPosition } from "@/modules/commissions/payroll-settings";
import { ApiRequestError, apiFetch } from "@/data/http/client";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { StandardDateField, TextField } from "@/shared/forms/modern";
import { Button } from "@/shared/ui/button";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";

type Leader = { memberId: string; name: string; position: PayrollPosition };
type Profile = {
  memberId: string; position: PayrollPosition; version: number;
  appointmentDate: string | null; engagementEndDate: string | null;
  suspensionPeriods: Array<{ startDate: string; endDate: string | null }>;
};
type View = { profiles: Profile[] };
const path = "/commissions/payroll-settings";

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
export function PayrollSettingsDialog({ leader, onClose }: { leader: Leader; onClose: () => void }) {
  const query = usePayrollSettings();
  const saved = query.data?.profiles.find((item) => item.memberId === leader.memberId);
  // The form starts from the saved values on mount; the row menu and the details footer each mount their own copy.
  const [closed, setClosed] = useState(() => (saved?.suspensionPeriods ?? []).flatMap((item) => (item.endDate ? [{ startDate: item.startDate, endDate: item.endDate }] : [])));
  const [period, setPeriod] = useState({ startDate: "", endDate: "", open: false });
  const [reason, setReason] = useState("");
  const [form, setForm] = useState(() => ({
    appointmentDate: saved?.appointmentDate ?? "", engagementEndDate: saved?.engagementEndDate ?? "",
  }));
  const { pending, error, changed, submit, markChanged } = useSave(() => query.refetch());
  const { confirmRun, dialog } = useConfirmRun();

  function close() {
    if (!changed) return onClose();
    confirmRun({ title: "Discard settings?", description: "The unsaved changes are not saved.", confirmText: "Discard", danger: true, action: onClose, successTitle: "Settings discarded", errorTitle: "Could not discard" });
  }
  async function save() {
    if (!reason.trim()) return;
    const savedProfile = await submit({
      kind: "profile", memberId: leader.memberId, version: saved?.version ?? 0, reason: reason.trim(),
      appointmentDate: form.appointmentDate || null, engagementEndDate: form.engagementEndDate || null,
      suspensionPeriods: [...closed, ...(period.startDate ? [{ startDate: period.startDate, endDate: period.open ? null : period.endDate || null }] : [])],
    });
    if (savedProfile) onClose();
  }

  if (query.isPending) return null;
  return <>
    {dialog}
    <FormDialog open title={`Payroll settings · ${leader.name}`} description="Appointment, engagement end and suspensions. This screen never sets a payroll total."
      submitText="Save settings" size="lg" scrollBody pending={pending} error={error} onClose={close} onSubmit={() => void save()}>
      <StandardDateField label="Appointment date" value={form.appointmentDate} onChange={(value) => { markChanged(); setForm({ ...form, appointmentDate: value }); }} />
      <StandardDateField label="Engagement end date" value={form.engagementEndDate} onChange={(value) => { markChanged(); setForm({ ...form, engagementEndDate: value }); }} />
      {closed.map((item, index) => <p key={`${item.startDate}-${index}`} className="tw:text-sm">Suspension {item.startDate} to {item.endDate}
        <Button type="button" variant="ghost" size="sm" onClick={() => { markChanged(); setClosed(closed.filter((_, at) => at !== index)); }}>Remove</Button></p>)}
      <StandardDateField label="New suspension start" value={period.startDate} onChange={(value) => { markChanged(); setPeriod({ ...period, startDate: value }); }} />
      {!period.open ? <StandardDateField label="New suspension end (inclusive)" value={period.endDate} onChange={(value) => { markChanged(); setPeriod({ ...period, endDate: value }); }} /> : null}
      <label className="tw:flex tw:items-center tw:gap-2 tw:text-sm"><input type="checkbox" checked={period.open} onChange={(event) => { markChanged(); setPeriod({ ...period, open: event.target.checked }); }} /> Suspension still open</label>
      <TextField placeholder="Which date or suspension changed, and why?" label="Reason for change" value={reason} onChange={setReason} required maxLength={500} />
    </FormDialog>
  </>;
}
