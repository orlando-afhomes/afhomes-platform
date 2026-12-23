"use client";

import { useState } from "react";
import { Pencil, Percent, Trash2 } from "lucide-react";
import type { AllowanceRateRow } from "@/data/contracts/allowance-rates";
import { AdminSectionHeading } from "@/shared/components/admin";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { QueryState } from "@/shared/components/modern/query-state";
import { RowActionsMenu } from "@/shared/components/modern/row-menu";
import { designationLabel } from "@/modules/sales-network/display";
import { formatBasisPoints, formatPeso } from "@/shared/lib/money";
import { Button } from "@/shared/ui/button";
import { PeriodBadge, POSITIONS, RateDialog, monthLabel, periodLabel, useAllowanceRates, type RateTarget } from "../components/rate-dialog";

const POSITION_FILTERS = [{ value: "all", label: "All positions" }, ...POSITIONS.map((value) => ({ value, label: value }))];
const STATUS_FILTERS = [
  { value: "all", label: "All statuses" }, { value: "active", label: "Active" },
  { value: "scheduled", label: "Scheduled" }, { value: "expired", label: "Expired" },
];

export function AllowanceRatesPanel() {
  const query = useAllowanceRates();
  const [position, setPosition] = useState("all");
  const [status, setStatus] = useState("all");
  const [target, setTarget] = useState<Extract<RateTarget, { kind: "position" }> | null>(null);
  const view = query.data;
  const shown = (row: { position: string; status: string }) => (position === "all" || row.position === position) && (status === "all" || row.status === status);

  const actions = (name: string, row: { canEdit: boolean; canDelete: boolean }, open: (action: "edit" | "delete") => void) => (row.canEdit
    ? <RowActionsMenu itemName={name} extraItems={[
      { key: "edit", label: "Edit Period", icon: Pencil, tone: "warning", variant: "warning", onClick: () => open("edit") },
      ...(row.canDelete ? [{ key: "delete", label: "Delete Period", icon: Trash2, tone: "danger" as const, variant: "destructive" as const, onClick: () => open("delete") }] : []),
    ]} /> : undefined);

  // One column per allowance: what it pays, with the sales target that earns it underneath.
  const allowance = (header: string, amount: (terms: AllowanceRateRow["terms"]) => string, target: (terms: AllowanceRateRow["terms"]) => number): ColumnDef<AllowanceRateRow, unknown> => ({
    id: header, header,
    cell: ({ row: { original: { terms } } }) => <span className="tw:flex tw:flex-col tw:gap-1 tw:py-2">
      <span className="tw:text-base tw:font-semibold tw:tabular-nums">{amount(terms)}</span>
      <span className="tw:text-sm tw:text-muted-foreground tw:tabular-nums">Target {formatPeso(target(terms))}</span>
    </span>,
  });
  const positionColumns: ColumnDef<AllowanceRateRow, unknown>[] = [
    { id: "position", header: "Position", cell: ({ row }) => <span className="tw:flex tw:flex-col tw:gap-1">
      <span className="tw:text-base tw:font-bold">{row.original.position}</span>
      <span className="tw:text-sm tw:text-muted-foreground">{designationLabel(row.original.position)}</span>
    </span> },
    allowance("Basic Allowance (BA)", (terms) => formatPeso(terms.ba), (terms) => terms.baTarget),
    allowance("Performance Allowance (PA)", (terms) => formatPeso(terms.pa), (terms) => terms.paTarget),
    allowance("Performance Bonus (PB)", (terms) => formatBasisPoints(terms.pbRateBp), (terms) => terms.pbTarget),
    { id: "effective", header: "Effective", cell: ({ row }) => <span className="tw:flex tw:flex-col tw:items-start tw:gap-1.5">
      <span className="tw:text-sm tw:font-medium">{periodLabel(row.original, view!.positions.filter((item) => item.position === row.original.position))}</span>
      <PeriodBadge status={row.original.status} />
    </span> },
  ];

  return <section aria-label="Allowance rates" className="tw:flex tw:min-w-0 tw:flex-col tw:gap-4">
    <QueryState isLoading={query.isLoading} error={query.error} onRetry={() => void query.refetch()}>
      {view ? <>
        <FilterBar filters={[
          { label: "Position filter", value: position, onChange: setPosition, options: POSITION_FILTERS },
          { label: "Status filter", value: status, onChange: setStatus, options: STATUS_FILTERS },
        ]} />
        <AdminSectionHeading title="Position Rates" icon={Percent} description="What each position earns, and the monthly target needed to earn it. A period runs until the next one starts."
          actions={<Button type="button" onClick={() => setTarget({ kind: "position", action: "add" })}>Add Period</Button>} />
        <DataTable data={view.positions.filter(shown)} columns={positionColumns} caption="Position Rates" emptyText="No position rates match the current filters."
          getRowId={(row) => `${row.position}:${row.startMonth}`}
          rowActions={(row) => actions(`${row.position} ${row.startMonth ? monthLabel(row.startMonth) : "baseline"}`, row, (action) => setTarget({ kind: "position", action, row }))} />
        {target ? <RateDialog target={target} view={view} onClose={() => setTarget(null)} /> : null}
      </> : null}
    </QueryState>
  </section>;
}
