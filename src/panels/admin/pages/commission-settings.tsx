"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useSaveVipPositionRate } from "@/data/business-queries";
import { parseCommissionRate } from "@/modules/commissions/rules";
import { COMMISSION_ROLE_LABELS, type CommissionRole, type VipPositionRate } from "@/modules/commissions/types";
import type { Designation } from "@/modules/organization/types";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { RowActionsMenu, type RowActionItem } from "@/shared/components/modern/row-menu";
import { Pencil } from "lucide-react";
import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";
import { SelectField, TextField } from "@/shared/forms/modern";
import { formatBasisPoints } from "@/shared/lib/money";
import { Button } from "@/shared/ui/button";
import { designationLabel } from "@/modules/sales-network/display";

const POSITIONS: Designation[] = ["SVD", "SSM", "SM", "OST"];
const COMMISSION_TYPES = Object.entries(COMMISSION_ROLE_LABELS).map(([value, label]) => ({ value, label }));
const columns: ColumnDef<VipPositionRate, unknown>[] = [
  { header: "Position", cell: ({ row }) => designationLabel(row.original.designation) },
  { header: "Commission Type", cell: ({ row }) => COMMISSION_ROLE_LABELS[row.original.role] },
  { header: "Approved Standard", cell: ({ row }) => formatBasisPoints(row.original.rateBp) },
  { header: "Approval Reference", accessorKey: "approvalReference" },
];

const positionRateId = (row: VipPositionRate) => `VIP-${row.designation}-${row.role}`;

export function CommissionPositionRateSettings({ rates }: { rates: VipPositionRate[] }) {
  // true: a new standard; a row: edit that standard.
  const [editing, setEditing] = useState<boolean | VipPositionRate>(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const detail = rates.find((row) => positionRateId(row) === detailId);
  const isRowUnread = useUnreadRows("commission-position-rate", positionRateId);
  // The parent only mounts these settings for staff with commission.rates.manage.
  const standardActions = (rate: VipPositionRate): RowActionItem[] => [
    { key: "edit", label: "Edit Standard", icon: Pencil, tone: "warning", variant: "warning", onClick: () => { setEditing(rate); setDetailId(null); } },
  ];

  return (
    <section className="tw:mt-10 tw:space-y-3" aria-labelledby="commission-position-rates-heading">
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3">
        <div>
          <h2 id="commission-position-rates-heading" className="tw:text-lg tw:font-semibold">VIP Position Rates</h2>
          <p className="tw:text-sm tw:text-muted-foreground">Save a company-approved standard, then apply it to sellers whose service terms use it.</p>
        </div>

        <Button type="button" variant="outline" onClick={() => setEditing(true)}>Set Standard</Button>
      </div>
      <DataTable data={rates} columns={columns} caption="Approved VIP Position Rates"
        emptyText="No approved VIP position rates recorded." getRowId={positionRateId} showAllRows
        isRowUnread={isRowUnread} onRowOpen={(row) => setDetailId(positionRateId(row))}
        getRowLabel={(row) => `Open ${designationLabel(row.designation)} ${COMMISSION_ROLE_LABELS[row.role]} rate`}
        rowActions={(row) => <RowActionsMenu itemName={`${designationLabel(row.designation)} ${COMMISSION_ROLE_LABELS[row.role]}`} extraItems={standardActions(row)} />} />
      <RecordDetailsSheet open={detail !== undefined} onClose={() => setDetailId(null)} title="VIP Position Rate"
        footer={detail ? <DetailActions actions={standardActions(detail)} /> : undefined}
        sections={detail ? [{
          content: <ReadOpenedRecord type="commission-position-rate" id={positionRateId(detail)} />,
          rows: [
            { label: "Position", value: designationLabel(detail.designation) },
            { label: "Commission type", value: COMMISSION_ROLE_LABELS[detail.role] },
            { label: "Approved standard", value: formatBasisPoints(detail.rateBp) },
            { label: "Approval reference", value: detail.approvalReference, wide: true },
          ],
        }] : []} />
      {editing ? <SetPositionRateDialog rates={rates} initial={editing === true ? undefined : editing} onClose={() => setEditing(false)} /> : null}
    </section>
  );
}

function SetPositionRateDialog({ rates, initial, onClose }: { rates: VipPositionRate[]; initial?: VipPositionRate; onClose: () => void }) {
  const save = useSaveVipPositionRate();
  const [designation, setDesignation] = useState<Designation | "">(initial?.designation ?? "");
  const [role, setRole] = useState<CommissionRole>(initial?.role ?? "DSC");
  const [rate, setRate] = useState(initial ? String(initial.rateBp / 100) : "");
  // A changed standard needs its own approval reference, so the old one is not carried over.
  const [approvalReference, setApprovalReference] = useState("");
  const [error, setError] = useState<string>();
  const current = rates.find((item) => item.designation === designation && item.role === role);

  return (
    <FormDialog open title={initial ? "Edit Approved VIP Standard" : "Set Approved VIP Standard"} submitText="Save Standard" pending={save.isPending} error={error} onClose={onClose}
      onSubmit={() => {
        const rateBp = parseCommissionRate(rate);
        if (!designation || rateBp === null || !approvalReference.trim()) {
          setError("Choose a position, enter the approved rate, and enter its approval reference.");
          return;
        }
        void save.mutateAsync({ designation, role, rateBp, approvalReference }).then(() => {
          toast.success("VIP standard saved.");
          onClose();
        }).catch((failure: Error) => setError(failure.message));
      }}>
      <SelectField label="Seller position" required disabled={Boolean(initial)} value={designation} onChange={(value) => setDesignation(value as Designation)}
        options={POSITIONS.map((position) => ({ value: position, label: designationLabel(position) }))} />
      <SelectField label="Commission type" required disabled={Boolean(initial)} value={role} onChange={(value) => setRole(value as CommissionRole)} options={COMMISSION_TYPES} />
      {current ? <p className="tw:text-sm tw:text-muted-foreground">Current standard {formatBasisPoints(current.rateBp)} ({current.approvalReference}). Changes apply to later adoptions; sellers already on a rate keep it.</p> : null}
      <TextField label="Approved standard (%)" required inputMode="decimal" value={rate} onChange={setRate} />
      <TextField label="Approval reference" required value={approvalReference} onChange={setApprovalReference} hint={initial ? "Enter the reference that approves this change." : undefined} />
    </FormDialog>
  );
}
