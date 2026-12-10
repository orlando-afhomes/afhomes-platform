"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { useCleanupCandidates, useDeletePurgeRecords, usePurgePreview, usePurgeRecords, usePurgeSettings, useRunPurge, useSetTestingMode } from "@/data/queries";
import { ApiRequestError } from "@/data/http/client";
import type { CleanupCandidate, CleanupCandidateType, PurgePreview, PurgeRecordView, PurgeType } from "@/modules/data-cleanup/types";
import { cleanupKey, partialRemoval } from "@/modules/data-cleanup/selection";
import { AdminSection } from "@/shared/components/admin";
import { DataTable } from "@/shared/components/modern/data-table";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { Money } from "@/shared/components/modern/money";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { RowActionsMenu } from "@/shared/components/modern/row-menu";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Switch } from "@/shared/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { formatDate } from "@/shared/lib/format-date";
import { cn } from "@/shared/lib/utils";

type CleanupType = Exclude<PurgeType, "audit">;

const CLEANUP_TYPES: CleanupType[] = ["customer", "receipt", "sale", "member", "staff"];
/** Children first: a customer cascade must not remove receipts or sales a later step still expects. */
const CLEANUP_DELETE_ORDER: CleanupType[] = ["receipt", "sale", "member", "staff", "customer"];
const TYPE_LABEL: Record<CleanupType, string> = { customer: "Customer", receipt: "Receipt", sale: "Sale", member: "Member", staff: "Staff" };
const BULK_CAP = 50;

type CleanupItem = CleanupCandidate & { key: string };

function removedTotal(rows: Record<string, number>): number {
  return Object.values(rows).reduce((sum, count) => sum + count, 0);
}

function chunks<T>(values: readonly T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) result.push(values.slice(index, index + size));
  return result;
}

type PreviewGroup = { type: CleanupType; plan: PurgePreview };

/** Sums the chunks of one record type; totals are never added across types because their cascades can overlap. */
function combinePreviews(type: CleanupType, plans: readonly PurgePreview[]): PurgePreview {
  const counts: Record<string, number> = {};
  for (const plan of plans) for (const [table, count] of Object.entries(plan.counts)) counts[table] = (counts[table] ?? 0) + count;
  return {
    type,
    recordIds: plans.flatMap((plan) => plan.recordIds),
    recordLabel: plans.map((plan) => plan.recordLabel).join(", "),
    counts,
    files: plans.reduce((sum, plan) => sum + plan.files, 0),
    moneyCentavos: plans.reduce((sum, plan) => sum + plan.moneyCentavos, 0),
    vipNumbers: [...new Set(plans.flatMap((plan) => plan.vipNumbers))],
    closedMonths: [...new Set(plans.flatMap((plan) => plan.closedMonths))],
    warnings: [...new Set(plans.flatMap((plan) => plan.warnings))],
  };
}

/** Review, reason, then permanently delete the ticked records. Nothing is written to the cleanup audit log. */
function CleanupDeleteDialog({ items, open, onClose, onRemoved }: { items: readonly CleanupItem[]; open: boolean; onClose: () => void; onRemoved: (keys: readonly string[]) => void }) {
  const preview = usePurgePreview();
  const run = useRunPurge();
  const [groups, setGroups] = useState<PreviewGroup[] | null>(null);
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const groupsFor = (types: readonly CleanupType[]) =>
    types.map((type) => ({ type, ids: items.filter((item) => item.type === type).map((item) => item.id) })).filter((group) => group.ids.length > 0);

  const close = () => {
    if (working) return;
    setGroups(null);
    setReason("");
    setConfirmation("");
    setError(null);
    onClose();
  };

  const loadPreview = async () => {
    setError(null);
    setWorking(true);
    try {
      const result: PreviewGroup[] = [];
      const missingKeys: string[] = [];
      for (const group of groupsFor(CLEANUP_DELETE_ORDER)) {
        const parts: PurgePreview[] = [];
        for (const ids of chunks(group.ids, BULK_CAP)) {
          const part = await preview.mutateAsync({ type: group.type, ids });
          parts.push(part);
          missingKeys.push(...(part.missingRecordIds ?? []).map((id) => cleanupKey(group.type, id)));
        }
        if (parts.length > 0) {
          const combined = combinePreviews(group.type, parts);
          if (combined.recordIds.length > 0) result.push({ type: group.type, plan: combined });
        }
      }
      if (missingKeys.length > 0) onRemoved(missingKeys);
      if (result.length === 0) {
        notify.warning("Nothing left to delete.", "Those records were already removed. The selection was cleared.");
        onClose();
        return;
      }
      setGroups(result);
    } catch (failure) {
      notify.actionError(failure, "Preview failed.");
    } finally {
      setWorking(false);
    }
  };

  const remove = async () => {
    if (confirmation.trim() !== "DELETE") return setError("Type DELETE to confirm.");
    if (!reason.trim()) return setError("Provide a reason for this delete.");
    setError(null);
    setWorking(true);
    let deleted = 0;
    const failures: string[] = [];
    const removedKeys: string[] = [];
    try {
      // Children first, and one failed group never aborts the rest of the selection.
      for (const group of groupsFor(CLEANUP_DELETE_ORDER)) {
        for (const ids of chunks(group.ids, BULK_CAP)) {
          try {
            const note = await run.mutateAsync({ type: group.type, ids, confirmation: "DELETE", reason: reason.trim() });
            deleted += note.recordIds.length;
            removedKeys.push(...note.recordIds.map((id) => cleanupKey(group.type, id)));
          } catch (failure) {
            // The server reports exactly what committed before a partial failure; keep only that selected.
            const partial = failure instanceof ApiRequestError ? partialRemoval(group.type, failure) : null;
            if (partial) {
              deleted += partial.deleted;
              removedKeys.push(...partial.removedKeys);
              failures.push(`${partial.deleted} deleted, ${partial.remaining} still need a retry.`);
            } else {
              failures.push(failure instanceof Error ? failure.message : `Could not delete ${TYPE_LABEL[group.type].toLowerCase()} records.`);
            }
          }
        }
      }
    } finally {
      setWorking(false);
    }
    if (removedKeys.length > 0) onRemoved(removedKeys);
    if (deleted > 0) {
      toast.success(`${deleted} record(s) permanently deleted.`, { description: "No cleanup audit entry was written; a delete note is kept below. A closed-month change stays audited." });
    }
    if (failures.length > 0) {
      const remaining = Math.max(0, items.length - removedKeys.length);
      notify.warning("Some records were not deleted.", `${failures[0]} ${remaining} selected record(s) remain; open Delete selected to try them again.`);
    }
    setGroups(null);
    setReason("");
    setConfirmation("");
    setError(null);
    onClose();
  };

  const closedMonths = [...new Set((groups ?? []).flatMap((group) => group.plan.closedMonths))];
  const warnings = [...new Set((groups ?? []).flatMap((group) => group.plan.warnings))];

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? close() : undefined)}>
      <DialogContent className="tw:sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Permanently delete {items.length} selected record(s)?</DialogTitle>
          <DialogDescription>This is the Testing-mode delete. Linked rows and files go with each record. It cannot be undone. No cleanup audit entry is kept; a delete note records the cleanup until you remove it. A closed-month change stays audited.</DialogDescription>
        </DialogHeader>
        {!groups ? (
          <div className="tw:flex tw:flex-col tw:gap-4">
            <InfoNote title="Preview first">The preview lists every linked row, money, VIP Number, closed month and file before anything is deleted.</InfoNote>
            <DialogFooter>
              <Button type="button" variant="outline" className="tw:min-h-11 tw:sm:min-h-8" onClick={close}>Cancel</Button>
              <Button type="button" variant="destructive" loading={working} className="tw:min-h-11 tw:sm:min-h-8" onClick={() => void loadPreview()}>Preview delete</Button>
            </DialogFooter>
          </div>
        ) : (
          <form className="tw:flex tw:flex-col tw:gap-4" noValidate onSubmit={(event) => { event.preventDefault(); void remove(); }}>
            <InfoNote title="Counted per record type">Linked rows shared by two selected types are not added together here, so the totals stay exact.</InfoNote>
            <div className="tw:flex tw:max-h-60 tw:flex-col tw:gap-3 tw:overflow-auto">
              {groups.map(({ type, plan }) => (
                <section key={type} aria-label={`${TYPE_LABEL[type]} preview`} className="tw:rounded-lg tw:border tw:border-border">
                  <h3 className="tw:border-b tw:border-border tw:bg-(--color-bg-subtle) tw:px-3 tw:py-2 tw:text-sm tw:font-semibold">{TYPE_LABEL[type]}</h3>
                  <table className="tw:w-full tw:text-sm">
                    <caption className="tw:sr-only">Linked rows removed with the selected {TYPE_LABEL[type].toLowerCase()} records</caption>
                    <tbody>
                      {Object.entries(plan.counts).filter(([, count]) => count > 0).map(([table, count]) => (
                        <tr key={table} className="tw:border-b tw:border-border last:tw:border-0">
                          <th scope="row" className="tw:px-3 tw:py-2 tw:text-left tw:font-medium">{table}</th>
                          <td className="tw:px-3 tw:py-2 tw:text-right">{count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="tw:flex tw:flex-wrap tw:gap-4 tw:border-t tw:border-border tw:px-3 tw:py-2 tw:text-sm">
                    <span>Files: {plan.files}</span>
                    <span>Money: <Money value={plan.moneyCentavos} /></span>
                    <span>VIP Numbers: {plan.vipNumbers.length ? plan.vipNumbers.join(", ") : "None"}</span>
                  </div>
                </section>
              ))}
            </div>
            {closedMonths.length ? <InfoNote tone="warning" title="Closed months affected">Deleting touches {closedMonths.join(", ")}. The closed-month change stays audited.</InfoNote> : null}
            {warnings.map((warning) => <InfoNote key={warning} title="Warning">{warning}</InfoNote>)}
            <div className="tw:flex tw:flex-col tw:gap-1.5">
              <Label htmlFor="cleanup-delete-confirmation">Type DELETE to confirm <span aria-hidden="true">*</span></Label>
              <Input id="cleanup-delete-confirmation" value={confirmation} onChange={(event) => { setConfirmation(event.target.value); setError(null); }} aria-required="true" />
            </div>
            <div className="tw:flex tw:flex-col tw:gap-1.5">
              <Label htmlFor="cleanup-delete-reason">Reason <span aria-hidden="true">*</span></Label>
              <Textarea id="cleanup-delete-reason" rows={3} value={reason} onChange={(event) => { setReason(event.target.value); setError(null); }} aria-required="true" />
            </div>
            {error ? <p role="alert" className="tw:text-sm tw:text-destructive">{error}</p> : null}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={working} className="tw:min-h-11 tw:sm:min-h-8" onClick={close}>Cancel</Button>
              <Button type="submit" variant="destructive" loading={working} className="tw:min-h-11 tw:sm:min-h-8">Delete permanently</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

const NOTE_COLUMNS: ColumnDef<PurgeRecordView, unknown>[] = [
  { id: "when", header: "When", cell: ({ row }) => formatDate(row.original.occurredAt.slice(0, 10)) },
  { id: "type", header: "Record", cell: ({ row }) => <Badge variant="outline">{row.original.recordType}</Badge> },
  { id: "actor", header: "Deleted by", cell: ({ row }) => row.original.actorName ?? "—" },
  { id: "rows", header: "Rows", cell: ({ row }) => removedTotal(row.original.rowsRemoved) },
  { id: "files", header: "Files", cell: ({ row }) => row.original.filesRemoved },
  { id: "reason", header: "Reason", cell: ({ row }) => row.original.reason ?? "—" },
  { id: "failures", header: "Failures", cell: ({ row }) => (row.original.failures.length ? <Badge variant="destructive">{row.original.failures.length}</Badge> : "—") },
];

export function DataCleanupPanel() {
  const settings = usePurgeSettings();
  const records = usePurgeRecords();
  const setMode = useSetTestingMode();
  const removeNotes = useDeletePurgeRecords();
  const testingMode = settings.data?.testingMode ?? false;
  const canDelete = testingMode && settings.isSuccess;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [picked, setPicked] = useState<Map<string, CleanupItem>>(new Map());
  const [type, setType] = useState<CleanupCandidateType>("customer");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [noteToDelete, setNoteToDelete] = useState<PurgeRecordView | null>(null);
  const [clearingNotes, setClearingNotes] = useState(false);
  const candidates = useCleanupCandidates(type, search, page);
  const rows = useMemo<CleanupItem[]>(() => (candidates.data?.items ?? []).map((item) => ({ ...item, key: cleanupKey(item.type, item.id) })), [candidates.data]);
  const hasMore = candidates.data?.hasMore ?? false;

  const toggle = (next: boolean) => {
    void setMode.mutateAsync(next).then(
      () => toast.success(next ? "Testing mode is on." : "Testing mode is off.", { description: next ? "The Super Administrator can now permanently delete records." : "Every permanent delete is now refused." }),
      (error: unknown) => notify.actionError(error, "Testing mode change failed."),
    );
  };

  const changeSelection = (next: Set<string>) => {
    const map = new Map(picked);
    for (const key of next) {
      if (map.has(key)) continue;
      const row = rows.find((item) => item.key === key);
      if (row) map.set(key, row);
    }
    for (const key of [...map.keys()]) if (!next.has(key)) map.delete(key);
    setSelected(next);
    setPicked(map);
  };
  /** Drops only the records that were actually deleted, so a partial failure leaves a safe retry. */
  const removeFromSelection = (keys: readonly string[]) => {
    if (keys.length === 0) return;
    setSelected((current) => {
      const next = new Set(current);
      for (const key of keys) next.delete(key);
      return next;
    });
    setPicked((current) => {
      const next = new Map(current);
      for (const key of keys) next.delete(key);
      return next;
    });
  };
  const columns = useMemo<ColumnDef<CleanupItem, unknown>[]>(() => [
    { id: "type", header: "Type", cell: ({ row }) => <Badge variant="outline">{TYPE_LABEL[row.original.type]}</Badge> },
    { id: "record", header: "Record", cell: ({ row }) => <span className="tw:font-semibold">{row.original.record}</span> },
    { id: "detail", header: "Details", cell: ({ row }) => row.original.detail },
  ], []);

  const deleteNotes = (input: { ids?: string[]; all?: boolean }) => {
    void removeNotes.mutateAsync(input).then(
      (result) => toast.success(`${result.deleted} delete note(s) removed.`, { description: "No audit entry and no new note was kept for this removal." }),
      (error: unknown) => notify.actionError(error, "Could not remove the delete notes."),
    );
  };

  return (
    <AdminSection title="Data cleanup" description="Permanently remove test records. Super Administrator only, and only while Testing mode is on.">
      <div className="tw:flex tw:flex-col tw:gap-5">
        <label
          className={cn(
            "tw:flex tw:items-center tw:gap-4 tw:rounded-xl tw:border tw:p-4 tw:transition-colors",
            testingMode ? "tw:border-destructive/30 tw:bg-destructive/5" : "tw:border-border tw:bg-(--color-bg-subtle)",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "tw:flex tw:size-11 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-xl",
              testingMode ? "tw:bg-destructive/10 tw:text-destructive" : "tw:bg-(--color-brand-soft) tw:text-primary",
            )}
          >
            <Trash2 className="tw:size-5" />
          </span>
          <span className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col tw:gap-1">
            <span className="tw:text-sm tw:font-semibold tw:text-foreground">Permanent delete</span>
            <span className="tw:text-sm tw:text-muted-foreground">Turn this off when real users start. Deletes are not audited; only a closed-month change is.</span>
          </span>
          <span className="tw:flex tw:shrink-0 tw:items-center tw:gap-3">
            <span
              className={cn(
                "tw:inline-flex tw:items-center tw:gap-1.5 tw:rounded-full tw:border tw:px-2.5 tw:py-1 tw:text-xs tw:font-medium",
                testingMode ? "tw:border-destructive/30 tw:bg-destructive/10 tw:text-destructive" : "tw:border-border tw:bg-card tw:text-muted-foreground",
              )}
            >
              <span aria-hidden="true" className={cn("tw:size-1.5 tw:rounded-full", testingMode ? "tw:bg-destructive" : "tw:bg-(--color-text-muted)")} />
              {testingMode ? "On" : "Off"}
            </span>
            <Switch
              checked={testingMode}
              onCheckedChange={toggle}
              disabled={settings.isLoading || setMode.isPending}
              aria-label="Testing mode"
              className="tw:data-unchecked:bg-(--color-border-strong)"
            />
          </span>
        </label>

        <div className="tw:flex tw:flex-col tw:gap-3">
          <div>
            <h3 className="tw:text-base tw:font-semibold">Records</h3>
            <p className="tw:text-sm tw:text-muted-foreground">
              {canDelete ? "Choose a record type, then tick the records to remove." : "Turn on Testing mode to delete records."}
            </p>
          </div>
          <FilterBar
            search={search}
            onSearch={(value) => { setSearch(value); setPage(1); }}
            searchLabel="Search records"
            filters={[{ label: "Record type", value: type, onChange: (value) => { setType(value as CleanupCandidateType); setPage(1); }, options: CLEANUP_TYPES.map((value) => ({ value, label: TYPE_LABEL[value] })) }]}
          >
            {canDelete && selected.size > 0 ? (
              <Button type="button" variant="destructive" className="tw:min-h-11 tw:sm:min-h-8" onClick={() => setConfirmOpen(true)}>
                <Trash2 aria-hidden="true" /> Delete selected ({selected.size})
              </Button>
            ) : null}
          </FilterBar>
          <DataTable
            caption="Records available for permanent deletion"
            data={rows}
            columns={columns}
            getRowId={(row) => row.key}
            loading={candidates.isLoading}
            showAllRows
            emptyText={candidates.error ? "The records could not be loaded." : "No records match."}
            selection={canDelete ? { selected, onChange: changeSelection } : undefined}
          />
          <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
            <span className="tw:text-xs tw:text-muted-foreground">Page {page}{canDelete && selected.size > 0 ? ` · ${selected.size} selected` : ""}</span>
            <div className="tw:flex tw:gap-2">
              <Button type="button" variant="outline" className="tw:min-h-11 tw:sm:min-h-8" disabled={page <= 1 || candidates.isLoading} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</Button>
              <Button type="button" variant="outline" className="tw:min-h-11 tw:sm:min-h-8" disabled={!hasMore || candidates.isLoading} onClick={() => setPage((value) => value + 1)}>Next</Button>
            </div>
          </div>
        </div>

        <div className="tw:flex tw:flex-col tw:gap-3">
          <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-2">
            <div>
              <h3 className="tw:text-base tw:font-semibold">Delete notes</h3>
              <p className="tw:text-sm tw:text-muted-foreground">One note per permanent delete. Removing a note keeps no record at all.</p>
            </div>
            {canDelete && (records.data?.length ?? 0) > 0 ? (
              <Button type="button" variant="outline" className="tw:min-h-11 tw:text-destructive tw:sm:min-h-8" onClick={() => setClearingNotes(true)}>
                <Trash2 aria-hidden="true" /> Clear all notes
              </Button>
            ) : null}
          </div>
          <DataTable
            caption="Permanent delete notes"
            data={records.data ?? []}
            columns={NOTE_COLUMNS}
            getRowId={(row) => row.id}
            emptyText="No permanent deletes recorded."
            rowActions={canDelete ? (row) => (
              <RowActionsMenu
                itemName={`delete note for ${row.recordType}`}
                extraItems={[{ key: "delete-note", label: "Delete", tone: "danger", icon: Trash2, onClick: () => setNoteToDelete(row) }]}
              />
            ) : undefined}
          />
        </div>
      </div>

      <CleanupDeleteDialog
        items={[...picked.values()]}
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onRemoved={removeFromSelection}
      />
      <ConfirmDialog
        open={noteToDelete !== null}
        title="Permanently delete this delete note?"
        description="The note is removed with no audit entry and no replacement note."
        confirmText="Delete note"
        danger
        tone="destructive"
        pending={removeNotes.isPending}
        onConfirm={() => { if (noteToDelete) { deleteNotes({ ids: [noteToDelete.id] }); setNoteToDelete(null); } }}
        onClose={() => setNoteToDelete(null)}
      />
      <ConfirmDialog
        open={clearingNotes}
        title="Clear all delete notes?"
        description="Every note is removed with no audit entry and no replacement note."
        confirmText="Clear all notes"
        danger
        tone="destructive"
        pending={removeNotes.isPending}
        onConfirm={() => { deleteNotes({ all: true }); setClearingNotes(false); }}
        onClose={() => setClearingNotes(false)}
      />
    </AdminSection>
  );
}
