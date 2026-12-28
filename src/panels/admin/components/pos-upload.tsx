"use client";

import { useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { useOperation, usePosUpload } from "@/data/business-queries";
import type { PosUploadRow } from "@/data/contracts/pos-upload";
import { POS_COLUMNS } from "@/modules/stay-points/pos-csv";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { FilePicker } from "@/shared/forms/modern/file-picker";
import { formatPeso } from "@/shared/lib/money";
import { formatDate } from "@/shared/lib/format-date";
import { Button } from "@/shared/ui/button";

/** Upload of POS bills (2026-12-27). Shown only to people who may upload them. */
export function PosUploadButton() {
  const allowed = useOperation("vip.pos.upload");
  const [open, setOpen] = useState(false);
  if (!allowed) return null;
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}><Upload aria-hidden="true" />Upload POS File</Button>
      {open ? <UploadDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function UploadDialog({ onClose }: { onClose: () => void }) {
  const upload = usePosUpload();
  const [file, setFile] = useState<{ name: string; csv: string } | null>(null);
  const [rows, setRows] = useState<PosUploadRow[] | null>(null);
  const [error, setError] = useState<string>();
  const good = rows?.filter((row) => !row.error).length ?? 0;

  const reset = () => { setRows(null); setError(undefined); };
  const submit = async () => {
    try {
      if (!file) throw new Error("Choose a CSV file.");
      const result = await upload.mutateAsync({ fileName: file.name, csv: file.csv, save: rows !== null });
      if (rows === null) {
        setRows(result.rows);
        setError(undefined);
        return;
      }
      toast.success(`${result.saved} bill(s) saved and waiting for approval.`);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not read the file.");
    }
  };

  return (
    <FormDialog open title="Upload POS File" description="Each bill still needs approval before it counts." size="lg" scrollBody
      submitText={rows ? `Save ${good} Bill(s)` : "Preview"} pending={upload.isPending} error={error} onClose={onClose}
      onSubmit={() => { if (rows && !good) setError("There is nothing to save. Fix the file and upload it again."); else void submit(); }}>
      <InfoNote>{`CSV columns: ${POS_COLUMNS.join(", ")}`}</InfoNote>
      <FilePicker label="CSV File" accept=".csv,text/csv" fileName={file?.name}
        onSelect={(chosen) => { reset(); void chosen.text().then((csv) => setFile({ name: chosen.name, csv })); }}
        onClear={() => { reset(); setFile(null); }} />
      {rows ? (
        <>
          <InfoNote>{`${good} row(s) ready, ${rows.length - good} will be skipped.`}</InfoNote>
          <ul className="tw:m-0 tw:flex tw:list-none tw:flex-col tw:gap-2 tw:p-0 tw:text-sm">
            {rows.map((row) => (
              <li key={row.line} className="tw:break-words">
                <span className="tw:font-semibold">{`Line ${row.line} · ${row.receiptNo || "no receipt"}`}</span>
                {row.error
                  ? <span className="tw:text-destructive">{` · ${row.error}`}</span>
                  : ` · ${row.customerName} · ${formatDate(row.date)} · ${row.outlet} · counts ${formatPeso(row.countedCentavos)}`}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </FormDialog>
  );
}
