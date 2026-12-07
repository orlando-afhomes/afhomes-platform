"use client";

import { useMemo } from "react";
import type { CustomerImportJob } from "@/modules/customers/import";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { QueryState } from "@/shared/components/modern/query-state";
import { RecordDetailsSheet } from "@/shared/components/modern/record-details-sheet";
import { AdminSectionHeading } from "@/shared/components/admin";
import { recordLabel } from "@/shared/lib/record-label";

function importJobLabel(job: CustomerImportJob): string {
  const imported = new Date(job.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Manila" });
  return recordLabel("Import", job.fileName, imported);
}

/**
 * Presentational job-history card: beige-header directory table (shared with
 * the customer list) plus the per-job details sheet. Query state and the
 * selected job stay with the owning panel via props.
 */
export function HistoryCard({
  jobs,
  isLoading,
  error,
  jobId,
  setJobId,
}: {
  jobs: CustomerImportJob[];
  isLoading: boolean;
  error: unknown;
  jobId: string | null;
  setJobId: (jobId: string | null) => void;
}) {
  const columns = useMemo<ColumnDef<CustomerImportJob, unknown>[]>(
    () => [
      { id: "file", header: "File", cell: ({ row }) => <span className="tw:block tw:max-w-[10rem] tw:truncate tw:font-semibold" title={row.original.fileName}>{row.original.fileName}</span> },
      { id: "when", header: "Imported", meta: { className: "tw:hidden tw:lg:table-cell" }, cell: ({ row }) => new Date(row.original.createdAt).toLocaleString("en-PH", { timeZone: "Asia/Manila" }) },
      { id: "rows", header: "Rows", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => row.original.totalRows },
      { id: "created", header: "Drafts Created", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => row.original.createdCount },
      { id: "skipped", header: "Skipped", cell: ({ row }) => row.original.needsReviewCount + row.original.invalidCount },
    ],
    [],
  );
  const job = jobId ? jobs.find((item) => item.id === jobId) ?? null : null;
  return (
    <section aria-label="Job history" className="customer-history-card tw:flex tw:flex-col tw:gap-4">
      <AdminSectionHeading title="Job History" />
      <QueryState isLoading={isLoading} error={error}>
        <DataTable
          data={jobs}
          columns={columns}
          getRowId={(row) => row.id}
          emptyText="No imports yet."
          caption="Customer Import Jobs"
          onRowOpen={(row) => setJobId(row.id)}
          getRowLabel={(row) => `Open ${importJobLabel(row)}`}
        />
        <RecordDetailsSheet
          open={job !== null}
          onClose={() => setJobId(null)}
          title={job ? importJobLabel(job) : "Import Job"}
          subtitle={job?.fileName}
          sections={
            job
              ? [
                  {
                    title: "Result",
                    rows: [
                      { label: "Imported", value: new Date(job.createdAt).toLocaleString("en-PH", { timeZone: "Asia/Manila" }) },
                      { label: "Total rows", value: String(job.totalRows) },
                      { label: "Drafts created", value: String(job.createdCount) },
                      { label: "Needs review", value: String(job.needsReviewCount) },
                      { label: "Invalid", value: String(job.invalidCount) },
                    ],
                  },
                ]
              : []
          }
        />
      </QueryState>
    </section>
  );
}
