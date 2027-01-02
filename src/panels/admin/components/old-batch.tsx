"use client";

import { useState } from "react";
import { ArrowLeft, Check, Plus, Save, Send, Trash2, Undo2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { useOldAction, useOldBatch } from "@/data/business-queries";
import { useMembers } from "@/data/queries";
import { officialDifferences } from "@/modules/history/entry";
import { isOldSale, type OldBatchView, type OldInput, type OldOfficial, type OldRecordsAction, type OldRecordsResult, type OldRowView } from "@/modules/history/types";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { FormDialog, ReasonDialog } from "@/shared/components/modern/form-dialog";
import { QueryState } from "@/shared/components/modern/query-state";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { MoneyField, TextAreaField, TextField } from "@/shared/forms/modern";
import { EMPTY } from "@/shared/lib/empty-value";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import { centavosToInputText, formatPeso, parsePesoToCentavos } from "@/shared/lib/money";
import { Button } from "@/shared/ui/button";
import { CheckBadge, CheckNotes } from "./old-check";
import { BatchBadge, KIND_LABEL } from "./old-list";
import { SaleDialog } from "./old-sale";
import { SellerDialog } from "./old-seller";

const messageOf = (failure: unknown) => (failure instanceof Error ? failure.message : "Could not save.");
const BUTTON = "tw:min-h-11 tw:sm:min-h-8";

/** One batch of old records: its records, its totals against the official record, and its decision. */
export function OldBatchPage({ id, onBack, onOpen }: { id: string; onBack: () => void; onOpen: (id: string) => void }) {
  const query = useOldBatch(id);
  return (
    <div className="tw:flex tw:flex-col tw:gap-4">
      <Button type="button" variant="ghost" className={`${BUTTON} tw:self-start`} onClick={onBack}><ArrowLeft aria-hidden="true" />All Batches</Button>
      <QueryState isLoading={query.isLoading} error={query.error} onRetry={() => void query.refetch()}>{query.data ? <BatchBody batch={query.data} onBack={onBack} onOpen={onOpen} /> : null}</QueryState>
    </div>
  );
}

function BatchBody({ batch, onBack, onOpen }: { batch: OldBatchView; onBack: () => void; onOpen: (id: string) => void }) {
  const action = useOldAction();
  const { confirmRun, dialog } = useConfirmRun();
  const [form, setForm] = useState<{ row: OldRowView | null } | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const [official, setOfficial] = useState(false);
  const [reasonFor, setReasonFor] = useState<"return" | "reject" | null>(null);
  const [error, setError] = useState<string>();
  const { can, totals } = batch;
  const ref = { batchId: batch.id, version: batch.version };
  const sale = batch.kind === "sale";
  const open = batch.rowsView.find((row) => row.id === shown) ?? null;
  const failed = batch.rowsView.some((row) => row.lastError);

  /** One request stops after some seconds, so the rest is asked for again until every record was tried. */
  const finish = async (first: OldRecordsResult) => {
    let result = first;
    for (let turn = 0; (result.remaining ?? 0) > 0 && turn < MOST_TURNS; turn += 1) result = await action.mutateAsync({ action: "save-remaining", batchId: batch.id });
    if (result.failed || result.remaining) toast.warning("Some records could not be saved. Open them to see why.");
    else toast.success("All records are saved.");
  };
  const saveRow = async (input: OldInput) => {
    try {
      await action.mutateAsync({ action: "save-row", ...ref, rowId: form?.row?.id ?? null, input });
      toast.success("Record saved in the batch.");
      setForm(null);
    } catch (failure) {
      setError(messageOf(failure));
    }
  };
  const edit = (row: OldRowView | null) => { setError(undefined); setShown(null); setForm({ row }); };
  const ask = (title: string, description: string, confirmText: string, input: OldRecordsAction, done: string, danger = false, after?: () => void) =>
    confirmRun({ title, description, confirmText, danger, successTitle: done, errorTitle: "Could not finish", action: async () => { await action.mutateAsync(input); after?.(); } });

  const columns: ColumnDef<OldRowView, unknown>[] = [
    { header: sale ? "VIP Number" : "AA Number", cell: ({ row: { original } }) => original.number || EMPTY },
    { header: sale ? "Customer" : "Seller", cell: ({ row: { original } }) => original.name || EMPTY },
    { header: sale ? "Contract Date" : "Accredited On", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row: { original } }) => formatDate(original.date) },
    ...(sale ? [{ header: "Paid", cell: ({ row: { original } }: { row: { original: OldRowView } }) => `${formatPeso(original.paidCentavos)} of ${formatPeso(original.priceCentavos)}`, meta: { className: "tw:hidden tw:md:table-cell" } }] : []),
    { header: "Status", cell: ({ row: { original } }) => <CheckBadge saved={Boolean(original.savedRecordId)} lastError={original.lastError} check={original.check} /> },
  ];

  return (
    <>
      <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-3">
        <div className="tw:flex tw:flex-col tw:gap-1">
          <h2 className="tw:m-0 tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:text-lg tw:font-semibold">{batch.title}<BatchBadge status={batch.status} /></h2>
          <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">{KIND_LABEL[batch.kind]}. Entered by {batch.enteredBy || "a former account"} on {formatDate(batch.enteredOn)}. {batch.saved} of {batch.rows} saved.</p>
        </div>
        <DetailActions inline header actions={[
          can.edit && { key: "add", label: sale ? "Add VIP Sale" : "Add Seller", icon: Plus, variant: "outline", onClick: () => edit(null) },
          can.edit && { key: "submit", label: "Submit For Approval", icon: Send, next: true, onClick: () => ask("Submit this batch?", "Another Administrator checks it before anything is saved.", "Submit", { action: "submit", ...ref }, "Batch submitted.") },
          can.edit && { key: "remove", label: "Remove Batch", icon: Trash2, variant: "destructive", menu: true, onClick: () => ask("Remove this batch?", `This removes the draft and its ${batch.rows} records.`, "Remove", { action: "remove-batch", ...ref }, "Batch removed.", true, onBack) },
          can.decide && { key: "approve", label: "Approve", icon: Check, next: true, onClick: () => confirmRun({
            title: `Approve ${batch.rows} old records?`, description: "This saves the real records. It makes no commission or payout. It cannot be undone here.", confirmText: "Approve", tone: "success", successTitle: "Batch approved.", errorTitle: "Could not approve",
            action: async () => finish(await action.mutateAsync({ action: "decide", ...ref, decision: "approve", reason: "" })),
          }) },
          can.decide && { key: "return", label: "Return", icon: Undo2, variant: "outline", onClick: () => setReasonFor("return") },
          can.decide && { key: "reject", label: "Reject", icon: XCircle, variant: "destructive", onClick: () => setReasonFor("reject") },
          can.save && { key: "save", label: "Save Remaining Records", icon: Save, next: true, loading: action.isPending, onClick: () => { action.mutateAsync({ action: "save-remaining", batchId: batch.id }).then(finish).catch((failure) => toast.error(messageOf(failure))); } },
          can.save && failed && { key: "move", label: "Move Failed Records To A New Batch", icon: Undo2, variant: "outline", onClick: () => confirmRun({
            title: "Move the records that were not saved?", description: "They go to a new draft, where they can be corrected. Someone who typed nothing in it must approve it.", confirmText: "Move", successTitle: "Records moved.", errorTitle: "Could not move",
            action: async () => { const { batchId } = await action.mutateAsync({ action: "move-failed", ...ref }); if (batchId) onOpen(batchId); },
          }) },
        ]} />
      </div>
      {batch.decisionReason && batch.status !== "approved" ? <InfoNote tone="warning" title={batch.status === "rejected" ? "Rejected" : "Returned For Correction"}>{batch.decisionReason}</InfoNote> : null}
      {can.ownBatch && batch.status === "submitted" ? <InfoNote>You entered records in this batch. Another Administrator must approve it.</InfoNote> : null}
      {can.edit && sale ? <InfoNote>Enter old records before closing their months. A receipt cannot be added to a closed month.</InfoNote> : null}
      <DataTable data={batch.rowsView} columns={columns} getRowId={(row) => row.id} caption="Old records" emptyText="No records in this batch yet." getRowLabel={(row) => `Open ${row.name || row.number || "record"}`} onRowOpen={(row) => (can.edit ? edit(row) : setShown(row.id))}
        rowActions={can.edit ? (row) => <Button type="button" variant="ghost" size="icon" className="tw:size-11 tw:sm:size-8" aria-label={`Remove ${row.name || row.number || "record"}`} onClick={() => ask("Remove this record?", `${row.name || row.number || "This record"} is taken out of the batch.`, "Remove", { action: "remove-row", ...ref, rowId: row.id }, "Record removed.", true)}><Trash2 aria-hidden="true" /></Button> : undefined} />
      <Totals batch={batch} onEdit={can.edit ? () => setOfficial(true) : undefined} />

      {form ? sale
        ? <SaleDialog row={form.row} pending={action.isPending} error={error} onSave={(input) => void saveRow(input)} onClose={() => setForm(null)} />
        : <SellerDialog batch={batch} row={form.row} pending={action.isPending} error={error} onSave={(input) => void saveRow(input)} onClose={() => setForm(null)} /> : null}
      {open ? <RowSheet row={open} onClose={() => setShown(null)} /> : null}
      {official ? <OfficialDialog batch={batch} onClose={() => setOfficial(false)} /> : null}
      <ReasonDialog open={reasonFor !== null} title={reasonFor === "reject" ? "Reject This Batch" : "Return This Batch"} danger={reasonFor === "reject"} confirmText={reasonFor === "reject" ? "Reject" : "Return"}
        description={reasonFor === "reject" ? "Nothing is saved, and the contact details in it are removed." : "The batch becomes a draft again, so it can be corrected."} placeholder="What must be corrected?" successText="Batch updated." onClose={() => setReasonFor(null)}
        onSubmit={(reason) => action.mutateAsync({ action: "decide", ...ref, decision: reasonFor ?? "return", reason })} />
      {dialog}
      <span className="tw:sr-only" aria-live="polite">{totals.rows} records</span>
    </>
  );
}

const MOST_TURNS = 20;

/** What was typed against the official record of the company. */
function Totals({ batch, onEdit }: { batch: OldBatchView; onEdit?: () => void }) {
  const { totals, official } = batch;
  const sale = batch.kind === "sale";
  const lines = [
    { label: "Records", entered: totals.rows, wanted: official?.rows, show: String },
    ...(sale ? [
      { label: "Receipts", entered: totals.receipts, wanted: official?.receipts, show: String },
      { label: "Total Price", entered: totals.priceCentavos, wanted: official?.priceCentavos, show: formatPeso },
      { label: "Total Paid", entered: totals.paidCentavos, wanted: official?.paidCentavos, show: formatPeso },
    ] : []),
  ];
  // After saving, the receipts are in the real records and only the sums stay here.
  const shown = batch.saved ? lines.filter((line) => line.label !== "Receipts") : lines;
  const different = official && !batch.saved ? officialDifferences(totals, official) : [];
  return (
    <section aria-label="Totals" className="tw:flex tw:flex-col tw:gap-3 tw:rounded-xl tw:border tw:bg-card tw:p-4">
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
        <h3 className="tw:m-0 tw:text-base tw:font-semibold">Totals</h3>
        {onEdit ? <Button type="button" variant="outline" className={BUTTON} onClick={onEdit}>Official Totals</Button> : null}
      </div>
      <div className="tw:overflow-x-auto">
        <table className="tw:w-full tw:text-sm">
          <thead><tr className="tw:text-left tw:text-muted-foreground"><th scope="col" className="tw:py-1 tw:font-medium">Total</th><th scope="col" className="tw:py-1 tw:text-right tw:font-medium">Entered</th><th scope="col" className="tw:py-1 tw:text-right tw:font-medium">Official</th></tr></thead>
          <tbody>
            {shown.map((line) => (
              <tr key={line.label} className="tw:border-t"><th scope="row" className="tw:py-2 tw:text-left tw:font-normal">{line.label}</th><td className="tw:py-2 tw:text-right">{line.show(line.entered)}</td><td className="tw:py-2 tw:text-right">{line.wanted === undefined ? EMPTY : line.show(line.wanted)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      {official ? <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">Official record: {official.source}</p> : <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">Enter the official totals before submitting.</p>}
      {different.length ? <InfoNote tone="warning" title="Different From The Official Record">{different.join(" ")} {batch.differenceNote ? `Note: ${batch.differenceNote}` : "Write why in Official Totals."}</InfoNote> : official && !batch.saved ? <p className="tw:m-0 tw:text-sm">The totals agree with the official record.</p> : null}
      {totals.withoutNumber ? <InfoNote tone="warning">{totals.withoutNumber} receipts have no number on record.</InfoNote> : null}
      {totals.months.length ? <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">By month: {totals.months.map((item) => `${item.month} ${formatPeso(item.centavos)}`).join(", ")}</p> : null}
    </section>
  );
}

function OfficialDialog({ batch, onClose }: { batch: OldBatchView; onClose: () => void }) {
  const action = useOldAction();
  const { official } = batch;
  const sale = batch.kind === "sale";
  const [values, setValues] = useState({
    rows: official ? String(official.rows) : "", receipts: official ? String(official.receipts) : "", price: official ? centavosToInputText(official.priceCentavos) : "", paid: official ? centavosToInputText(official.paidCentavos) : "",
    source: official?.source ?? "", note: batch.differenceNote,
  });
  const [error, setError] = useState<string>();
  const set = (field: keyof typeof values) => (text: string) => setValues((current) => ({ ...current, [field]: text }));
  const submit = async () => {
    const price = sale ? parsePesoToCentavos(values.price) : 0;
    const paid = sale ? parsePesoToCentavos(values.paid) : 0;
    if (!/^\d+$/.test(values.rows) || (sale && !/^\d+$/.test(values.receipts)) || price === null || paid === null) return setError("Fill in every total. Use 0 when there is none.");
    const next: OldOfficial = { rows: Number(values.rows), receipts: sale ? Number(values.receipts) : 0, priceCentavos: price, paidCentavos: paid, source: values.source };
    try {
      await action.mutateAsync({ action: "save-official", batchId: batch.id, version: batch.version, official: next, note: values.note });
      toast.success("Official totals saved.");
      onClose();
    } catch (failure) {
      setError(messageOf(failure));
    }
  };
  return (
    <FormDialog open title="Official Totals" description="Type the totals from the company's own record, not from this batch." submitText="Save Totals" pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void submit()}>
      <TextField label="Number Of Records" required inputMode="numeric" value={values.rows} onChange={set("rows")} />
      {sale ? <TextField label="Number Of Receipts" required inputMode="numeric" value={values.receipts} onChange={set("receipts")} /> : null}
      {sale ? <MoneyField label="Total Price" required value={values.price} onChange={set("price")} /> : null}
      {sale ? <MoneyField label="Total Paid" required value={values.paid} onChange={set("paid")} /> : null}
      <TextField label="Official Record" required placeholder="Example: Signed sales report, June 2025" value={values.source} onChange={set("source")} />
      <TextAreaField label="Why The Totals Differ" value={values.note} onChange={set("note")} hint="Needed only when the totals do not agree." />
    </FormDialog>
  );
}

/** Everything that was typed in one record, for the person who checks it. */
function RowSheet({ row, onClose }: { row: OldRowView; onClose: () => void }) {
  const members = useMembers().data ?? [];
  const nameOf = (id: string) => members.find((member) => member.id === id)?.displayName ?? (id ? "In this batch" : EMPTY);
  const { input, check } = row;
  const date = (value: string) => (value ? formatDate(value) : EMPTY);
  const person = input ? [
    ...(input.person.mobile ? [{ label: "Mobile Number", value: input.person.mobile }] : []), ...(input.person.email ? [{ label: "Email", value: input.person.email }] : []), { label: "Birth Date", value: date(input.person.birthDate) },
  ] : [];
  const sections = !input ? [{ title: "Record", rows: [{ label: "Date", value: date(row.date) }] }]
    : isOldSale(input) ? [
      { title: "Customer", rows: [{ label: "Name", value: row.name }, ...(input.customerId ? [{ label: "Record", value: "Same person as a saved customer" }] : [{ label: "Customer ID", value: input.customerNumber || "Next number" }, ...person])] },
      { title: "Sale", rows: [
        { label: "Contract Date", value: date(input.contractDate) }, { label: "Card Level", value: input.productCode }, { label: "Contract Type", value: input.classification === "S" ? "Standard" : "Non-Standard" }, { label: "Price", value: formatPeso(input.priceCentavos) },
        { label: "Reservation Fee", value: formatPeso(input.reservationCentavos) }, { label: "Down Payment", value: formatPeso(input.downCentavos) }, { label: "Monthly Payments", value: String(input.months) }, { label: "Years Valid", value: String(input.validityYears) },
        { label: "Seller", value: nameOf(input.sellerId) }, { label: "Referrer", value: nameOf(input.referrerId) },
      ] },
      { title: `Receipts (${input.receipts.length})`, rows: [...input.receipts.map((item, index) => ({ label: item.number || `No number (${index + 1})`, value: `${formatPeso(item.amountCentavos)}, ${date(item.date)}, ${item.method}, ${humanize(item.purpose)}` })), ...(input.receiptNote ? [{ label: "Note", value: input.receiptNote }] : [])] },
      { title: "Card", rows: input.card === "active" ? [
        { label: "Activation Date", value: date(input.activationDate) }, { label: "Claim Date", value: date(input.claimDate) }, { label: "Last Valid Day", value: date(input.endDate) }, { label: "First Use", value: date(input.padDate) },
        ...input.gifts.flatMap((gift, index) => (gift ? [{ label: `Gift Year ${index + 1} Left`, value: `${gift.weekday.toLocaleString("en-US")} weekday, ${gift.weekend.toLocaleString("en-US")} weekend` }] : [])),
      ] : [{ label: "Card", value: input.card === "pending" ? "Fully paid, not active" : "No card yet" }] },
    ] : [
      { title: "Seller", rows: [{ label: "Name", value: row.name }, { label: "Position", value: input.designation || EMPTY }, { label: "Upline", value: nameOf(input.parentId) }, ...(input.teamName ? [{ label: "Team", value: input.teamName }] : []), ...(input.memberId ? [] : person)] },
      { title: "Accreditation", rows: [
        { label: "Accredited On", value: date(input.startDate) }, { label: "Valid Until", value: date(input.validUntil) }, ...(input.endedOn ? [{ label: "Ended On", value: `${date(input.endedOn)}, ${input.endReason}` }] : []),
        ...input.previous.map((item) => ({ label: item.number, value: `${date(item.date)} to ${date(item.replacedOn)}` })),
      ] },
    ];
  return (
    <RecordDetailsSheet open size="lg" title={row.name || "Old record"} subtitle={row.number} badge={<CheckBadge saved={Boolean(row.savedRecordId)} lastError={row.lastError} check={check} />} onClose={onClose} sections={[
      ...(row.lastError || check ? [{ title: "Check", content: (
        <div className="tw:flex tw:flex-col tw:gap-2">
          {row.lastError ? <InfoNote tone="danger" title="Not Saved">{row.lastError}</InfoNote> : null}
          {check ? <CheckNotes check={check} different={[]} confirmed={check.asks.filter((item) => item.confirmed).map((item) => item.key)}>{check.errors.length + check.warnings.length + check.matches.length + check.asks.length ? null : <p className="tw:m-0 tw:text-sm">No problem found.</p>}</CheckNotes> : null}
        </div>
      ) }] : []),
      ...sections,
    ]} />
  );
}
