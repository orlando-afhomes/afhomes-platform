"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { useExportPosList, useOperation, usePosStatus } from "@/data/business-queries";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { formatDate } from "@/shared/lib/format-date";
import { Button } from "@/shared/ui/button";

/** Export of the cards the POS may discount (2026-12-27). Shown only to people who may export it. */
export function PosListButton() {
  const allowed = useOperation("vip.pos.export");
  const [open, setOpen] = useState(false);
  if (!allowed) return null;
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}><Download aria-hidden="true" />POS Card List</Button>
      {open ? <PosDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function PosDialog({ onClose }: { onClose: () => void }) {
  const status = usePosStatus();
  const exporter = useExportPosList();
  const [error, setError] = useState<string>();
  const data = status.data;

  const save = async () => {
    try {
      const file = await exporter.mutateAsync();
      const url = URL.createObjectURL(new Blob([file.csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = file.fileName;
      link.click();
      URL.revokeObjectURL(url);
      toast.success(`${file.cards} cards exported.`);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not export the list.");
    }
  };

  return (
    <FormDialog open title="POS Card List" description="Active cards only. Import the file into the POS." submitText="Download List" pending={exporter.isPending || status.isLoading}
      error={error ?? (status.error ? (status.error as Error).message : undefined)} onClose={onClose} onSubmit={() => void save()}>
      {data ? (
        <>
          <InfoNote>{data.lastExportAt ? `Last export: ${formatDate(data.lastExportAt)}` : "Not exported yet."}</InfoNote>
          {data.stale.length ? <InfoNote>{`Warning: ${data.stale.length} card(s) were stopped or replaced after that export and still work in the POS until you import a new list: ${data.stale.join(", ")}`}</InfoNote> : null}
          {data.enabled ? null : <InfoNote>The POS list is switched off here until it is tested on the real POS.</InfoNote>}
        </>
      ) : null}
    </FormDialog>
  );
}
