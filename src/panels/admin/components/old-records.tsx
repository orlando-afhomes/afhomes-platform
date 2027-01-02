"use client";

import { useState } from "react";
import { Check, Hash, Plus } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { useOldAction, useOldRecords } from "@/data/business-queries";
import type { OldBatchSummary, OldDecision, OldKind, PaperNumberLine } from "@/modules/history/types";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { FormDialog, ReasonDialog } from "@/shared/components/modern/form-dialog";
import { QueryState } from "@/shared/components/modern/query-state";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/shared/forms/modern";
import { Button } from "@/shared/ui/button";
import { useContractHref } from "./use-href";
import { OldBatchPage } from "./old-batch";
import { BatchBadge, KIND_LABEL } from "./old-list";

const messageOf = (failure: unknown) => (failure instanceof Error ? failure.message : "Could not save.");
const BUTTON = "tw:min-h-11 tw:sm:min-h-8";
const COLUMNS: ColumnDef<OldBatchSummary, unknown>[] = [
  { header: "Batch", cell: ({ row: { original } }) => original.title },
  { header: "Type", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row: { original } }) => KIND_LABEL[original.kind] },
  { header: "Entered By", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row: { original } }) => original.enteredBy },
  { header: "Saved", cell: ({ row: { original } }) => `${original.saved} of ${original.rows}` },
  { header: "Status", cell: ({ row: { original } }) => <BatchBadge status={original.status} /> },
];

/** Sales > Old Records: sellers and VIP sales from before this system. */
export function OldRecordsTab() {
  const query = useOldRecords();
  const [batchId, setBatchId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"batch" | "numbers" | null>(null);
  if (batchId) return <OldBatchPage key={batchId} id={batchId} onBack={() => setBatchId(null)} onOpen={setBatchId} />;
  const data = query.data;
  return (
    <QueryState isLoading={query.isLoading} error={query.error} onRetry={() => void query.refetch()}>
      {data && !data.enabled ? <InfoNote title="Old Records">Old Records is not switched on yet.</InfoNote> : data ? (
        <div className="tw:flex tw:flex-col tw:gap-5">
          <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3">
            <p className="tw:m-0 tw:max-w-prose tw:text-sm tw:text-muted-foreground">Add sellers and VIP sales from before this system. Another Administrator must approve each batch.</p>
            <div className="tw:flex tw:flex-wrap tw:gap-2">
              {data.canDecide ? <Button type="button" variant="outline" className={BUTTON} onClick={() => setDialog("numbers")}><Hash aria-hidden="true" />Numbers Used On Paper</Button> : null}
              {data.canEnter ? <Button type="button" className={BUTTON} onClick={() => setDialog("batch")}><Plus aria-hidden="true" />New Batch</Button> : null}
            </div>
          </div>
          {data.decisions.length ? <Decisions items={data.decisions} /> : null}
          <DataTable data={data.batches} columns={COLUMNS} getRowId={(row) => row.id} caption="Old record batches" emptyText="No old records yet." getRowLabel={(row) => `Open ${row.title}`} onRowOpen={(row) => setBatchId(row.id)} />
          {dialog === "batch" ? <BatchDialog onClose={() => setDialog(null)} onDone={setBatchId} /> : null}
          {dialog === "numbers" ? <NumbersDialog onClose={() => setDialog(null)} /> : null}
        </div>
      ) : null}
    </QueryState>
  );
}

/** Old sales that need a decision of the company, because the system makes no commission for them. */
function Decisions({ items }: { items: OldDecision[] }) {
  const action = useOldAction();
  const contractHref = useContractHref();
  const [done, setDone] = useState<OldDecision | null>(null);
  return (
    <section aria-label="Needs A Decision" className="tw:flex tw:flex-col tw:gap-2">
      <h2 className="tw:m-0 tw:text-base tw:font-semibold">Needs A Decision ({items.length})</h2>
      {items.map((item) => (
        <InfoNote key={`${item.rowId}:${item.stage}`} tone="warning" title={`${item.name}, ${item.vipNumber}`}>
          <p className="tw:m-0">{item.text}</p>
          <div className="tw:mt-2 tw:flex tw:flex-wrap tw:items-center tw:gap-3">
            <Button type="button" variant="outline" className={BUTTON} onClick={() => setDone(item)}><Check aria-hidden="true" />Mark As Handled</Button>
            <Link href={contractHref(item.contractId)} className="tw:font-medium tw:underline">Open Contract</Link>
          </div>
        </InfoNote>
      ))}
      <ReasonDialog open={Boolean(done)} title="Mark As Handled" description={done ? `${done.name}. Nothing is paid or changed by this.` : ""} label="What Was Decided" placeholder="Example: Commission was paid on paper in June 2025" confirmText="Mark As Handled" successText="Marked as handled."
        onClose={() => setDone(null)} onSubmit={(note) => action.mutateAsync({ action: "handled", rowId: done!.rowId, stage: done!.stage, note })} />
    </section>
  );
}

function BatchDialog({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const action = useOldAction();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<OldKind>("accreditation");
  const [error, setError] = useState<string>();
  const submit = async () => {
    try {
      const { batchId } = await action.mutateAsync({ action: "create-batch", title, kind });
      onClose();
      if (batchId) onDone(batchId);
    } catch (failure) {
      setError(messageOf(failure));
    }
  };
  return (
    <FormDialog open title="New Batch" description="A batch holds up to 50 records of one type." submitText="Create Batch" pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void submit()}>
      <SelectField label="Type" required value={kind} options={[{ value: "accreditation", label: KIND_LABEL.accreditation }, { value: "sale", label: KIND_LABEL.sale }]} onChange={setKind} hint="Save old sellers before their sales." />
      <TextField label="Batch Name" required placeholder="Example: Sales of June 2025" value={title} onChange={setTitle} />
    </FormDialog>
  );
}

/** Numbers given on paper without a full record yet, so the system never gives them again. */
function NumbersDialog({ onClose }: { onClose: () => void }) {
  const action = useOldAction();
  const [type, setType] = useState<"AA" | "VIP">("AA");
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [checked, setChecked] = useState<{ key: string; lines: PaperNumberLine[] } | null>(null);
  const [question, setQuestion] = useState<string>();
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string>();
  const numbers = text.split(/[\s,]+/).map((item) => item.trim()).filter(Boolean);
  const key = `${type}:${numbers.join()}`;
  const lines = checked?.key === key ? checked.lines : null;
  const submit = async () => {
    if (!numbers.length) return setError("Type at least one number.");
    if (numbers.length > 200) return setError("Type at most 200 numbers at a time.");
    setError(undefined);
    try {
      if (!lines) {
        setQuestion(undefined);
        setConfirmed(false);
        setChecked({ key, lines: (await action.mutateAsync({ action: "check-numbers", type, numbers })).lines ?? [] });
        return;
      }
      const result = await action.mutateAsync({ action: "keep-numbers", type, numbers, note, confirmed });
      if (result.ask) return setQuestion(result.ask);
      toast.success(`${result.saved} numbers are kept.`);
      onClose();
    } catch (failure) {
      setError(messageOf(failure));
    }
  };
  return (
    <FormDialog open scrollBody title="Numbers Used On Paper" description="The system will never give these numbers again. This cannot be undone here." submitText={lines ? "Keep Numbers" : "Check Numbers"} pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void submit()}>
      <SelectField label="Type" required value={type} options={[{ value: "AA", label: "AA Numbers" }, { value: "VIP", label: "VIP Numbers" }]} onChange={setType} />
      <TextAreaField label="Numbers" required maxLength={6000} placeholder="One number on each line" value={text} onChange={setText} />
      <TextField label="Where They Come From" required placeholder="Example: Accreditation logbook 2025" value={note} onChange={setNote} />
      {lines ? <ul aria-label="Result" className="tw:m-0 tw:flex tw:list-none tw:flex-col tw:gap-1 tw:p-0 tw:text-sm">{lines.map((line) => <li key={line.number} className="tw:flex tw:flex-wrap tw:justify-between tw:gap-2 tw:border-b tw:py-1"><span className="tw:font-medium">{line.number}</span><span>{line.text}</span></li>)}</ul> : null}
      {question ? <InfoNote tone="warning" title="Please Confirm"><p className="tw:m-0">{question}</p><CheckboxField label="The numbers are right" checked={confirmed} onChange={setConfirmed} /></InfoNote> : null}
    </FormDialog>
  );
}
