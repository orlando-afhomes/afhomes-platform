"use client";

import { useState } from "react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { usePurgePreview, useRunPurge } from "@/data/queries";
import type { PurgeFilter, PurgePreview } from "@/modules/data-cleanup/types";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";

export function PurgeAuditDialog({
  filter,
  open,
  onClose,
  onDone,
}: {
  filter: PurgeFilter;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const preview = usePurgePreview();
  const run = useRunPurge();
  const [plan, setPlan] = useState<PurgePreview | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const summary = Object.entries(filter).filter(([, value]) => value).map(([key, value]) => `${key}: ${value}`).join(", ") || "All audit entries (capped)";

  const loadPreview = () => {
    setError(null);
    void preview.mutateAsync({ type: "audit", filter }).then(setPlan, (err: unknown) => notify.actionError(err, "Preview failed."));
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!plan) return;
    if (confirmation.trim() !== "DELETE") {
      setError("Type DELETE to confirm.");
      return;
    }
    if (!reason.trim()) {
      setError("Provide a reason for this delete.");
      return;
    }
    setError(null);
    setConfirmOpen(true);
  };

  const purge = () => {
    void run.mutateAsync({ type: "audit", filter, confirmation: confirmation.trim(), reason: reason.trim() }).then(
      () => {
        setConfirmOpen(false);
        toast.success("Audit entries permanently deleted.", { description: "The delete note is kept." });
        onDone();
      },
      (err: unknown) => {
        setConfirmOpen(false);
        notify.actionError(err, "Permanent delete failed.");
      },
    );
  };

  const close = () => {
    if (preview.isPending || run.isPending) return;
    setPlan(null);
    setConfirmation("");
    setReason("");
    setError(null);
    onClose();
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => (!next ? close() : undefined)}>
        <DialogContent className="tw:sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Permanently delete audit entries by filter?</DialogTitle>
            <DialogDescription>This is the Testing-mode delete. It removes the matching audit rows and keeps an append-only delete note. It cannot be undone.</DialogDescription>
          </DialogHeader>
          {!plan ? (
            <div className="tw:flex tw:flex-col tw:gap-4">
              <InfoNote title="Filter">{summary}</InfoNote>
              <InfoNote title="Preview first">The preview counts the matching rows. A filter matching more than 50 rows is refused; narrow it first.</InfoNote>
              <DialogFooter>
                <Button type="button" variant="outline" className="tw:min-h-11 tw:sm:min-h-8" onClick={close}>Cancel</Button>
                <Button type="button" variant="destructive" loading={preview.isPending} className="tw:min-h-11 tw:sm:min-h-8" onClick={loadPreview}>Preview delete</Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="tw:flex tw:flex-col tw:gap-4">
              <InfoNote title="Rows to delete">{plan.counts.auditEvents ?? 0} audit entries</InfoNote>
              <div className="tw:flex tw:flex-col tw:gap-1.5">
                <Label htmlFor="purge-audit-confirmation">Type DELETE to confirm <span aria-hidden="true">*</span></Label>
                <Input id="purge-audit-confirmation" value={confirmation} onChange={(event) => { setConfirmation(event.target.value); setError(null); }} aria-required="true" aria-invalid={error ? true : undefined} />
              </div>
              <div className="tw:flex tw:flex-col tw:gap-1.5">
                <Label htmlFor="purge-audit-reason">Reason <span aria-hidden="true">*</span></Label>
                <Textarea id="purge-audit-reason" rows={3} value={reason} onChange={(event) => { setReason(event.target.value); setError(null); }} aria-required="true" />
              </div>
              {error ? <p role="alert" className="tw:text-sm tw:text-destructive">{error}</p> : null}
              <DialogFooter>
                <Button type="button" variant="outline" disabled={run.isPending} className="tw:min-h-11 tw:sm:min-h-8" onClick={close}>Cancel</Button>
                <Button type="submit" variant="destructive" className="tw:min-h-11 tw:sm:min-h-8">Delete permanently</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmOpen}
        title="Permanently delete these audit entries?"
        description={`Delete the matching audit rows? ${summary}. This cannot be undone. The delete note is kept.`}
        confirmText="Delete permanently"
        danger
        tone="destructive"
        pending={run.isPending}
        onConfirm={purge}
        onClose={() => (!run.isPending ? setConfirmOpen(false) : undefined)}
      />
    </>
  );
}
