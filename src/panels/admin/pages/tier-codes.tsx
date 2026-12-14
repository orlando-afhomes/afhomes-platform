"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Ban, Info, Layers, Pencil, Power, Trash2 } from "lucide-react";
import { PurgeDialog } from "../components/purge-button";
import { toast } from "sonner";
import { useOperation, useVipProducts } from "@/data/business-queries";
import { useCreateTierLevel, useTierLevels, useUpdateTierLevel } from "@/data/tier-queries";
import type { TierLevelView } from "@/data/contracts/tier-level";
import { isHexColor, readableTextColor, TIER_COLOR_CHOICES, TIER_COLOR_OPTIONS } from "@/modules/vip/tier-levels";
import { NON_ACTIVE_TIER_CODES, type TierColorKey } from "@/modules/vip/types";
import { AdminSection } from "@/shared/components/admin";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { QueryState } from "@/shared/components/modern/query-state";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";
import { RowActionsMenu } from "@/shared/components/modern/row-menu";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { SelectField, TextField } from "@/shared/forms/modern";
import { Label } from "@/shared/ui/label";
import { cn } from "@/shared/lib/utils";
import { tierColor, tierLevelColor } from "../dashboard/dashboard-presentation";

type NonActiveTier = (typeof NON_ACTIVE_TIER_CODES)[number];

/** Plain-words reason a code is not available for new products. */
const WHY: Record<NonActiveTier["state"], string> = {
  historical: "Used before, kept for old records",
  reserved: "Held for future use",
};

/** Small pill with a dot in the tier's own color next to its text. Pass a product `code` or a `color` directly. */
export function TierChip({ code, color, children, className }: { code?: string; color?: string; children: ReactNode; className?: string }) {
  const resolved = color ?? tierColor(code ?? "");
  return (
    <span
      className={cn("tw:inline-flex tw:items-center tw:gap-1.5 tw:rounded-full tw:border tw:bg-card tw:px-2.5 tw:py-0.5 tw:text-xs tw:font-semibold tw:whitespace-nowrap tw:text-foreground tw:[print-color-adjust:exact]", className)}
      style={{ borderColor: resolved }}
    >
      <span aria-hidden="true" className="tw:size-2 tw:rounded-full" style={{ backgroundColor: resolved }} />
      {children}
    </span>
  );
}

const CUSTOM_COLOR = "__custom__";
const DEFAULT_CUSTOM_HEX = "#7c3aed";
/** The preset tokens as hex, for the filled preview chip and its readable text. */
const COLOR_PREVIEW_HEX: Record<string, string> = {
  bronze: "#9a5b2b",
  silver: "#8a939c",
  gold: "#b8891f",
  neutral: "#6b7280",
};

const colorOf = (colorKey: TierColorKey) => tierLevelColor(colorKey);
const colorLabel = (colorKey: TierColorKey) =>
  isHexColor(colorKey) ? colorKey : (TIER_COLOR_OPTIONS.find((item) => item.value === colorKey)?.label ?? colorKey);

const NON_ACTIVE_COLUMNS: ColumnDef<NonActiveTier, unknown>[] = [
  { id: "code", header: "Code", cell: ({ row }) => <span className="tw:font-semibold">{row.original.code}</span> },
  { id: "name", header: "Name", cell: ({ row }) => (row.original.state === "reserved" ? null : row.original.label) },
  { id: "why", header: "Why", cell: ({ row }) => WHY[row.original.state] },
];

/**
 * Tier levels tab of the VIP Products area. The area page owns the "Add tier level" button
 * (shown with `vip-products.manage`) and passes `adding` down.
 */
export function TierLevelsPanel({ adding, onCloseAdd }: { adding: boolean; onCloseAdd: () => void }) {
  const levels = useTierLevels();
  const isRowUnread = useUnreadRows("tier-level");
  const products = useVipProducts();
  const canManage = useOperation("vip-products.manage");
  const updateLevel = useUpdateTierLevel();
  const [purging, setPurging] = useState<{ type: "tierLevel"; id: string } | null>(null);
  const { confirmRun, dialog: confirmDialog } = useConfirmRun();
  const [editing, setEditing] = useState<TierLevelView | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);

  const detail = (levels.data ?? []).find((item) => item.id === detailId) ?? null;
  const productsOfDetail = (products.data ?? []).filter((item) => item.tierLevelId === detailId);

  const setStatus = (level: TierLevelView, status: "active" | "inactive") => {
    const verb = status === "inactive" ? "Deactivate" : "Activate";
    confirmRun({
      title: `${verb} ${level.name}?`,
      description: status === "inactive"
        ? "New products can no longer choose this card level. Products that already use it keep showing it."
        : "New products can choose this card level again.",
      confirmText: verb,
      danger: status === "inactive",
      tone: status === "inactive" ? "destructive" : "success",
      action: () => updateLevel.mutateAsync({ id: level.id, status }),
      successTitle: `${level.name} ${status === "inactive" ? "deactivated" : "activated"}.`,
      errorTitle: `${verb} failed.`,
    });
  };

  const columns = useMemo<ColumnDef<TierLevelView, unknown>[]>(
    () => [
      { id: "name", header: "Name", cell: ({ row }) => <span className="tw:font-semibold">{row.original.name}</span> },
      { id: "color", header: "Color", cell: ({ row }) => <TierChip color={colorOf(row.original.colorKey)}>{colorLabel(row.original.colorKey)}</TierChip> },
      { id: "products", header: "Products", cell: ({ row }) => String(row.original.productCount) },
      { id: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    ],
    [],
  );

  return (
    <div className="tw:flex tw:flex-col tw:gap-4">
      <QueryState isLoading={levels.isLoading} error={levels.error}>
        <DataTable
          data={levels.data ?? []}
          columns={columns}
          isRowUnread={isRowUnread}
          getRowId={(row) => row.id}
          emptyText="No card levels."
          caption="Card Levels"
          showAllRows
          onRowOpen={(row) => setDetailId(row.id)}
          getRowLabel={(row) => `Open ${row.name}`}
          rowActions={canManage ? (row) => (
            <RowActionsMenu
              itemName={row.name}
              onEdit={() => setEditing(row)}
              extraItems={[
                row.status === "active"
                  ? { key: "deactivate", label: "Deactivate", tone: "warning", icon: Ban, onClick: () => setStatus(row, "inactive") }
                  : { key: "activate", label: "Activate", tone: "success", icon: Power, onClick: () => setStatus(row, "active") },
                { key: "purge", label: "Delete", tone: "danger", icon: Trash2, onClick: () => setPurging({ type: "tierLevel", id: row.id }) },
              ]}
            />
          ) : undefined}
        />
      </QueryState>
      <AdminSection title="Not Available">
        <p role="note" className="tw:mb-4 tw:flex tw:items-start tw:gap-2 tw:rounded-lg tw:bg-info/10 tw:px-3 tw:py-2 tw:text-sm tw:text-foreground">
          <Info aria-hidden="true" className="tw:mt-0.5 tw:size-4 tw:shrink-0 tw:text-info" />
          These codes cannot be used for new products.
        </p>
        <DataTable data={[...NON_ACTIVE_TIER_CODES]} columns={NON_ACTIVE_COLUMNS} getRowId={(row) => row.code} emptyText="No codes." caption="Card Level Codes That Are Not Available" showAllRows />
      </AdminSection>
      {purging ? (
        <PurgeDialog
          type="tierLevel"
          recordId={purging.id}
          open
          onClose={() => setPurging(null)}
          onDone={() => setPurging(null)}
        />
      ) : null}
      <RecordDetailsSheet
        open={detail !== null}
        onClose={() => setDetailId(null)}
        title={detail?.name ?? "Card level"}
        icon={<Layers />}
        badge={detail ? <StatusBadge status={detail.status} /> : undefined}
        sections={detail ? [{
          title: "Card Level",
          content: <ReadOpenedRecord type="tier-level" id={detail.id} />,
          rows: [
            { label: "Name", value: detail.name },
            { label: "Color", value: <TierChip color={colorOf(detail.colorKey)}>{colorLabel(detail.colorKey)}</TierChip> },
            { label: "Sort order", value: String(detail.sortOrder) },
            { label: "Products", value: productsOfDetail.length > 0 ? productsOfDetail.map((item) => `${item.name} (${item.code})`).join(", ") : null, wide: true },
          ],
        }] : []}
        footer={detail && canManage ? <DetailActions actions={[
          detail.status === "inactive" && { key: "activate", label: "Activate", next: true, variant: "success", icon: Power, onClick: () => setStatus(detail, "active") },
          { key: "edit", label: "Edit Level", next: true, variant: "warning", icon: Pencil, onClick: () => { setEditing(detail); setDetailId(null); } },
          detail.status === "active" && { key: "deactivate", label: "Deactivate", variant: "destructive", icon: Ban, onClick: () => setStatus(detail, "inactive") },
        ]} /> : undefined}
      />
      {adding || editing ? (
        <TierLevelDialog
          key={editing?.id ?? "new-tier-level"}
          level={editing}
          onClose={() => { setEditing(null); onCloseAdd(); }}
        />
      ) : null}
      {confirmDialog}
    </div>
  );
}

/** Add or edit a tier level: name, color with a live preview, and where it sits in the list. */
function TierLevelDialog({ level, onClose }: { level: TierLevelView | null; onClose: () => void }) {
  const create = useCreateTierLevel();
  const update = useUpdateTierLevel();
  const [name, setName] = useState(level?.name ?? "");
  const [colorKey, setColorKey] = useState<TierColorKey>(level?.colorKey ?? "bronze");
  const [customColor, setCustomColor] = useState(level ? isHexColor(level.colorKey) : false);
  const [sortOrder, setSortOrder] = useState(level ? String(level.sortOrder) : "");
  const [error, setError] = useState<string | undefined>();
  const colorOptions = [
    ...TIER_COLOR_CHOICES.map((item) => ({ value: item.value, label: item.label })),
    // Neutral is legacy-only, shown when editing the level that still has it.
    ...(level?.colorKey === "neutral" ? [{ value: "neutral", label: "Neutral" }] : []),
    { value: CUSTOM_COLOR, label: "Custom" },
  ];
  const previewHex = customColor
    ? (isHexColor(colorKey) ? colorKey : undefined)
    : COLOR_PREVIEW_HEX[colorKey];
  const hexValue = colorKey.startsWith("#") ? (colorKey === "#" ? "" : colorKey) : "";

  const chooseColor = (value: string | null) => {
    if (!value) return;
    if (value === CUSTOM_COLOR) {
      setCustomColor(true);
      if (!isHexColor(colorKey)) setColorKey(DEFAULT_CUSTOM_HEX);
    } else {
      setCustomColor(false);
      setColorKey(value as TierColorKey);
    }
    setError(undefined);
  };

  const submit = async () => {
    if (customColor && !isHexColor(colorKey)) {
      setError("Enter a valid six-digit hex color, for example #7c3aed.");
      return;
    }
    const order = sortOrder.trim() === "" ? undefined : Number(sortOrder.trim());
    if (order !== undefined && (!Number.isInteger(order) || order < 1)) {
      setError("The sort order must be a whole number from 1.");
      return;
    }
    try {
      const savedColor = colorKey.toLowerCase() as TierColorKey;
      if (level) await update.mutateAsync({ id: level.id, name, colorKey: savedColor, sortOrder: order });
      else await create.mutateAsync({ name, colorKey: savedColor, sortOrder: order });
      toast.success(level ? "Saved." : "Added.", { description: name.trim() });
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save.");
    }
  };

  return (
    <FormDialog
      open
      title={level ? "Edit Level" : "Add Card Level"}
      description="Products choose one card level, such as Bronze or Platinum."
      submitText={level ? "Save" : "Add"}
      pending={create.isPending || update.isPending}
      error={error}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      {level ? <ReadOpenedRecord type="tier-level" id={level.id} /> : null}
      <TextField label="Name" required value={name} maxLength={40} onChange={(value) => { setName(value); setError(undefined); }} />
      <SelectField label="Color" required value={customColor ? CUSTOM_COLOR : colorKey} options={colorOptions} onChange={chooseColor} />
      {customColor ? (
        <div className="tw:grid tw:grid-cols-[5.5rem_minmax(0,1fr)] tw:items-end tw:gap-3">
          <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-1.5">
            <Label htmlFor="tier-level-color-picker">Color picker</Label>
            <input
              id="tier-level-color-picker"
              type="color"
              aria-label="Color picker"
              value={isHexColor(colorKey) ? colorKey : DEFAULT_CUSTOM_HEX}
              onChange={(event) => {
                setColorKey(event.target.value.toLowerCase() as TierColorKey);
                setError(undefined);
              }}
              className="tw:h-11 tw:w-full tw:cursor-pointer tw:rounded-lg tw:border tw:border-input tw:bg-card tw:p-1"
            />
          </div>
          <TextField
            id="tier-level-color-hex"
            label="Hex"
            required
            value={hexValue}
            maxLength={7}
            onChange={(value) => {
              const raw = value.startsWith("#") ? value : `#${value}`;
              setColorKey(raw.slice(0, 7).toLowerCase() as TierColorKey);
              setError(undefined);
            }}
            placeholder="#7c3aed"
            hint="Six digits, for example #7c3aed."
          />
        </div>
      ) : null}
      <p className="tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:text-sm tw:text-muted-foreground">
        Preview
        {previewHex ? (
          <span
            className="tw:inline-flex tw:items-center tw:rounded-full tw:px-3 tw:py-1 tw:text-sm tw:font-semibold"
            style={{ backgroundColor: previewHex, color: readableTextColor(previewHex) }}
          >
            {name.trim() || "Card level"}
          </span>
        ) : (
          <span className="tw:inline-flex tw:items-center tw:rounded-full tw:border tw:border-border tw:bg-card tw:px-3 tw:py-1 tw:text-sm tw:font-semibold tw:text-muted-foreground">
            {name.trim() || "Card level"}
          </span>
        )}
      </p>
      <TextField label="Sort order" inputMode="numeric" value={sortOrder} onChange={(value) => { setSortOrder(value); setError(undefined); }} hint={level ? "Lower numbers come first." : "Leave blank to put it last."} />
    </FormDialog>
  );
}
