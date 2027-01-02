"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Banknote, Check, ClipboardCheck, Lock, OctagonX, Printer, ScanLine } from "lucide-react";
import { toast } from "sonner";
import { useOperation, useVipAct, useVipArea } from "@/data/business-queries";
import type { VipActionResult, VipArea, VipField, VipForm, VipRow } from "@/data/contracts/vip-work";
import { looksLikePointsCode, looksLikePrintedCode, parseCardCode } from "@/modules/customer-portal/card-code";
import { VIP_AREA_OPERATIONS } from "@/modules/vip-work/access";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { QueryState } from "@/shared/components/modern/query-state";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/shared/forms/modern";
import { StandardDateField } from "@/shared/forms/modern/date-field";
import { FilePicker } from "@/shared/forms/modern/file-picker";
import { formatDate } from "@/shared/lib/format-date";
import { Button } from "@/shared/ui/button";
import { CloseDayDialog } from "./close-day";
import { printTicket } from "./entrance-slip";
import { RecordVisitDialog } from "./record-visit";
import { CardScanDialog } from "./scan-dialog";
import { VipSettingsPanel } from "./vip-settings";

/** Which VIP areas this account may open. */
export function useVipTabs(): Record<VipArea, boolean> {
  const has = {
    "vip.stay.manage": useOperation("vip.stay.manage"), "vip.email.send": useOperation("vip.email.send"),
    "vip.entrance.record": useOperation("vip.entrance.record"), "vip.entrance.supervise": useOperation("vip.entrance.supervise"),
    "vip.counter.collect": useOperation("vip.counter.collect"), "vip.counter.approve": useOperation("vip.counter.approve"),
    "vip.counter.supervise": useOperation("vip.counter.supervise"), "vip.accounting": useOperation("vip.accounting"),
    "vip.case.record": useOperation("vip.case.record"), "vip.case.decide": useOperation("vip.case.decide"),
    "vip.reports.view": useOperation("vip.reports.view"), "vip.settings.manage": useOperation("vip.settings.manage"),
  } as Record<string, boolean>;
  return Object.fromEntries(Object.entries(VIP_AREA_OPERATIONS).map(([area, operations]) => [area, operations.some((operation) => has[operation])])) as Record<VipArea, boolean>;
}

function saveFile({ name, content }: NonNullable<VipActionResult["file"]>) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** Plain text in its own window, so only the slip is printed. */
function printText(text: string) {
  const page = window.open("", "_blank", "width=420,height=600");
  if (!page) return void toast.error("Allow pop-ups to print.");
  const block = page.document.createElement("pre");
  block.textContent = text;
  page.document.body.append(block);
  page.print();
}

type Printable = Pick<VipRow, "slip" | "ticket">;
/** Entrance slips print as a designed card; the other slips are plain text. */
const printSlip = (item: Printable) => (item.ticket ? printTicket(item.ticket) : printText(item.slip!));

function Qr({ value }: { value: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true;
    void QRCode.toDataURL(value, { width: 240, margin: 2 }).then((data) => { if (live) setUrl(data); });
    return () => { live = false; };
  }, [value]);
  // eslint-disable-next-line @next/next/no-img-element -- a data URL made in the browser
  return url ? <a href={url} download="points-qr.png"><img src={url} alt="Points QR code" width={160} height={160} /></a> : null;
}

const columns: ColumnDef<VipRow, unknown>[] = [
  { id: "title", header: "Name", cell: ({ row }) => <span className="tw:font-semibold">{row.original.title}</span> },
  { id: "kind", header: "Type", cell: ({ row }) => row.original.kind },
  { id: "summary", header: "Details", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row }) => row.original.summary },
  { id: "date", header: "Date", meta: { className: "tw:hidden tw:lg:table-cell" }, cell: ({ row }) => formatDate(row.original.date) },
  { id: "status", header: "Status", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => row.original.status },
];

/** The entrance buttons each have their own icon and color (owner, 2026-12-29). */
const FORM_LOOK: Record<string, { icon: typeof Check; variant: "primary" | "indigo" }> = {
  visit: { icon: ClipboardCheck, variant: "primary" },
  close: { icon: Lock, variant: "indigo" },
};

/** Codes the server can read or explain. Any other QR never leaves the device. */
const isCardCode = (code: string) => looksLikePointsCode(code) || looksLikePrintedCode(code) || parseCardCode(code) !== null;
const isPayment = (key: string) => key === "pay" || key === "collect-stay";

/** One VIP counter area: its forms and records, as the server describes them. */
export function VipWorkPanel({ area }: { area: VipArea }) {
  const query = useVipArea(area);
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<{ form: VipForm; id: string | null } | null>(null);
  const [slip, setSlip] = useState<Printable | null>(null);
  const view = query.data;
  const row = view?.rows.find((item) => item.id === openId);
  if (area === "settings" && view?.settings) return <VipSettingsPanel settings={view.settings} />;

  return (
    <QueryState isLoading={query.isLoading} error={query.error}>
      {view ? (
        <>
          {view.enabled ? null : <InfoNote>Switched off here until the company document is received.</InfoNote>}
          {view.notice ? <InfoNote>{view.notice}</InfoNote> : null}
          {view.forms.length ? (
            <div className="tw:flex tw:flex-wrap tw:gap-2">
              {view.forms.map((item) => {
                const look = area === "entrance" ? FORM_LOOK[item.key] : undefined;
                return <Button key={item.key} type="button" variant={look?.variant ?? "outline"} onClick={() => setForm({ form: item, id: null })}>{look ? <look.icon aria-hidden="true" /> : null}{item.label}</Button>;
              })}
            </div>
          ) : null}
          {slip ? <Button type="button" variant="outline" className="tw:self-start" onClick={() => printSlip(slip)}><Printer aria-hidden="true" />Print Last Slip</Button> : null}
          <DataTable data={view.rows} columns={columns} getRowId={(item) => item.id} caption="Records" emptyText="Nothing recorded yet."
            onRowOpen={(item) => setOpenId(item.id)} getRowLabel={(item) => `Open ${item.kind} of ${item.title}`} />
        </>
      ) : null}
      <RecordDetailsSheet open={row !== undefined} onClose={() => setOpenId(null)} title={row?.title ?? "Record"} subtitle={row?.kind}
        sections={row ? [{ rows: [
          { label: "Status", value: row.status },
          // A visit lists its facts one by one instead.
          ...(row.kind === "Visit" || row.kind === "Refused" ? [] : [{ label: "Summary", value: row.summary }]),
          ...row.details.map((item) => ({ label: item.label, value: item.qr ? <Qr value={item.value} /> : item.value || null })),
        ] }] : []}
        footer={row && (row.actions.length || row.slip) ? (
          <DetailActions actions={[
            ...row.actions.map((item) => ({ key: item.key, label: item.label, icon: item.danger ? OctagonX : isPayment(item.key) ? Banknote : Check, variant: item.danger ? "destructive" as const : isPayment(item.key) ? "primary" as const : undefined, onClick: () => setForm({ form: item, id: row.id }) })),
            ...(row.slip ? [{ key: "print", label: "Print Slip", icon: Printer, variant: "info" as const, onClick: () => printSlip(row) }] : []),
          ]} />
        ) : undefined} />
      {form?.form.key === "visit" && view?.desk ? <RecordVisitDialog desk={view.desk} onSlip={setSlip} onClose={() => setForm(null)} />
        : form?.form.key === "close" && view?.desk ? <CloseDayDialog desk={view.desk} onClose={() => setForm(null)} />
        : form ? <VipDialog key={`${form.form.key}:${form.id}`} area={area} form={form.form} id={form.id} onDone={setSlip} onClose={() => setForm(null)} /> : null}
    </QueryState>
  );
}

function VipDialog({ area, form, id, onDone, onClose }: { area: VipArea; form: VipForm; id: string | null; onDone: (slip: Printable | null) => void; onClose: () => void }) {
  const action = useVipAct(area);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(form.fields.map((field) => [field.name, field.initial ?? ""])));
  const [fileName, setFileName] = useState<string>();
  const [error, setError] = useState<string>();
  const [scanning, setScanning] = useState<VipField | null>(null);
  const set = (name: string) => (value: string) => setValues((current) => ({ ...current, [name]: value }));

  const submit = async () => {
    try {
      const result = await action.mutateAsync({ action: form.key, id, values });
      toast.success(result.message);
      if (result.slip) onDone(result);
      if (result.file) saveFile(result.file);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save.");
    }
  };

  /** A scan only fills in the card. The form is still checked and saved as usual. */
  const scan = async (field: VipField, qr: string) => {
    setError(undefined);
    try {
      const { card } = await action.mutateAsync({ action: "scan", id: null, values: { qr } });
      if (card && field.options?.some((option) => option.value === card)) set(field.name)(card);
      else setError("This card cannot be used here now.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not read the card.");
    }
  };

  const draw = (field: VipField) => {
    const props = { label: field.label, required: field.required, value: values[field.name] ?? "", onChange: set(field.name) };
    switch (field.type) {
      case "select": return field.scan ? (
        <div key={field.name} className="tw:flex tw:flex-col tw:gap-2">
          <SelectField {...props} options={field.options ?? []} />
          <Button type="button" variant="outline" className="tw:self-start" disabled={action.isPending} onClick={() => setScanning(field)}><ScanLine aria-hidden="true" />Scan Card</Button>
        </div>
      ) : <SelectField key={field.name} {...props} options={field.options ?? []} />;
      case "textarea": return <TextAreaField key={field.name} {...props} placeholder={field.placeholder} />;
      case "date": return <StandardDateField key={field.name} {...props} />;
      case "checkbox": return <CheckboxField key={field.name} label={field.label} checked={values[field.name] === "true"} onChange={(checked) => set(field.name)(checked ? "true" : "")} />;
      case "file": return <FilePicker key={field.name} label={field.label} accept=".csv,text/csv" fileName={fileName}
        onSelect={(file) => { setFileName(file.name); void file.text().then(set(field.name)); }} onClear={() => { setFileName(undefined); set(field.name)(""); }} />;
      default: return <TextField key={field.name} {...props} placeholder={field.placeholder} />;
    }
  };

  return (
    <FormDialog open title={form.label} description={form.description} submitText={form.label} submitVariant={form.danger ? "destructive" : "default"} scrollBody
      pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void submit()}>
      {form.fields.map(draw)}
      {scanning ? <CardScanDialog accepts={isCardCode} hint="Hold the QR of the member's app, or their points QR, in front of the camera." onClose={() => setScanning(null)} onScan={(qr) => void scan(scanning, qr)} /> : null}
    </FormDialog>
  );
}
