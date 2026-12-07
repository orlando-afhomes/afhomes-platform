"use client";

import { useMemo, useState } from "react";
import { History, Upload } from "lucide-react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { useOperation, usePayments } from "@/data/business-queries";
import { useReceiptImportAction, useReceiptImportBatches } from "@/data/reconciliation-queries";
import { buildReceiptImportRows, importedReceiptStatusLabel, RECEIPT_IMPORT_COLUMNS, rowsToReceiptRecords, type ReceiptImportBatch, type ReceiptImportRecord, type ReceiptImportRow } from "@/modules/imports/receipt-import";
import { BizBadge } from "@/shared/components/business/biz-badge";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { EmptyState } from "@/shared/components/modern/empty-state";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { Money } from "@/shared/components/modern/money";
import { QueryState } from "@/shared/components/modern/query-state";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { RecordDetailsSheet } from "@/shared/components/modern/record-details-sheet";
import { RowActionsMenu } from "@/shared/components/modern/row-actions-menu";
import { useConfirmRun } from "@/shared/components/modern/use-confirm-run";
import { CheckboxField, TextAreaField } from "@/shared/forms/modern";
import { manilaToday } from "@/shared/lib/dates";
import { EMPTY } from "@/shared/lib/empty-value";
import { downloadCsv, downloadXlsx, readSpreadsheet, SPREADSHEET_ACCEPT } from "@/shared/lib/spreadsheet";
import { formatPeso } from "@/shared/lib/money";
import { formatDate } from "@/shared/lib/format-date";
import { ReportExport, type ReportColumn } from "../components/report-shell";
import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import { buildImportBatchMenuProps } from "../actions/history-import-actions";
import { TemplateDownloadMenu, TemplateStep, UploadDropzone } from "../components/customer-import-steps";

const SHEET_NAME = "Receipts";

const BATCH_BADGE: Record<ReceiptImportBatch["status"], string> = { pending_signoff: "pending", signed_off: "approved", rejected: "rejected" };

const ROW_COLUMNS: ColumnDef<ReceiptImportRow, unknown>[] = [
  { id: "row", header: "Row", cell: ({ row }) => row.original.rowNumber },
  { id: "reference", header: "Receipt", cell: ({ row }) => <span className="tw:font-semibold">{row.original.receipt?.referenceNo}</span> },
  { id: "amount", header: "Amount", cell: ({ row }) => (row.original.receipt ? <Money value={row.original.receipt.amountCentavos} /> : null) },
  { id: "status", header: "Result", cell: ({ row }) => <BizBadge status={row.original.status === "ready" ? "verified" : "rejected"} label={row.original.status === "ready" ? "Ready" : "Invalid"} /> },
  {
    id: "issues",
    header: "Issues",
    // A short count only: the full messages live in the row details sheet.
    cell: ({ row }) =>
      row.original.errors.length === 0 ? EMPTY : (
        <span className="tw:text-xs tw:font-medium tw:text-destructive">
          {row.original.errors.length} {row.original.errors.length === 1 ? "issue" : "issues"}
        </span>
      ),
  },
];

const RECEIPT_HISTORY_COLUMNS: ReportColumn<ReceiptImportBatch>[] = [
      { header: "Batch", value: (batch) => batch.id },
      { header: "File", value: (batch) => batch.fileName },
      { header: "Receipts", value: (batch) => String(batch.receipts.length) },
      { header: "Skipped", value: (batch) => String(batch.skipped.length) },
      { header: "Total", value: (batch) => formatPeso(batch.receipts.reduce((sum, receipt) => sum + receipt.amountCentavos, 0)) },
      { header: "Status", value: (batch) => (batch.status === "signed_off" ? "Confirmed" : batch.status === "rejected" ? "Rejected" : "Waiting for confirmation") },
  ];


/** F11.5: Historical import tab of the Finance area. Bring unfinished-sale receipt history in as a batch; it counts only after an Administrator signs the batch off. */
export function HistoryImportPanel() {
  const canManage = useOperation("history-import.manage");
  const batches = useReceiptImportBatches(canManage);
  if (!canManage) return <InfoNote title="Access Restricted">Importing old records is limited to the Administrator and the Super Administrator.</InfoNote>;
  const rows = batches.data ?? [];
  return (
    <>
      <section aria-label="Receipt History" className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-3">
        <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-1">
          <h2 className="tw:text-base tw:font-semibold">Receipt History</h2>
          <p className="tw:max-w-2xl tw:text-sm tw:text-muted-foreground">
            Import every unfinished sale&apos;s receipt history as a batch. It counts only after an Administrator confirms it.
          </p>
        </div>
        <ReportExport
          report="Receipt History"
          fileName="historical-import"
          columns={RECEIPT_HISTORY_COLUMNS}
          rows={rows}
          range={null}
          printable={false}
          disabled={batches.isLoading || Boolean(batches.error) || rows.length === 0}
        />
      </section>
      <ImportPanel />
      <section aria-label="Import batches" className="tw:flex tw:flex-col tw:gap-2">
        <h2 className="tw:text-base tw:font-semibold">Import Batches</h2>
        <BatchesPanel batches={rows} isLoading={batches.isLoading} error={batches.error} />
      </section>
    </>
  );
}

function ImportPanel() {
  const payments = usePayments();
  const batches = useReceiptImportBatches(true);
  const action = useReceiptImportAction();
  const [preview, setPreview] = useState<{ fileName: string; records: ReceiptImportRecord[] } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [declaration, setDeclaration] = useState(false);
  const [detailRowNumber, setDetailRowNumber] = useState<number | null>(null);

  const rows = useMemo(
    () => (preview ? buildReceiptImportRows(preview.records, { payments: payments.data ?? [], batches: batches.data ?? [], today: manilaToday() }) : []),
    [preview, payments.data, batches.data],
  );
  const ready = rows.filter((row) => row.status === "ready").length;
  const detailRow = detailRowNumber === null ? null : rows.find((row) => row.rowNumber === detailRowNumber) ?? null;

  const onFile = async (file: File | undefined) => {
    setPreview(null);
    setFileError(null);
    setDeclaration(false);
    setDetailRowNumber(null);
    if (!file) return;
    setReading(true);
    try {
      setPreview({ fileName: file.name, records: rowsToReceiptRecords(await readSpreadsheet(file, SHEET_NAME)) });
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "The file could not be read.");
    } finally {
      setReading(false);
    }
  };

  const confirm = async () => {
    if (!preview) return;
    try {
      const batch = await action.mutateAsync({ action: "create", fileName: preview.fileName, records: preview.records, declaration });
      if ("receipts" in batch) toast.success(`Batch ${batch.id} created with ${batch.receipts.length} receipt(s). It waits for an Administrator to confirm it.`);
      setPreview(null);
      setDeclaration(false);
    } catch (error) {
      notify.actionError(error, "The import failed.");
    }
  };

  return (
    <>
      <TemplateStep
        step={1}
        title="Get the Template"
        description="Required in every row: Receipt reference, Receipt date (YYYY-MM-DD), Amount, Payment method, Customer, Sale reference and Sale status. Sale status must be Unfinished."
        connector
        actions={
          <TemplateDownloadMenu
            onExcel={() => void downloadXlsx("receipt-import-template.xlsx", [{ name: "Receipts", rows: [[...RECEIPT_IMPORT_COLUMNS]] }]).catch(() => toast.error("The template could not be created."))}
            onCsv={() => downloadCsv("receipt-import-template.csv", [[...RECEIPT_IMPORT_COLUMNS]])}
          />
        }
      />
      <TemplateStep step={2} title="Upload and Review" description={<Label htmlFor="receipt-import-file">Receipt file (.xlsx or .csv, up to 10 MB)</Label>} connector={preview !== null}>
        <UploadDropzone inputId="receipt-import-file" accept={SPREADSHEET_ACCEPT} disabled={action.isPending} reading={reading} error={fileError} onFile={(file) => void onFile(file)} />
        {preview ? (
          <div className="tw:mt-4">
            <p className="tw:mb-2 tw:text-sm tw:text-muted-foreground">{rows.length} row(s): {ready} ready, {rows.length - ready} invalid.</p>
            <DataTable
              data={rows}
              columns={ROW_COLUMNS}
              getRowId={(row) => String(row.rowNumber)}
              emptyText="The file has no data rows."
              caption={`Import Preview for ${preview.fileName}`}
              onRowOpen={(row) => setDetailRowNumber(row.rowNumber)}
              getRowLabel={(row) => `View receipt row ${row.rowNumber}`}
            />
            <RecordDetailsSheet
              open={detailRow !== null}
              onClose={() => setDetailRowNumber(null)}
              title={detailRow ? `Receipt Row ${detailRow.rowNumber}` : "Receipt Row"}
              subtitle={detailRow?.receipt?.referenceNo}
              badge={detailRow ? <BizBadge status={detailRow.status === "ready" ? "verified" : "rejected"} label={detailRow.status === "ready" ? "Ready" : "Invalid"} /> : undefined}
              footer={
                <Button type="button" variant="outline" onClick={() => setDetailRowNumber(null)}>
                  Close
                </Button>
              }
              sections={
                detailRow
                  ? [
                      {
                        title: "Row",
                        rows: [
                          { label: "Row", value: detailRow.rowNumber },
                          { label: "Receipt", value: detailRow.receipt?.referenceNo },
                          { label: "Amount", value: detailRow.receipt ? <Money value={detailRow.receipt.amountCentavos} /> : null },
                          { label: "Result", value: detailRow.status === "ready" ? "Ready" : "Invalid" },
                        ],
                      },
                      {
                        title: "Issues",
                        rows:
                          detailRow.errors.length > 0
                            ? detailRow.errors.map((message, index) => ({ label: `Issue ${index + 1}`, value: message }))
                            : [{ label: "Issues", value: EMPTY }],
                      },
                    ]
                  : []
              }
            />
          </div>
        ) : null}
      </TemplateStep>
      {preview ? (
        <TemplateStep step={3} title="Create the Batch">
          <div className="tw:flex tw:flex-col tw:gap-3">
            <CheckboxField label="I confirm these rows come from official company records." checked={declaration} onChange={setDeclaration} />
            <div>
              <Button className="tw:min-h-11 tw:sm:min-h-8" loading={action.isPending} disabled={!declaration || ready === 0} onClick={() => void confirm()}>
                {action.isPending ? null : <Upload aria-hidden="true" />} {`Create Batch (${ready} receipt${ready === 1 ? "" : "s"})`}
              </Button>
            </div>
          </div>
        </TemplateStep>
      ) : null}
    </>
  );
}

function BatchesPanel({ batches, isLoading, error }: { batches: ReceiptImportBatch[]; isLoading: boolean; error: unknown }) {
  const canSignOff = useOperation("history-import.signoff");
  const action = useReceiptImportAction();
  const { confirmRun, dialog } = useConfirmRun();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<ReceiptImportBatch | null>(null);
  const detail = batches.find((batch) => batch.id === detailId) ?? null;
  const columns = useMemo<ColumnDef<ReceiptImportBatch, unknown>[]>(
    () => [
      { id: "id", header: "Batch", cell: ({ row }) => <span className="tw:font-semibold">{row.original.id}</span> },
      { id: "file", header: "File", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => row.original.fileName },
      { id: "receipts", header: "Receipts", cell: ({ row }) => row.original.receipts.length },
      { id: "total", header: "Total", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row }) => <Money value={row.original.receipts.reduce((sum, receipt) => sum + receipt.amountCentavos, 0)} /> },
      { id: "status", header: "Status", cell: ({ row }) => <BizBadge status={BATCH_BADGE[row.original.status]} label={row.original.status === "signed_off" ? "Confirmed" : row.original.status === "rejected" ? "Rejected" : "Waiting for confirmation"} /> },
    ],
    [],
  );

  const signOffBatch = (batch: ReceiptImportBatch) =>
    confirmRun({ title: "Confirm This Batch?", description: `All ${batch.receipts.length} receipt(s) become Approved (imported) and count in reports. This cannot be undone.`, confirmText: "Confirm", tone: "success", action: () => action.mutateAsync({ action: "signOff", id: batch.id }), successTitle: "Batch confirmed.", errorTitle: "Could not confirm" });

  const menuPropsFor = (batch: ReceiptImportBatch) =>
    buildImportBatchMenuProps(batch, { canSignOff }, { onSignOff: () => signOffBatch(batch), onReject: () => setRejecting(batch) });

  const detailMenu = detail ? menuPropsFor(detail) : null;

  return (
    <QueryState isLoading={isLoading} error={error}>
      {dialog}
      {batches.length === 0 ? (
        <EmptyState
          icon={<History />}
          title="No receipt history yet"
          text="Upload a receipt file above to create the first batch. It counts only after an Administrator confirms it."
        />
      ) : (
        <DataTable
          data={batches}
          columns={columns}
          getRowId={(row) => row.id}
          emptyText="No import batch yet."
          caption="Old Records Import Batches"
          onRowOpen={(row) => setDetailId(row.id)}
          getRowLabel={(row) => `Open import batch ${row.id}`}
          rowActions={(row) => {
            const menu = menuPropsFor(row);
            return <RowActionsMenu itemName={menu.itemName} extraItems={menu.extraItems} />;
          }}
        />
      )}
      <RecordDetailsSheet
        open={detail !== null}
        onClose={() => setDetailId(null)}
        title={detail ? `Batch ${detail.id}` : "Batch"}
        subtitle={detail?.fileName}
        badge={detail ? <BizBadge status={BATCH_BADGE[detail.status]} label={detail.status === "signed_off" ? "Confirmed" : detail.status === "rejected" ? "Rejected" : "Waiting for confirmation"} /> : undefined}
        footer={detailMenu ? <DetailActions actions={detailMenu.extraItems.map((item) => ({ ...item, next: item.tone === "success", variant: item.tone === "success" ? "success" : item.danger || item.tone === "danger" ? "destructive" : "outline" }))} /> : undefined}
        sections={
          detail
            ? [
                { title: "Batch", rows: [{ label: "Receipts", value: detail.receipts.length }, { label: "Total", value: <Money value={detail.receipts.reduce((sum, receipt) => sum + receipt.amountCentavos, 0)} /> }, { label: "Rows in file", value: detail.totalRows }, { label: "Skipped", value: detail.skipped.length }, { label: "Prepared", value: formatDate(detail.createdAt) }, { label: "Decided", value: detail.decidedAt ? formatDate(detail.decidedAt) : null }, { label: "Reason", value: detail.decisionReason }, { label: "Confirmed by the preparer", value: detail.selfSignedOff ? "Yes, the person who confirmed also prepared this batch" : "No" }] },
                { title: "Receipts", rows: detail.receipts.map((receipt) => ({ label: receipt.referenceNo, value: `${receipt.paidDate} · ${formatPeso(receipt.amountCentavos)} · ${importedReceiptStatusLabel(detail.status)}` })) },
                { title: "Skipped Rows", rows: detail.skipped.map((item) => ({ label: `Row ${item.rowNumber}`, value: item.reason })) },
              ]
            : []
        }
      />
      {rejecting ? <RejectDialog batch={rejecting} onClose={() => setRejecting(null)} /> : null}
    </QueryState>
  );
}

function RejectDialog({ batch, onClose }: { batch: ReceiptImportBatch; onClose: () => void }) {
  const action = useReceiptImportAction();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const send = async () => {
    if (!reason.trim()) return setError("A reason is required.");
    try {
      await action.mutateAsync({ action: "reject", id: batch.id, reason });
      toast.success("Batch rejected. None of its receipts count.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not reject.");
    }
  };
  return (
    <FormDialog open title={`Reject Batch ${batch.id}`} description="The whole batch is rejected and none of its receipts count. Fix the file and import it again." submitText="Reject Batch" submitVariant="destructive" pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void send()}>
      <TextAreaField label="Reason" required value={reason} onChange={setReason} />
    </FormDialog>
  );
}
