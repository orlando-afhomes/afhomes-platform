"use client";

import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { AllowanceOverrideRow, AllowanceRateRow, AllowanceRatesView } from "@/data/contracts/allowance-rates";
import { BASELINE_MONTH, type AllowancePeriodStatus } from "@/modules/commissions/allowance-rates";
import type { PayrollPosition } from "@/modules/commissions/payroll-settings";
import { ApiRequestError, apiFetch } from "@/data/http/client";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { PercentField, SelectField, TextField } from "@/shared/forms/modern";
import { centavosToInputText, formatMoneyInput, parsePercentToBasisPoints, parsePesoToCentavos } from "@/shared/lib/money";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

const path = "/commissions/allowance-rates";
export const POSITIONS: readonly PayrollPosition[] = ["SVD", "SSM", "SM"];
const MONEY_FIELDS = [["baTarget", "BA target (PHP)"], ["paTarget", "PA target (PHP)"], ["pbTarget", "PB target (PHP)"], ["ba", "BA amount (PHP)"], ["pa", "PA amount (PHP)"]] as const;

export type RateTarget =
  | { kind: "position"; action: "add" | "edit" | "delete"; row?: AllowanceRateRow }
  | { kind: "override"; action: "add" | "edit" | "delete"; row?: AllowanceOverrideRow };

/** Position periods and leader overrides. Only rate managers may read them. */
export function useAllowanceRates(enabled = true) {
  return useQuery({ queryKey: ["allowance-rates"], enabled, retry: false, queryFn: ({ signal }) => apiFetch<AllowanceRatesView>(path, { signal }) });
}

/** "2027-01" to "Jan 2027". */
export function monthLabel(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1, 1)).toLocaleDateString("en-PH", { month: "short", year: "numeric", timeZone: "UTC" });
}

/** A period ends the month before the next one of the same position or leader starts. */
export function periodLabel(row: { startMonth: string | null }, group: { startMonth: string | null }[]): string {
  const next = group.map((item) => item.startMonth).filter((month): month is string => month !== null && month > (row.startMonth ?? "")).sort()[0];
  // The baseline is dated with the first Leader Payroll month.
  if (!row.startMonth && next && next <= BASELINE_MONTH) return `Before ${monthLabel(next)}`;
  const start = monthLabel(row.startMonth ?? BASELINE_MONTH);
  if (!next) return `${start} onward`;
  const [year, month] = next.split("-").map(Number);
  const end = monthLabel(new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7));
  return end === start ? start : `${start} to ${end}`;
}

export function PeriodBadge({ status }: { status: AllowancePeriodStatus }) {
  if (status === "active") return <StatusBadge status="active" label="Active" />;
  if (status === "expired") return <StatusBadge status="expired" label="Expired" />;
  return <StatusBadge status="upcoming" label="Scheduled" />;
}

/** The form's starting text for a saved period. A saved zero stays "0"; a missing value is blank ("position rate"). */
function filled(row: AllowanceRateRow | AllowanceOverrideRow | undefined): Record<string, string> {
  if (!row) return {};
  const fields = ("terms" in row ? row.terms : row) as Partial<Record<string, number | null>>;
  return {
    ...Object.fromEntries(MONEY_FIELDS.map(([key]) => [key, fields[key] === 0 ? "0" : centavosToInputText(fields[key])])),
    pbRate: fields.pbRateBp == null ? "" : String(fields.pbRateBp / 100),
  };
}

/** The position period form and the leader override form. `initialMonth` preselects the month of a new entry. */
export function RateDialog({ target, view, initialMonth, onClose }: { target: RateTarget; view: AllowanceRatesView; initialMonth?: string; onClose: () => void }) {
  const client = useQueryClient();
  const monthId = useId();
  const { kind } = target;
  const [position, setPosition] = useState<PayrollPosition>(target.kind === "position" && target.row ? target.row.position : "SM");
  const [memberId, setMemberId] = useState(target.kind === "override" ? target.row?.memberId ?? "" : "");
  const newMonth = initialMonth && initialMonth > view.currentMonth ? initialMonth : view.currentMonth;
  const [startMonth, setStartMonth] = useState(target.row ? target.row.startMonth ?? "" : newMonth);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  // Adding an override where one already starts that month edits it instead (owner decision 2026-12-22).
  const saved = target.kind === "override" && target.action === "add"
    ? view.overrides.find((item) => item.memberId === memberId && item.startMonth === startMonth) : undefined;
  const action = saved ? "edit" : target.action;
  const row = saved ?? target.row;
  // What the user typed, kept per saved record so switching leader or month refills the form.
  const [typed, setTyped] = useState<{ source: string; values: Record<string, string> }>();
  const source = saved ? `${saved.memberId}:${saved.startMonth}` : "";
  const values = typed?.source === source ? typed.values : filled(row);
  const change = (key: string, value: string) => { setTyped({ source, values: { ...values, [key]: value } }); setError(undefined); };
  // Only a period that has not started may move to another month.
  const canMove = target.action === "add" || row?.status === "scheduled";
  const affectsNow = row?.status === "active" || (action !== "delete" && startMonth === view.currentMonth);
  const noun = kind === "position" ? "Period" : "Override";
  const title = `${action === "add" ? "Add" : action === "edit" ? "Edit" : "Delete"} ${noun}`;

  function figures(): Record<string, number | null> | null {
    const money = (key: string) => (values[key]?.trim() ? parsePesoToCentavos(values[key]) : null);
    const rate = values.pbRate?.trim() ? parsePercentToBasisPoints(values.pbRate) : null;
    const keys = kind === "position" ? MONEY_FIELDS.map(([key]) => key) : (["ba", "pa"] as const);
    const invalidText = keys.some((key) => values[key]?.trim() && money(key) === null) || (values.pbRate?.trim() && rate === null);
    if (invalidText) return null;
    const amounts = Object.fromEntries(keys.map((key) => [key, money(key)]));
    if (kind === "position" && (Object.values(amounts).includes(null) || rate === null)) return null;
    return { ...amounts, pbRateBp: rate };
  }

  async function submit() {
    setError(undefined);
    if (!reason.trim()) return setError("Enter a reason.");
    if (kind === "override" && !memberId) return setError("Choose a leader.");
    if (action !== "delete" && canMove && !startMonth) return setError("Choose a start month.");
    const amounts = action === "delete" ? {} : figures();
    if (!amounts) return setError(kind === "position" ? "Enter every amount and a PB rate, using numbers." : "Enter amounts and rates using numbers, or leave them blank.");
    const key = kind === "position" ? { kind, position } : { kind, memberId };
    const stored = row ? { startMonth: row.startMonth, version: row.version } : {};
    const figuresBody = action === "delete" ? {} : kind === "position" ? { terms: amounts } : amounts;
    const moved = target.action === "edit" && canMove && row && startMonth !== row.startMonth ? { newStartMonth: startMonth } : {};
    setPending(true);
    try {
      await apiFetch(path, { method: "POST", body: { action, ...key, ...(action === "add" ? { startMonth } : stored), ...moved, ...figuresBody, reason: reason.trim() } });
      await Promise.all([client.invalidateQueries({ queryKey: ["allowance-rates"] }), client.invalidateQueries({ queryKey: ["leader-payroll"] })]);
      toast.success(action === "delete" ? `${noun} deleted.` : `${noun} saved.`);
      onClose();
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "Could not save the rate.";
      // Someone else changed it, and this form still holds the old version: reload the list and start again.
      void client.invalidateQueries({ queryKey: ["allowance-rates"] });
      if (failure instanceof ApiRequestError && failure.code === "stale_allowance_rate") {
        toast.error(message);
        onClose();
        return;
      }
      setError(message);
    } finally {
      setPending(false);
    }
  }

  return <FormDialog open title={title} submitText={title} size="lg" scrollBody pending={pending} error={error} onClose={onClose} onSubmit={() => void submit()}
    description="Prepared and closed payroll months never change.">
    {affectsNow ? <InfoNote tone="warning" title="Affects This Month">
      Saving changes every month in this period that is not yet prepared, including {monthLabel(view.currentMonth)}.
    </InfoNote> : null}
    {action === "delete" ? <p className="tw:text-sm">The period before this one, or the position rate, applies instead.</p> : <>
      {kind === "position"
        ? <SelectField label="Position" required disabled={target.action !== "add"} value={position} options={POSITIONS.map((value) => ({ value, label: value }))} onChange={(value) => { if (value) setPosition(value); }} />
        : <SelectField label="Leader" required disabled={target.action !== "add"} value={memberId} placeholder="Choose a leader"
          options={view.leaders.map((leader) => ({ value: leader.memberId, label: `${leader.name} (${leader.position})` }))} onChange={(value) => { setMemberId(value); setError(undefined); }} />}
      <div className="tw:grid tw:gap-2">
        <Label htmlFor={monthId}>Start month</Label>
        <Input id={monthId} type="month" min={view.currentMonth} disabled={!canMove} value={startMonth} onChange={(event) => { setStartMonth(event.currentTarget.value); setError(undefined); }} />
      </div>
      <div className="tw:grid tw:gap-3 tw:sm:grid-cols-2">
        {MONEY_FIELDS.filter(([key]) => kind === "position" || key === "ba" || key === "pa").map(([key, label]) =>
          <TextField key={key} label={label} required={kind === "position"} value={values[key] ?? ""} placeholder={kind === "override" ? "Position rate" : "0.00"} onChange={(value) => change(key, formatMoneyInput(value))} />)}
        <PercentField label="PB rate (%)" required={kind === "position"} value={values.pbRate ?? ""} placeholder={kind === "override" ? "Position rate" : "1"} onChange={(value) => change("pbRate", value)} />
      </div>
      {kind === "override" ? <p className="tw:text-xs tw:text-muted-foreground">Leave a field blank to use the position rate. All three blank ends the override.</p> : null}
    </>}
    {saved ? <p className="tw:text-sm">This leader already has an override starting that month. Saving changes it.</p> : null}
    <TextField label="Reason" required value={reason} placeholder="Why is this changing?" maxLength={500} onChange={(value) => { setReason(value); setError(undefined); }} />
  </FormDialog>;
}
