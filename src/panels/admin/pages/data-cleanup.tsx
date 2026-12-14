"use client";

import { useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { useDeletePurgeRecords, usePurgeRecords } from "@/data/queries";
import type { PurgeRecordView } from "@/modules/data-cleanup/types";
import { AdminSection } from "@/shared/components/admin";
import { DataTable } from "@/shared/components/modern/data-table";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { RowActionsMenu } from "@/shared/components/modern/row-menu";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { formatDate } from "@/shared/lib/format-date";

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
 * Settings → Data Cleanup. Permanent deletes happen from each list screen's Delete
 * button (owner decision, 2026-12-13). This panel only holds the delete notes.
 */
export function DataCleanupPanel() {
  const records = usePurgeRecords();
  const removeNotes = useDeletePurgeRecords();
  const [noteToDelete, setNoteToDelete] = useState<PurgeRecordView | null>(null);
  const [clearingNotes, setClearingNotes] = useState(false);

  const deleteNotes = (input: { ids?: string[]; all?: boolean }) => {
    void removeNotes.mutateAsync(input).then(
      (result) => toast.success(`${countLabel(result.deleted, "delete note")} removed.`, { description: "No audit entry and no new note was kept for this removal." }),
      (error: unknown) => notify.actionError(error, "Could not remove the delete notes."),
    );
  };

  return (
    <AdminSection title="Data cleanup" description="Delete notes for every permanent delete. Super Administrator only.">
      <div className="tw:flex tw:flex-col tw:gap-8">
        <div className="tw:flex tw:flex-col tw:gap-3">
          <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-2">
            <div>
              <h3 className="tw:text-base tw:font-semibold">Delete notes</h3>
              <p className="tw:text-sm tw:text-muted-foreground">One note per permanent delete. Removing a note keeps no record at all.</p>
            </div>
            {(records.data?.length ?? 0) > 0 ? (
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
            rowActions={(row) => (
              <RowActionsMenu
                itemName={`delete note for ${row.recordType}`}
                extraItems={[{ key: "delete-note", label: "Delete", tone: "danger", icon: Trash2, onClick: () => setNoteToDelete(row) }]}
              />
            )}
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
