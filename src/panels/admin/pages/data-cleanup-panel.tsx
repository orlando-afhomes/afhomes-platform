"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { usePurgeRecords, usePurgeSettings, useSetTestingMode } from "@/data/queries";
import type { PurgeRecordView } from "@/modules/data-cleanup/types";
import { AdminSection } from "@/shared/components/admin";
import { DataTable } from "@/shared/components/modern/data-table";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { Badge } from "@/shared/ui/badge";
import { Switch } from "@/shared/ui/switch";
import { formatDate } from "@/shared/lib/format-date";

function removedTotal(rows: Record<string, number>): number {
  return Object.values(rows).reduce((sum, count) => sum + count, 0);
}

const COLUMNS: ColumnDef<PurgeRecordView, unknown>[] = [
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
  const testingMode = settings.data?.testingMode ?? false;

  const toggle = (next: boolean) => {
    void setMode.mutateAsync(next).then(
      () => toast.success(next ? "Testing mode is on." : "Testing mode is off.", { description: next ? "The Super Administrator can now permanently delete records." : "Every permanent delete is now refused." }),
      (error: unknown) => notify.actionError(error, "Testing mode change failed."),
    );
  };

  return (
    <div className="tw:flex tw:flex-col tw:gap-5">
      <InfoNote title="Available now">
        Customers, receipts, sales, sales network members, staff and audit logs. Delete buttons appear on their pages only while Testing mode is on; tick rows on a list to delete several at once (up to 50).
      </InfoNote>
      <AdminSection title="Testing mode" description="Permanent delete is available only to the Super Administrator, and only while this switch is on.">
        <div className="tw:flex tw:flex-col tw:gap-3">
          <label className="tw:flex tw:items-center tw:justify-between tw:gap-4 tw:rounded-lg tw:border tw:border-border tw:p-4">
            <span className="tw:flex tw:flex-col tw:gap-1">
              <span className="tw:text-sm tw:font-medium">Permanent delete</span>
              <span className="tw:text-sm tw:text-muted-foreground">Turn this off when real users start. Each change is audited.</span>
            </span>
            <Switch checked={testingMode} onCheckedChange={toggle} disabled={settings.isLoading || setMode.isPending} aria-label="Testing mode" />
          </label>
          <InfoNote title={testingMode ? "Testing mode is on" : "Testing mode is off"}>
            {testingMode
              ? "The Super Administrator may permanently delete customers, receipts, sales, members, staff and audit logs now. Every delete writes an append-only delete note."
              : "Every permanent delete is refused. Turn the switch on only while cleaning test data."}
          </InfoNote>
        </div>
      </AdminSection>
      <AdminSection title="Delete notes" description="One append-only note per permanent delete. It holds no personal data.">
        <DataTable
          caption="Permanent delete notes"
          data={records.data ?? []}
          columns={COLUMNS}
          getRowId={(row) => row.id}
          emptyText="No permanent deletes recorded."
        />
      </AdminSection>
    </div>
  );
}
