"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { usePurgePreview, useRunPurge } from "@/data/queries";
import type { PurgePreview } from "@/modules/data-cleanup/types";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { Button } from "@/shared/ui/button";
import { Dialog } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { usePurgeSelection } from "./purge-button";
import { PurgeDialogFrame, PurgeFieldError, PurgePreviewPrompt, PurgePreviewSummary } from "./purge-preview";
import { Textarea } from "@/shared/ui/textarea";

type PurgeCustomerError = { field: "confirmation" | "reason"; message: string };

export function PurgeCustomerDialog(props: Parameters<typeof PurgeCustomerDialogContent>[0]) {
  const canPurge = usePurgeSelection();
  const { open, onClose } = props;
  useEffect(() => {
    if (!canPurge && open) onClose();
  }, [canPurge, open, onClose]);
  return canPurge && open ? <PurgeCustomerDialogContent {...props} /> : null;
}

function PurgeCustomerDialogContent({
  customerId,
  customerName,
  open,
  onClose,
  onDone,
}: {
  customerId: string;
  customerName: string;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const preview = usePurgePreview();
  const run = useRunPurge();
  const [plan, setPlan] = useState<PurgePreview | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<PurgeCustomerError | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const confirmationRef = useRef<HTMLInputElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  const loadPreview = () => {
    setError(null);
    void preview.mutateAsync({ type: "customer", customerId }).then(setPlan, (err: unknown) => notify.actionError(err, "Preview failed."));
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!plan) return;
    if (confirmation.trim() !== plan.recordLabel) {
      setError({ field: "confirmation", message: `Type the customer name exactly: ${plan.recordLabel}` });
      confirmationRef.current?.focus();
      return;
    }
    if (!reason.trim()) {
      setError({ field: "reason", message: "Provide a reason for this delete." });
      reasonRef.current?.focus();
      return;
    }
    setError(null);
    setConfirmOpen(true);
  };

  const purge = () => {
    void run.mutateAsync({ type: "customer", customerId, confirmation: confirmation.trim(), reason: reason.trim() }).then(
      () => {
        setConfirmOpen(false);
        toast.success("Customer permanently deleted.", { description: "The linked records and files are gone. The delete note is kept." });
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
        <PurgeDialogFrame
          title={`Permanently delete ${customerName}?`}
          description="This permanently deletes the customer. It removes every linked contract, sale, receipt, commission, membership, points row and uploaded file. It cannot be undone."
          onSubmit={plan ? submit : undefined}
          footer={!plan ? (
            <>
              <Button type="button" variant="outline" className="tw:min-h-11 tw:sm:min-h-8" onClick={close}>Cancel</Button>
              <Button type="button" variant="destructive" loading={preview.isPending} className="tw:min-h-11 tw:sm:min-h-8" onClick={loadPreview}>Preview delete</Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" disabled={run.isPending} className="tw:min-h-11 tw:sm:min-h-8" onClick={close}>Cancel</Button>
              <Button type="submit" variant="destructive" className="tw:min-h-11 tw:sm:min-h-8">Delete permanently</Button>
            </>
          )}
        >
          {!plan ? (
            <PurgePreviewPrompt verifiedMoney confirmation="the customer name" />
          ) : (
            <div className="tw:flex tw:flex-col tw:gap-5">
              <PurgePreviewSummary plan={plan} />
              <div className="tw:flex tw:flex-col tw:gap-4">
                <div className="tw:flex tw:flex-col tw:gap-1.5">
                  <Label htmlFor="purge-customer-confirmation">
                    Type the customer name to confirm <span aria-hidden="true" className="tw:text-destructive">*</span>
                  </Label>
                  <Input
                    ref={confirmationRef}
                    id="purge-customer-confirmation"
                    value={confirmation}
                    placeholder={plan.recordLabel}
                    autoComplete="off"
                    spellCheck={false}
                    className="tw:placeholder:text-muted-foreground"
                    onChange={(event) => { setConfirmation(event.target.value); setError(null); }}
                    aria-required="true"
                    aria-invalid={error?.field === "confirmation" ? true : undefined}
                    aria-describedby={error?.field === "confirmation" ? "purge-customer-confirmation-error" : undefined}
                  />
                  {error?.field === "confirmation" ? (
                    <PurgeFieldError id="purge-customer-confirmation-error">{error.message}</PurgeFieldError>
                  ) : null}
                </div>
                <div className="tw:flex tw:flex-col tw:gap-1.5">
                  <Label htmlFor="purge-customer-reason">
                    Reason <span aria-hidden="true" className="tw:text-destructive">*</span>
                  </Label>
                  <Textarea
                    ref={reasonRef}
                    id="purge-customer-reason"
                    rows={3}
                    value={reason}
                    placeholder="Why is this customer being permanently deleted?"
                    className="tw:placeholder:text-muted-foreground"
                    onChange={(event) => { setReason(event.target.value); setError(null); }}
                    aria-required="true"
                    aria-invalid={error?.field === "reason" ? true : undefined}
                    aria-describedby={error?.field === "reason" ? "purge-customer-reason-error" : undefined}
                  />
                  {error?.field === "reason" ? (
                    <PurgeFieldError id="purge-customer-reason-error">{error.message}</PurgeFieldError>
                  ) : null}
                </div>
              </div>
            </div>
          )}
        </PurgeDialogFrame>
      </Dialog>
      <ConfirmDialog
        open={confirmOpen}
        title="Permanently delete this customer?"
        description={`Delete ${customerName} and every linked record and file? This cannot be undone. The delete note is kept.`}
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
