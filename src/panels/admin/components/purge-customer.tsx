"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { usePurgePreview, useRunPurge } from "@/data/queries";
import type { PurgePreview } from "@/modules/data-cleanup/types";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { Money } from "@/shared/components/modern/money";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { usePurgeSelection } from "./purge-button";
import { Textarea } from "@/shared/ui/textarea";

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
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const loadPreview = () => {
    setError(null);
    void preview.mutateAsync({ type: "customer", customerId }).then(setPlan, (err: unknown) => notify.actionError(err, "Preview failed."));
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!plan) return;
    if (confirmation.trim() !== plan.recordLabel) {
      setError(`Type the customer name exactly: ${plan.recordLabel}`);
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
        <DialogContent className="tw:sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Permanently delete {customerName}?</DialogTitle>
            <DialogDescription>
              This permanently deletes the customer. It removes every linked contract, sale, receipt, commission, membership, points row and uploaded file. It cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {!plan ? (
            <div className="tw:flex tw:flex-col tw:gap-4">
              <InfoNote title="Preview first">
                The preview lists every linked row, verified money, VIP Numbers, closed months and files before anything is deleted.
              </InfoNote>
              <DialogFooter>
                <Button type="button" variant="outline" className="tw:min-h-11 tw:sm:min-h-8" onClick={close}>Cancel</Button>
                <Button type="button" variant="destructive" loading={preview.isPending} className="tw:min-h-11 tw:sm:min-h-8" onClick={loadPreview}>Preview delete</Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="tw:flex tw:flex-col tw:gap-4">
              <div className="tw:max-h-60 tw:overflow-auto tw:rounded-lg tw:border tw:border-border">
                <table className="tw:w-full tw:text-sm">
                  <caption className="tw:sr-only">Records that will be deleted</caption>
                  <tbody>
                    {Object.entries(plan.counts).filter(([, count]) => count > 0).map(([table, count]) => (
                      <tr key={table} className="tw:border-b tw:border-border last:tw:border-0">
                        <th scope="row" className="tw:px-3 tw:py-2 tw:text-left tw:font-medium">{table}</th>
                        <td className="tw:px-3 tw:py-2 tw:text-right">{count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="tw:flex tw:flex-wrap tw:gap-4 tw:text-sm">
                <span>Files: {plan.files}</span>
                <span>Verified money: <Money value={plan.moneyCentavos} /></span>
                <span>VIP Numbers: {plan.vipNumbers.length ? plan.vipNumbers.join(", ") : "None"}</span>
              </div>
              {plan.warnings.map((warning) => <InfoNote key={warning} title="Warning">{warning}</InfoNote>)}
              <div className="tw:flex tw:flex-col tw:gap-1.5">
                <Label htmlFor="purge-customer-confirmation">Type the customer name to confirm <span aria-hidden="true">*</span></Label>
                <Input
                  id="purge-customer-confirmation"
                  value={confirmation}
                  onChange={(event) => { setConfirmation(event.target.value); setError(null); }}
                  aria-required="true"
                  aria-invalid={error ? true : undefined}
                />
              </div>
              <div className="tw:flex tw:flex-col tw:gap-1.5">
                <Label htmlFor="purge-customer-reason">Reason <span aria-hidden="true">*</span></Label>
                <Textarea id="purge-customer-reason" rows={3} value={reason} onChange={(event) => { setReason(event.target.value); setError(null); }} aria-required="true" />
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
