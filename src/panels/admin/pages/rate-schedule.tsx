"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CalendarRange, Pencil, Trash2, TriangleAlert } from "lucide-react";
import { useCreateRatePeriod, useEditRatePair, useEditRatePeriod, useRemoveRatePair, useRemoveRatePeriod } from "@/data/business-queries";
import { AdminSectionHeading } from "@/shared/components/admin";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { DetailActions, type DetailAction } from "@/shared/components/modern/detail-actions";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { RowActionsMenu, type RowActionItem } from "@/shared/components/modern/row-menu";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";
import { PercentField, SelectField, StandardDateField, TextField } from "@/shared/forms/modern";
import { ratePeriodGaps, ratePeriodProblem, ratePeriodStatus } from "@/modules/commissions/rate-schedule";
import { parseCommissionRate } from "@/modules/commissions/rules";
import {
  COMMISSION_ROLE_LABELS,
  commissionRoleLabel,
  type CommissionProduct,
  type CommissionRateKey,
  type CommissionRatePeriod,
  type CommissionRatePeriodInput,
  type CommissionRole,
} from "@/modules/commissions/types";
import type { Designation } from "@/modules/organization/types";
import { designationLabel } from "@/modules/sales-network/display";
import { addDaysToDate, manilaToday } from "@/shared/lib/dates";
import { formatDate } from "@/shared/lib/format-date";
import { formatBasisPoints } from "@/shared/lib/money";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
type ScheduleRow = {
  id: string;
  period?: CommissionRatePeriod;
  rates?: Partial<Record<CommissionRole, CommissionRatePeriod>>;
  from?: string;
  until?: string | null;
  designation?: Designation;
};

/** Show the rates in force between each start or end boundary. */
function scheduleRows(periods: CommissionRatePeriod[]): ScheduleRow[] {
  const groups = new Map<string, CommissionRatePeriod[]>();
  for (const period of periods) {
    const key = `${period.product}:${period.designation}`;
    groups.set(key, [...(groups.get(key) ?? []), period]);
  }
  const rows: ScheduleRow[] = [];
  for (const group of groups.values()) {
    const boundaries = new Set<string>();
    for (const period of group) {
      boundaries.add(period.effectiveFrom);
      const next = period.effectiveUntil && addDaysToDate(period.effectiveUntil, 1);
      if (next && next <= OPEN_END) boundaries.add(next);
    }
    const dates = [...boundaries].sort();
    dates.forEach((from, index) => {
      const covering = group.filter((period) => period.effectiveFrom <= from && (!period.effectiveUntil || from <= period.effectiveUntil));
      const period = covering[0];
      if (!period) return;
      rows.push({
        id: `period:${period.product}:${period.designation}:${from}`,
        period, designation: period.designation, from,
        until: dates[index + 1] ? addDaysToDate(dates[index + 1], -1) : null,
        rates: { DSC: covering.find((item) => item.role === "DSC"), DRI: covering.find((item) => item.role === "DRI") },
      });
    });
  }
  return rows;
}

type RatePair = [CommissionRatePeriod, CommissionRatePeriod];

/** A row's DSC and DRI periods when they share their dates, so one form can change both. */
function ratePair(row: ScheduleRow): RatePair | null {
  const dsc = row.rates?.DSC;
  const dri = row.rates?.DRI;
  return dsc && dri && dsc.effectiveFrom === dri.effectiveFrom && dsc.effectiveUntil === dri.effectiveUntil ? [dsc, dri] : null;
}

function pairName([first]: RatePair): string {
  return `${PRODUCT_LABELS[first.product]} · ${positionLabel(first.designation)} from ${formatDate(first.effectiveFrom)}`;
}

const PRODUCTS: readonly CommissionProduct[] = ["VIP", "IGP"];
const POSITIONS: readonly Designation[] = ["SVD", "SSM", "SM", "OST"];
const ROLES: readonly CommissionRole[] = ["DSC", "DRI"];
const OPEN_END = "9999-12-31";

const PRODUCT_LABELS: Record<CommissionProduct, string> = {
  VIP: "VIP",
  IGP: "Property (IGP)",
};

function positionLabel(position: Designation): string {
  return position === "OST" ? designationLabel(position) : `${designationLabel(position)} (${position})`;
}

function keyLabel(key: CommissionRateKey): string {
  return `${PRODUCT_LABELS[key.product]} · ${positionLabel(key.designation)} · ${commissionRoleLabel(key.role)}`;
}

function periodName(period: CommissionRatePeriod): string {
  return `${keyLabel(period)} from ${formatDate(period.effectiveFrom)}`;
}

function formatScheduleDate(date: string): string {
  return date.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$2/$3/$1");
}

/** All product/position/commission-type combinations that need rate coverage. */
const RATE_KEYS: readonly CommissionRateKey[] = PRODUCTS.flatMap((product) =>
  POSITIONS.flatMap((designation) => ROLES.map((role) => ({ product, designation, role }))),
);

const PRODUCT_FILTERS = [
  { value: "all", label: "All products" },
  ...PRODUCTS.map((value) => ({ value, label: PRODUCT_LABELS[value] })),
];
const POSITION_FILTERS = [
  { value: "all", label: "All positions" },
  ...POSITIONS.map((value) => ({ value, label: positionLabel(value) })),
];
const ROLE_FILTERS = [
  { value: "all", label: "All types" },
  ...ROLES.map((value) => ({ value, label: COMMISSION_ROLE_LABELS[value] })),
];
const STATUS_FILTERS = [
  { value: "all", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "scheduled", label: "Scheduled" },
  { value: "expired", label: "Expired" },
];

const PRODUCT_ORDER: Record<CommissionProduct, number> = { VIP: 0, IGP: 1 };
const POSITION_ORDER: Record<Designation, number> = { SVD: 0, SSM: 1, SM: 2, OST: 3 };
const ROLE_ORDER: Record<CommissionRole, number> = { DSC: 0, DRI: 1 };

function comparePeriods(first: CommissionRatePeriod, second: CommissionRatePeriod): number {
  return PRODUCT_ORDER[first.product] - PRODUCT_ORDER[second.product]
    || POSITION_ORDER[first.designation] - POSITION_ORDER[second.designation]
    || ROLE_ORDER[first.role] - ROLE_ORDER[second.role]
    || first.effectiveFrom.localeCompare(second.effectiveFrom)
    || first.id.localeCompare(second.id);
}

function overlappingPairs(periods: readonly CommissionRatePeriod[]): Array<[CommissionRatePeriod, CommissionRatePeriod]> {
  const pairs: Array<[CommissionRatePeriod, CommissionRatePeriod]> = [];
  for (let first = 0; first < periods.length; first += 1) {
    for (let second = first + 1; second < periods.length; second += 1) {
      const a = periods[first];
      const b = periods[second];
      if (a.product !== b.product || a.designation !== b.designation || a.role !== b.role) continue;
      const aEnd = a.effectiveUntil ?? OPEN_END;
      const bEnd = b.effectiveUntil ?? OPEN_END;
      if (a.effectiveFrom <= bEnd && b.effectiveFrom <= aEnd) pairs.push([a, b]);
    }
  }
  return pairs;
}

function PeriodStatusBadge({ period, today }: { period: Pick<CommissionRatePeriod, "effectiveFrom" | "effectiveUntil">; today: string }) {
  const status = ratePeriodStatus(period, today);
  if (status === "active") return <StatusBadge status="active" label="Active" />;
  if (status === "expired") return <StatusBadge status="expired" label="Expired" />;
  return <StatusBadge status="upcoming" label="Scheduled" />;
}

const columns: ColumnDef<ScheduleRow, unknown>[] = [
  {
    id: "product-position",
    header: "Position / Product",
    cell: ({ row }) => {
      const { designation, period } = row.original;
      const label = designation === "SVD" ? designationLabel(designation) : designation ? positionLabel(designation) : "—";
      return (
        <div className="tw:flex tw:flex-col tw:gap-0.5">
          <span className="tw:font-semibold">{label}</span>
          <span className="tw:text-xs tw:text-muted-foreground">{PRODUCT_LABELS[period!.product]}</span>
        </div>
      );
    },
  },
  {
    id: "effective-from",
    header: "Effective From",
    cell: ({ row }) => row.original.from ? formatScheduleDate(row.original.from) : "—",
  },
  {
    id: "effective-until",
    header: "Effective Until",
    cell: ({ row }) => row.original.until ? formatScheduleDate(row.original.until) : "No end date",
  },
  {
    id: "rates",
    header: "Rates",
    cell: ({ row }) => (
      <div className="tw:flex tw:flex-col tw:gap-0.5">
        {ROLES.map((role) => {
          const rate = row.original.rates?.[role];
          return (
            <span key={role} className="tw:flex tw:gap-2">
              <span className="tw:text-muted-foreground">{role}</span>
              <span>{rate ? formatBasisPoints(rate.rateBp) : "—"}</span>
            </span>
          );
        })}
      </div>
    ),
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => row.original.period ? <PeriodStatusBadge period={row.original.period} today={manilaToday()} /> : "—",
  },
];

/** Commission Rate Schedule section (doc 08 §9.1; doc 14 §8). */
export function CommissionRateSchedule({ periods, canManage }: {
  periods: CommissionRatePeriod[];
  canManage: boolean;
}) {
  const today = manilaToday();
  const [productFilter, setProductFilter] = useState("all");
  const [positionFilter, setPositionFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<CommissionRatePeriod | null>(null);
  const [editingPair, setEditingPair] = useState<RatePair | null>(null);
  const removePeriod = useRemoveRatePeriod();
  const removePair = useRemoveRatePair();
  const { confirmRun, dialog: confirmation } = useConfirmRun();
  const isRowUnread = useUnreadRows("commission-rate-period");

  const filtered = useMemo(
    () => periods
      .filter((period) => (productFilter === "all" || period.product === productFilter)
        && (positionFilter === "all" || period.designation === positionFilter)
        && (roleFilter === "all" || period.role === roleFilter)
        && (statusFilter === "all" || ratePeriodStatus(period, today) === statusFilter))
      .slice()
      .sort(comparePeriods),
    [periods, productFilter, positionFilter, roleFilter, statusFilter, today],
  );
  const gaps = useMemo(
    () => RATE_KEYS.flatMap((key) => ratePeriodGaps(periods, key).map((gap) => ({ key, ...gap }))),
    [periods],
  );
  const overlaps = useMemo(() => overlappingPairs(periods), [periods]);
  const detail = detailId ? periods.find((item) => item.id === detailId) ?? null : null;

  // The side panel offers the same pair actions as the row menu, so it never edits just one half of a row.
  const detailPair = detail ? ratePair({ id: detail.id, rates: Object.fromEntries(periods
    .filter((item) => item.product === detail.product && item.designation === detail.designation
      && item.effectiveFrom === detail.effectiveFrom && item.effectiveUntil === detail.effectiveUntil)
    .map((item) => [item.role, item])) }) : null;

  const isEditable = (period: CommissionRatePeriod) => canManage && ratePeriodStatus(period, today) !== "expired";

  const askRemove = (period: CommissionRatePeriod) => {
    confirmRun({
      title: "Remove rate period?",
      description: `${periodName(period)}. Future number issuances on the covered dates will have no rate for this product, position and commission type unless another period covers the date. Issued sales keep their frozen rates.`,
      confirmText: "Remove",
      danger: true,
      tone: "destructive",
      action: () => removePeriod.mutateAsync({ id: period.id, version: period.version }),
      successTitle: "Rate period removed.",
      errorTitle: "Could not remove the rate period.",
    });
  };

  const askRemovePair = (pair: RatePair) => {
    confirmRun({
      title: "Remove rate period?",
      description: `${pairName(pair)}. Both the Closing Seller and Referrer rates are removed. Future number issuances on the covered dates will have no rate for this product and position unless another period covers the date. Issued sales keep their frozen rates.`,
      confirmText: "Remove",
      danger: true,
      tone: "destructive",
      action: () => removePair.mutateAsync({ periods: pair.map(({ id, version }) => ({ id, version })) }),
      successTitle: "Rate period removed.",
      errorTitle: "Could not remove the rate period.",
    });
  };

  const pairActions = (pair: RatePair): RowActionItem[] => (isEditable(pair[0]) ? [
    { key: "edit-pair", label: "Edit Rates", icon: Pencil, tone: "warning", variant: "warning", onClick: () => setEditingPair(pair) },
    { key: "remove-pair", label: "Remove Period", icon: Trash2, tone: "danger", variant: "destructive", onClick: () => askRemovePair(pair) },
  ] : []);

  const periodActions = (period: CommissionRatePeriod): RowActionItem[] => (isEditable(period) ? [
    {
      key: "edit",
      label: "Edit Period",
      icon: Pencil,
      tone: "warning",
      variant: "warning",
      onClick: () => {
        setEditing(period);
        setDetailId(null);
      },
    },
    {
      key: "remove",
      label: "Remove Period",
      icon: Trash2,
      tone: "danger",
      variant: "destructive",
      onClick: () => askRemove(period),
    },
  ] : []);

  const detailActions = (period: CommissionRatePeriod): DetailAction[] => (isEditable(period) ? [
    {
      key: "edit",
      label: "Edit Period",
      icon: Pencil,
      variant: "warning",
      onClick: () => {
        setEditing(period);
        setDetailId(null);
      },
    },
    {
      key: "remove",
      label: "Remove Period",
      icon: Trash2,
      variant: "destructive",
      onClick: () => askRemove(period),
    },
  ] : []);

  const footerActions = (period: CommissionRatePeriod): DetailAction[] => (detailPair && isEditable(period) ? [
    { key: "edit-pair", label: "Edit Rates", icon: Pencil, variant: "warning", onClick: () => { setEditingPair(detailPair); setDetailId(null); } },
    { key: "remove-pair", label: "Remove Period", icon: Trash2, variant: "destructive", onClick: () => askRemovePair(detailPair) },
  ] : detailActions(period));

  return (
    <section aria-label="Commission Rate Schedule" className="tw:flex tw:flex-col tw:gap-4">
      <AdminSectionHeading
        title="Commission Rate Schedule"
        icon={CalendarRange}
        description="Rates apply at number issuance. Approved seller overrides take priority. Issued sales keep their rates."
        actions={canManage ? (
          <div className="tw:flex tw:flex-wrap tw:gap-2">
            <Button type="button" onClick={() => setAdding(true)}>Add Period</Button>
          </div>
        ) : undefined}
      />
      {gaps.length > 0 ? (
        <ScheduleGaps gaps={gaps} periods={periods} today={today} onAdd={canManage ? () => setAdding(true) : undefined} />
      ) : null}
      {overlaps.length > 0 ? (
        <InfoNote tone="warning" title="Overlapping Rate Periods">
          <ul className="tw:flex tw:list-disc tw:flex-col tw:gap-1 tw:pl-5">
            {overlaps.map(([first, second]) => (
              <li key={`${first.id}-${second.id}`}>
                {keyLabel(first)}: periods starting {formatDate(first.effectiveFrom)} and {formatDate(second.effectiveFrom)} overlap. Edit or remove one so the schedule has no overlapping periods.
              </li>
            ))}
          </ul>
        </InfoNote>
      ) : null}
      <FilterBar filters={[
        { label: "Schedule product filter", value: productFilter, onChange: setProductFilter, options: PRODUCT_FILTERS },
        { label: "Schedule position filter", value: positionFilter, onChange: setPositionFilter, options: POSITION_FILTERS },
        { label: "Schedule commission type filter", value: roleFilter, onChange: setRoleFilter, options: ROLE_FILTERS },
        { label: "Schedule status filter", value: statusFilter, onChange: setStatusFilter, options: STATUS_FILTERS },
      ]} />
      <DataTable
        data={scheduleRows(filtered)}
        columns={columns}
        isRowUnread={Object.assign(
          (row: ScheduleRow) => Object.values(row.rates ?? {}).some((period) => period && isRowUnread(period)),
          // A pair row stands for two periods, so opening it clears both.
          { markRead: (row: ScheduleRow) => Object.values(row.rates ?? {}).forEach((period) => period && isRowUnread.markRead(period)) },
        )}
        caption="Commission Rate Schedule"
        emptyText="No rates match the current filters."
        getRowId={(row) => row.id}
        onRowOpen={(row) => row.period && setDetailId(row.period.id)}
        getRowLabel={(row) => row.period ? `Open rate period for ${periodName(row.period)}` : "Open rate"}
        rowActions={(row) => {
          const pair = ratePair(row);
          // Without a matching pair (one rate only, or different dates) each rate keeps its own actions.
          const actions = pair ? pairActions(pair) : row.rates
            ? Object.values(row.rates).flatMap((period) => period
              ? periodActions(period).map((action) => ({
                ...action,
                key: `${period.id}:${action.key}`,
                label: Object.values(row.rates ?? {}).filter(Boolean).length > 1
                  ? `${action.key === "edit" ? "Edit" : "Remove"} ${period.role}` : action.label,
              })) : [])
            : [];
          return actions.length && row.period ? <RowActionsMenu itemName={periodName(row.period)} extraItems={actions} /> : undefined;
        }}
      />
      <RecordDetailsSheet
        open={detail !== null}
        onClose={() => setDetailId(null)}
        title={detailPair ? pairName(detailPair) : detail ? periodName(detail) : "Rate Period"}
        subtitle={detail ? "Commission Rate Schedule" : undefined}
        badge={detail ? <PeriodStatusBadge period={detail} today={today} /> : undefined}
        icon={<CalendarRange />}
        sections={detail ? [
          {
            title: "Rate Period",
            content: <ReadOpenedRecord type="commission-rate-period" id={detail.id} />,
            rows: [
              { label: "Product", value: PRODUCT_LABELS[detail.product] },
              { label: "Position", value: positionLabel(detail.designation) },
              ...(detailPair
                ? detailPair.map((period) => ({ label: `${commissionRoleLabel(period.role)} (${period.role}) rate`, value: formatBasisPoints(period.rateBp) }))
                : [
                  { label: "Commission type", value: `${commissionRoleLabel(detail.role)} (${detail.role})` },
                  { label: "Rate", value: formatBasisPoints(detail.rateBp) },
                ]),
              { label: "Effective from", value: formatDate(detail.effectiveFrom) },
              { label: "Effective until", value: detail.effectiveUntil ? formatDate(detail.effectiveUntil) : "Open-ended" },
              { label: "Status", value: <PeriodStatusBadge period={detail} today={today} /> },
            ],
          },
          {
            title: "How It Applies",
            rows: [
              { label: "Applies to", value: "New numbers issued in these dates. Seller overrides come first.", wide: true },
              { label: "Issued sales", value: "Keep their rates.", wide: true },
              ...(ratePeriodStatus(detail, today) === "expired"
                ? [{ label: "Read-only", value: "Expired periods cannot be edited or removed. Add a new period for a later date instead.", wide: true }]
                : []),
            ],
          },
        ] : []}
        footer={detail && isEditable(detail) ? <DetailActions actions={footerActions(detail)} /> : undefined}
      />
      {canManage && adding ? (
        <RatePeriodDialog key="new" periods={periods} onClose={() => setAdding(false)} />
      ) : null}
      {canManage && editing ? (
        <RatePeriodDialog key={`edit:${editing.id}`} periods={periods} initial={editing} onClose={() => setEditing(null)} />
      ) : null}
      {canManage && editingPair ? (
        <RatePairDialog key={editingPair[0].id} periods={periods} pair={editingPair} onClose={() => setEditingPair(null)} />
      ) : null}
      {confirmation}
    </section>
  );
}

function RatePairDialog({ periods, pair, onClose }: {
  periods: readonly CommissionRatePeriod[];
  pair: RatePair;
  onClose: () => void;
}) {
  const editPair = useEditRatePair();
  const [rates, setRates] = useState(pair.map((period) => String(period.rateBp / 100)));
  const [effectiveFrom, setEffectiveFrom] = useState(pair[0].effectiveFrom);
  const [effectiveUntil, setEffectiveUntil] = useState(pair[0].effectiveUntil ?? "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();

  const submit = async () => {
    setError(undefined);
    const parsed = rates.map((rate) => (rate.trim() ? parseCommissionRate(rate) : null));
    if (parsed.some((rateBp) => rateBp === null)) {
      setError("Enter both commission rates from 0% to 100% with at most two decimals.");
      return;
    }
    if (!effectiveFrom) {
      setError("Enter an effective-from date.");
      return;
    }
    const until = effectiveUntil.trim() || null;
    const candidates = pair.map((period, index) => ({ ...period, rateBp: parsed[index]!, effectiveFrom, effectiveUntil: until }));
    const problem = candidates.map((candidate) => ratePeriodProblem(candidate, periods)).find(Boolean);
    if (problem) {
      setError(problem);
      return;
    }
    if (ratePeriodStatus(candidates[0], manilaToday()) === "expired") {
      setError("This change would make the period expired and read-only. Set Effective until to today or later, or remove the period instead.");
      return;
    }
    try {
      await editPair.mutateAsync({
        periods: candidates.map(({ id, version, rateBp }) => ({ id, version, rateBp })),
        effectiveFrom,
        effectiveUntil: until,
        reason: reason.trim() || undefined,
      });
      toast.success("Rates saved.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the rates.");
    }
  };

  return (
    <FormDialog
      open
      title="Edit Rates"
      description={`${PRODUCT_LABELS[pair[0].product]} · ${positionLabel(pair[0].designation)}. Changes apply only to future number issuances; issued sales keep their frozen rates.`}
      submitText="Save Rates"
      pending={editPair.isPending}
      error={error}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      {pair.map((period) => <ReadOpenedRecord key={period.id} type="commission-rate-period" id={period.id} />)}
      <div className="tw:grid tw:gap-3 tw:sm:grid-cols-2">
        {pair.map((period, index) => (
          <PercentField placeholder="5" key={period.id} label={`${COMMISSION_ROLE_LABELS[period.role]} (${period.role}) %`} required value={rates[index]}
            onChange={(value) => { setRates((current) => current.map((rate, i) => (i === index ? value : rate))); setError(undefined); }} />
        ))}
      </div>
      <p className="tw:text-xs tw:text-muted-foreground">Leave Effective until blank for an open-ended period. Both dates are inclusive.</p>
      <div className="tw:grid tw:gap-3 tw:sm:grid-cols-2">
        <StandardDateField label="Effective from" required value={effectiveFrom}
          onChange={(value) => { setEffectiveFrom(value); setError(undefined); }} />
        <StandardDateField label="Effective until" value={effectiveUntil}
          onChange={(value) => { setEffectiveUntil(value); setError(undefined); }} />
      </div>
      <TextField
        label="Reason"
        value={reason}
        maxLength={500}
        onChange={setReason}
        placeholder="Why are these rates being updated?"
        hint="Optional. Logged with the change."
      />
    </FormDialog>
  );
}

type ScheduleGap = { key: CommissionRateKey; from: string; to: string | null };

/** One-line gap warning; the missing dates open in a popup. */
function ScheduleGaps({ gaps, periods, today, onAdd }: { gaps: ScheduleGap[]; periods: readonly CommissionRatePeriod[]; today: string; onAdd?: () => void }) {
  const [open, setOpen] = useState(false);
  const { from, key } = gaps[0];
  const product = gaps.every((gap) => gap.key.product === key.product) ? PRODUCT_LABELS[key.product] : null;
  // Every gap is the same open-ended one: the schedule simply runs out on one date.
  const runsOut = product !== null && gaps.every((gap) => gap.to === null && gap.from === from);
  const title = runsOut
    ? `${product} rates ${from > today ? "end" : "ended"} ${formatDate(addDaysToDate(from, -1))}`
    : "Rate schedule has gaps";
  const positions = [...new Map(gaps.map((gap) => [`${gap.key.product}:${gap.key.designation}`, gap.key])).values()];
  const missing = (position: CommissionRateKey, role: CommissionRole) => {
    const own = gaps.filter((gap) => gap.key.product === position.product && gap.key.designation === position.designation && gap.key.role === role);
    if (!own.length) {
      // A rate that was never set has no gap entry; it must not read as covered.
      const set = periods.some((period) => period.product === position.product && period.designation === position.designation && period.role === role);
      return <span className="tw:text-muted-foreground">{set ? "—" : "No rate"}</span>;
    }
    return (
      <div className="tw:flex tw:flex-col tw:items-start tw:gap-1">
        {own.map((gap) => (
          <span key={gap.from} className="tw:rounded-full tw:bg-warning/12 tw:px-2.5 tw:py-1 tw:text-xs tw:font-semibold tw:text-warning">
            {runsOut ? "Missing" : `${formatDate(gap.from)}${gap.to ? ` to ${formatDate(gap.to)}` : " onward"}`}
          </span>
        ))}
      </div>
    );
  };

  return (
    <div role="note" className="tw:flex tw:flex-wrap tw:items-center tw:gap-3 tw:rounded-xl tw:border tw:border-warning/30 tw:bg-warning/10 tw:px-4 tw:py-2">
      <TriangleAlert aria-hidden="true" className="tw:size-5 tw:shrink-0 tw:text-warning" />
      <p className="tw:min-w-0 tw:flex-1 tw:text-sm tw:font-semibold">{title}</p>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>View {gaps.length === 1 ? "1 gap" : `${gaps.length} gaps`}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="tw:max-h-[85vh] tw:gap-5 tw:overflow-y-auto tw:p-6 tw:sm:max-w-2xl">
          <DialogHeader className="tw:flex-row tw:items-start tw:gap-4 tw:pr-8">
            <span aria-hidden="true" className="tw:flex tw:size-11 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-full tw:bg-warning/12 tw:text-warning">
              <TriangleAlert className="tw:size-5" />
            </span>
            <div className="tw:flex tw:flex-col tw:gap-1.5">
              <DialogTitle className="tw:text-xl tw:font-semibold">{product ? `${product} rate gaps` : "Rate gaps"}</DialogTitle>
              <DialogDescription>
                {runsOut ? <>No rate from <strong className="tw:font-semibold tw:text-foreground">{formatDate(from)} onward</strong>. </> : "Some dates have no rate. "}
                Numbers cannot be issued then unless the seller has an approved override.
              </DialogDescription>
            </div>
          </DialogHeader>
          <div className="tw:overflow-x-auto tw:rounded-xl tw:border tw:border-border">
            <table className="tw:w-full tw:text-left tw:text-sm">
              <thead className="tw:bg-muted tw:text-muted-foreground">
                <tr>
                  <th scope="col" className="tw:px-4 tw:py-2.5 tw:font-semibold">Position</th>
                  {ROLES.map((role) => <th key={role} scope="col" className="tw:px-4 tw:py-2.5 tw:font-semibold">{COMMISSION_ROLE_LABELS[role]} ({role})</th>)}
                </tr>
              </thead>
              <tbody>
                {positions.map((position) => (
                  <tr key={`${position.product}:${position.designation}`} className="tw:border-t tw:border-border tw:even:bg-muted/40">
                    <th scope="row" className="tw:px-4 tw:py-3 tw:font-semibold">
                      {product ? positionLabel(position.designation) : `${PRODUCT_LABELS[position.product]} · ${positionLabel(position.designation)}`}
                    </th>
                    {ROLES.map((role) => <td key={role} className="tw:px-4 tw:py-3">{missing(position, role)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <DialogFooter showAllActions className="tw:-mx-6 tw:-mb-6 tw:px-6">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Close</Button>
            {onAdd ? <Button type="button" onClick={() => { setOpen(false); onAdd(); }}>Add Period</Button> : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RatePeriodDialog({ periods, initial, onClose }: {
  periods: readonly CommissionRatePeriod[];
  initial?: CommissionRatePeriod;
  onClose: () => void;
}) {
  const createPeriod = useCreateRatePeriod();
  const editPeriod = useEditRatePeriod();
  const [product, setProduct] = useState<CommissionProduct>(initial?.product ?? "VIP");
  const [designation, setDesignation] = useState<Designation | undefined>(initial?.designation);
  const [role, setRole] = useState<CommissionRole>(initial?.role ?? "DSC");
  const [rate, setRate] = useState(initial ? String(initial.rateBp / 100) : "");
  const [effectiveFrom, setEffectiveFrom] = useState(initial?.effectiveFrom ?? "");
  const [effectiveUntil, setEffectiveUntil] = useState(initial?.effectiveUntil ?? "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();

  const rateBp = rate.trim() ? parseCommissionRate(rate) : null;
  const candidate: CommissionRatePeriodInput | null = designation && effectiveFrom && rateBp !== null
    ? { id: initial?.id, product, designation, role, rateBp, effectiveFrom, effectiveUntil: effectiveUntil.trim() || null }
    : null;
  const liveProblem = candidate ? ratePeriodProblem(candidate, periods) : null;
  const overlapProblem = liveProblem?.includes("overlaps") ? liveProblem : null;
  const expireMessage = "This change would make the period expired and read-only. Set Effective until to today or later, or remove the period instead.";
  const expireProblem = initial && candidate && !liveProblem && ratePeriodStatus(candidate, manilaToday()) === "expired" ? expireMessage : null;

  const submit = async () => {
    setError(undefined);
    if (!designation) {
      setError("Choose a position.");
      return;
    }
    if (rateBp === null) {
      setError("Enter a commission rate from 0% to 100% with at most two decimals.");
      return;
    }
    if (!effectiveFrom) {
      setError("Enter an effective-from date.");
      return;
    }
    const periodInput: CommissionRatePeriodInput = {
      id: initial?.id,
      product,
      designation,
      role,
      rateBp,
      effectiveFrom,
      effectiveUntil: effectiveUntil.trim() || null,
    };
    const problem = ratePeriodProblem(periodInput, periods);
    if (problem) {
      setError(problem);
      return;
    }
    if (initial && ratePeriodStatus(periodInput, manilaToday()) === "expired") {
      setError(expireMessage);
      return;
    }
    try {
      if (initial) {
        await editPeriod.mutateAsync({
          id: initial.id,
          period: {
            product,
            designation,
            role,
            rateBp,
            effectiveFrom,
            effectiveUntil: periodInput.effectiveUntil,
            version: initial.version,
            reason: reason.trim() || undefined,
          },
        });
        toast.success("Rate period saved.");
      } else {
        await createPeriod.mutateAsync({
          product,
          designation,
          role,
          rateBp,
          effectiveFrom,
          effectiveUntil: periodInput.effectiveUntil,
          reason: reason.trim() || undefined,
        });
        toast.success("Rate period added.");
      }
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the rate period.");
    }
  };

  return (
    <FormDialog
      open
      title={initial ? "Edit Rate Period" : "Add Period"}
      description={initial
        ? "Update this rate period. Expired periods are read-only. Changes apply only to future number issuances; issued sales keep their frozen rates."
        : "New numbers issued in this period use this rate unless an approved override applies."}
      submitText={initial ? "Save Rate Period" : "Add Period"}
      pending={createPeriod.isPending || editPeriod.isPending}
      error={error}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      {initial ? <ReadOpenedRecord type="commission-rate-period" id={initial.id} /> : null}
      <div className="tw:grid tw:gap-3 tw:sm:grid-cols-2">
        <SelectField label="Product" required value={product} options={PRODUCTS.map((value) => ({ value, label: PRODUCT_LABELS[value] }))}
          onChange={(value) => { setProduct(value); setError(undefined); }} />
        <SelectField label="Position" required value={designation} placeholder="Choose a position"
          options={POSITIONS.map((value) => ({ value, label: positionLabel(value) }))}
          onChange={(value) => { setDesignation(value || undefined); setError(undefined); }} />
      </div>
      <div className="tw:grid tw:gap-3 tw:sm:grid-cols-2">
        <SelectField label="Commission type" required value={role}
          options={ROLES.map((value) => ({ value, label: COMMISSION_ROLE_LABELS[value] }))}
          onChange={(value) => { setRole(value); setError(undefined); }} />
        <PercentField label="Rate (%)" required value={rate} hint="Enter 0 for an approved zero. Up to two decimals."
          onChange={(value) => { setRate(value); setError(undefined); }} />
      </div>
      <p className="tw:text-xs tw:text-muted-foreground">Leave Effective until blank for an open-ended period. Both dates are inclusive.</p>
      <div className="tw:grid tw:gap-3 tw:sm:grid-cols-2">
        <StandardDateField label="Effective from" required value={effectiveFrom}
          onChange={(value) => { setEffectiveFrom(value); setError(undefined); }} />
        <StandardDateField label="Effective until" value={effectiveUntil}
          onChange={(value) => { setEffectiveUntil(value); setError(undefined); }} />
      </div>
      {overlapProblem ? (
        <InfoNote tone="warning" title="Overlapping Period">
          {overlapProblem} Choose different dates.
        </InfoNote>
      ) : null}
      {expireProblem ? (
        <InfoNote tone="warning" title="Already Expired">
          {expireProblem}
        </InfoNote>
      ) : null}
      <TextField
        label="Reason"
        value={reason}
        maxLength={500}
        onChange={setReason}
        placeholder="Why is this rate period being added or updated?"
        hint="Optional. Logged with the change."
      />
    </FormDialog>
  );
}
