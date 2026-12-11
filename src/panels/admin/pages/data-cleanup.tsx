"use client";

import { useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { useDeletePurgeRecords, usePurgeRecords, usePurgeSettings, useSetTestingMode } from "@/data/queries";
import type { PurgeRecordView } from "@/modules/data-cleanup/types";
import { AdminSection } from "@/shared/components/admin";
import { DataTable } from "@/shared/components/modern/data-table";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { RowActionsMenu } from "@/shared/components/modern/row-menu";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Switch } from "@/shared/ui/switch";
import { formatDate } from "@/shared/lib/format-date";
import { cn } from "@/shared/lib/utils";

function removedTotal(rows: Record<string, number>): number {
  return Object.values(rows).reduce((sum, count) => sum + count, 0);
}

const countLabel = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

const NOTE_COLUMNS: ColumnDef<PurgeRecordView, unknown>[] = [
  { id: "when", header: "When", cell: ({ row }) => formatDate(row.original.occurredAt.slice(0, 10)) },
  { id: "type", header: "Record", cell: ({ row }) => <Badge variant="outline">{row.original.recordType}</Badge> },
  { id: "actor", header: "Deleted by", cell: ({ row }) => row.original.actorName ?? "—" },
  {
    id: "removed",
    header: "Removed",
    cell: ({ row }) => `${countLabel(removedTotal(row.original.rowsRemoved), "row")} · ${countLabel(row.original.filesRemoved, "file")}`,
  },
  {
    id: "reason",
    header: "Reason",
    cell: ({ row }) => (
      <span className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
        {row.original.reason ?? "—"}
        {row.original.failures.length ? <Badge variant="destructive">{row.original.failures.length} failure(s)</Badge> : null}
      </span>
    ),
  },
];

/**
 * Settings → Data Cleanup. The records themselves are deleted from their own
 * list screens (Customers, Sales, Sales Network, Staff, receipts, Audit Logs);
 * this panel only holds the Testing-mode switch and the delete notes.
 */
export function DataCleanupPanel() {
  const settings = usePurgeSettings();
  const records = usePurgeRecords();
  const setMode = useSetTestingMode();
  const removeNotes = useDeletePurgeRecords();
  const testingMode = settings.data?.testingMode ?? false;
  const canDelete = testingMode && settings.isSuccess;
  const [noteToDelete, setNoteToDelete] = useState<PurgeRecordView | null>(null);
  const [clearingNotes, setClearingNotes] = useState(false);

  const toggle = (next: boolean) => {
    void setMode.mutateAsync(next).then(
      () => toast.success(next ? "Testing mode is on." : "Testing mode is off.", { description: next ? "The Super Administrator can now permanently delete records from their list screens." : "Every permanent delete is now refused." }),
      (error: unknown) => notify.actionError(error, "Testing mode change failed."),
    );
  };

  const deleteNotes = (input: { ids?: string[]; all?: boolean }) => {
    void removeNotes.mutateAsync(input).then(
      (result) => toast.success(`${countLabel(result.deleted, "delete note")} removed.`, { description: "No audit entry and no new note was kept for this removal." }),
      (error: unknown) => notify.actionError(error, "Could not remove the delete notes."),
    );
  };

  return (
    <AdminSection title="Data cleanup" description="Permanently remove test records. Super Administrator only, and only while Testing mode is on.">
      <div className="tw:flex tw:flex-col tw:gap-8">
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
