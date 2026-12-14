"use client";

import { useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { ClipboardList, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { useDeletePurgeRecords, usePurgeRecords, usePurgeSettings, useSetTestingMode } from "@/data/queries";
import { Switch } from "@/shared/ui/switch";
import type { PurgeRecordView } from "@/modules/data-cleanup/types";
import { Card, CardHeader, CardTitle, CardDescription, CardAction } from "@/shared/ui/card";
import { QueryState } from "@/shared/components/modern/query-state";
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
  const settings = usePurgeSettings();
  const changeMode = useSetTestingMode();
  const [confirmEnable, setConfirmEnable] = useState(false);
  const enabled = !settings.isError && settings.data?.testingMode === true;
  const saveMode = (value: boolean) => {
    void changeMode.mutateAsync(value).then(
      () => setConfirmEnable(false),
      (error: unknown) => notify.actionError(error, "Could not change permanent delete."),
    );
  };
  const records = usePurgeRecords();
  const removeNotes = useDeletePurgeRecords();
  const [noteToDelete, setNoteToDelete] = useState<PurgeRecordView | null>(null);
  const [clearingNotes, setClearingNotes] = useState(false);

  if (!enabled && noteToDelete) setNoteToDelete(null);
  if (!enabled && clearingNotes) setClearingNotes(false);

  const deleteNotes = (input: { ids?: string[]; all?: boolean }) => {
    void removeNotes.mutateAsync(input).then(
      (result) => toast.success(`${countLabel(result.deleted, "delete note")} removed.`, { description: "No audit entry and no new note was kept for this removal." }),
      (error: unknown) => notify.actionError(error, "Could not remove the delete notes."),
    );
  };

  return (
    <Card role="region" aria-label="Data Cleanup" className="tw:gap-0 tw:rounded-2xl tw:p-5 tw:sm:p-6">
      <Card className={enabled ? "tw:border-destructive/30 tw:bg-destructive/5" : "tw:border-primary/20 tw:bg-primary/5"}>
        <CardHeader className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-4">
          <div className="tw:flex tw:min-w-0 tw:flex-1 tw:basis-64 tw:items-start tw:gap-3">
            <span className={enabled ? "tw:grid tw:size-10 tw:shrink-0 tw:place-items-center tw:rounded-lg tw:bg-destructive/10 tw:text-destructive" : "tw:grid tw:size-10 tw:shrink-0 tw:place-items-center tw:rounded-lg tw:bg-primary/10 tw:text-primary"}>
              {enabled ? <ShieldAlert aria-hidden="true" className="tw:size-5" /> : <ShieldCheck aria-hidden="true" className="tw:size-5" />}
            </span>
            <div className="tw:min-w-0 tw:space-y-1">
              <CardTitle>Permanent Delete</CardTitle>
              <CardDescription>Controls permanent deletion of records, audit entries, and delete notes. Super Administrator only.</CardDescription>
            </div>
          </div>
          <CardAction className="tw:flex tw:flex-wrap tw:items-center tw:gap-3">
            <Badge variant={enabled ? "destructive" : "outline"} role="status">
              {changeMode.isPending ? "Saving…" : settings.isError ? "Unavailable" : !settings.data ? "Loading…" : enabled ? "On" : "Off"}
            </Badge>
            <Switch
              aria-label="Permanent Delete"
              className="tw:bg-muted-foreground tw:data-checked:bg-destructive"
              checked={enabled}
              disabled={!settings.data || settings.isError || changeMode.isPending}
              onCheckedChange={(value) => value ? setConfirmEnable(true) : saveMode(false)}
            />
            {settings.isError ? <Button type="button" variant="outline" onClick={() => void settings.refetch()}>Retry</Button> : null}
          </CardAction>
        </CardHeader>
      </Card>
      <ConfirmDialog open={confirmEnable} title="Enable permanent delete?" description="Super Administrators will be able to permanently delete records, audit entries, and delete notes." confirmText="Enable" danger pending={changeMode.isPending} onConfirm={() => saveMode(true)} onClose={() => setConfirmEnable(false)} />
      <div className="tw:mt-10 tw:flex tw:flex-col tw:gap-8">
        <div className="tw:flex tw:flex-col tw:gap-3">
          <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-2">
            <div>
              <h3 className="tw:flex tw:items-center tw:gap-2 tw:text-base tw:font-semibold">
                <ClipboardList aria-hidden="true" className="tw:size-5 tw:text-primary" /> Delete notes
              </h3>
              <p className="tw:text-sm tw:text-muted-foreground">One note per permanent delete. Removing a note keeps no record at all.</p>
            </div>
            {enabled && (records.data?.length ?? 0) > 0 ? (
              <Button type="button" variant="outline" className="tw:min-h-11 tw:text-destructive tw:sm:min-h-8" onClick={() => setClearingNotes(true)}>
                <Trash2 aria-hidden="true" /> Clear all notes
              </Button>
            ) : null}
          </div>
          <QueryState isLoading={records.isLoading} error={records.error} onRetry={() => void records.refetch()}>
          <DataTable
            caption="Permanent delete notes"
            data={records.data ?? []}
            columns={NOTE_COLUMNS}
            getRowId={(row) => row.id}
            emptyText="No permanent deletes recorded."
            rowActions={enabled ? (row) => (
              <RowActionsMenu
                itemName={`delete note for ${row.recordType}`}
                extraItems={[{ key: "delete-note", label: "Delete", tone: "danger", icon: Trash2, onClick: () => setNoteToDelete(row) }]}
              />
            ) : undefined}
          />
          </QueryState>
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
    </Card>
  );
}
