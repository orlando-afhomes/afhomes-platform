"use client";

import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { useOperation } from "@/data/business-queries";
import { ApiRequestError } from "@/data/http/client";
import { usePurgePreview, usePurgeSettings, useRunPurge } from "@/data/queries";
import type { PurgePreview, PurgeType } from "@/modules/data-cleanup/types";
import { Button } from "@/shared/ui/button";
import { Dialog } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";
import { PurgeDialogFrame, PurgeErrorMessage, PurgeFieldError, PurgePreviewPrompt, PurgePreviewSummary } from "./purge-preview";

type PurgeError = { field: "confirmation" | "reason" | null; message: string };

type RecordType = Exclude<PurgeType, "audit">;
/** Bulk delete also accepts Audit Log rows. */
type BulkType = PurgeType;

/** The server's reliable retry list for a partial bulk delete. */
export function bulkRetryIds(error: unknown): string[] {
  if (!(error instanceof ApiRequestError) || error.code !== "bulk_partial") return [];
  return error.fields?.remainingRecordIds?.split(",").filter(Boolean) ?? [];
}

/**
 * Owns the tick column and its bulk delete: true only for the Super Administrator
 * (`data.purge`). Permanent delete no longer needs a Testing-mode switch (owner decision, 2026-12-13).
 */
export function usePurgeSelection(): boolean {
  const allowed = useOperation("data.purge");
  const settings = usePurgeSettings();
  return allowed && !settings.isError && settings.data?.testingMode === true;
}

const ID_KEY: Record<RecordType, "customerId" | "paymentId" | "saleId" | "memberId" | "staffId" | "departmentId" | "roleId" | "accountId" | "tierLevelId" | "productCode" | "outletId" | "referenceEntryId" | "igpUnitId" | "igpProjectId"> = {
  customer: "customerId",
  receipt: "paymentId",
  sale: "saleId",
  member: "memberId",
  staff: "staffId",
  department: "departmentId",
  role: "roleId",
  account: "accountId",
  tierLevel: "tierLevelId",
  product: "productCode",
  outlet: "outletId",
  referenceEntry: "referenceEntryId",
  igpUnit: "igpUnitId",
  igpProject: "igpProjectId",
};

const LABEL: Record<RecordType, string> = {
  customer: "customer name",
  receipt: "receipt reference",
  sale: "sale reference",
  member: "member name",
  staff: "staff name",
  department: "department name",
  role: "role name",
  account: "account name",
  tierLevel: "card level name",
  product: "product name",
  outlet: "outlet name",
  referenceEntry: "list entry name",
  igpUnit: "unit or lot name",
  igpProject: "project name",
};

const TITLE: Record<RecordType, string> = {
  customer: "customer",
  receipt: "receipt",
  sale: "sale",
  member: "sales network member",
  staff: "staff member",
  department: "department",
  role: "role",
  account: "account",
  tierLevel: "card level",
  product: "product",
  outlet: "outlet",
  referenceEntry: "list entry",
  igpUnit: "unit or lot",
  igpProject: "IGP project",
};

export function PurgeDialog(props: Parameters<typeof PurgeDialogContent>[0]) {
  const canPurge = usePurgeSelection();
  const { open, onClose } = props;
  useEffect(() => {
    if (!canPurge && open) onClose();
  }, [canPurge, open, onClose]);
  return canPurge && open ? <PurgeDialogContent {...props} /> : null;
}

function PurgeDialogContent({ type, recordId, open, onClose, onDone }: { type: RecordType; recordId: string; open: boolean; onClose: () => void; onDone: () => void }) {
  const preview = usePurgePreview();
  const run = useRunPurge();
  const queryClient = useQueryClient();
  const [plan, setPlan] = useState<PurgePreview | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<PurgeError | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const confirmationRef = useRef<HTMLInputElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  const loadPreview = () => {
    setError(null);
    void preview.mutateAsync({ type, [ID_KEY[type]]: recordId }).then(setPlan, (err: unknown) => notify.actionError(err, "Preview failed."));
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!plan) return;
    if (confirmation.trim() !== plan.recordLabel) {
      setError({ field: "confirmation", message: `Type the ${LABEL[type]} exactly: ${plan.recordLabel}` });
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
    if (!plan) return;
    void run.mutateAsync({ type, [ID_KEY[type]]: recordId, confirmation: confirmation.trim(), reason: reason.trim() }).then(
      () => {
        setConfirmOpen(false);
        toast.success(`${TITLE[type][0].toUpperCase()}${TITLE[type].slice(1)} permanently deleted.`, { description: "The linked records are gone. The delete note is kept." });
        void queryClient.invalidateQueries();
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
          title={`Permanently delete this ${TITLE[type]}?`}
          description="This permanently deletes the record. It removes every linked row and file, and it cannot be undone."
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
            <PurgePreviewPrompt confirmation={`the ${LABEL[type]}`} />
          ) : (
            <div className="tw:flex tw:flex-col tw:gap-5">
              <PurgePreviewSummary plan={plan} />
              <div className="tw:flex tw:flex-col tw:gap-4">
                <div className="tw:flex tw:flex-col tw:gap-1.5">
                  <Label htmlFor={`purge-${type}-confirmation`}>
                    Type the {LABEL[type]} to confirm <span aria-hidden="true" className="tw:text-destructive">*</span>
                  </Label>
                  <Input
                    ref={confirmationRef}
                    id={`purge-${type}-confirmation`}
                    value={confirmation}
                    placeholder={plan.recordLabel}
                    autoComplete="off"
                    spellCheck={false}
                    className="tw:placeholder:text-muted-foreground"
                    onChange={(event) => { setConfirmation(event.target.value); setError(null); }}
                    aria-required="true"
                    aria-invalid={error?.field === "confirmation" ? true : undefined}
                    aria-describedby={error?.field === "confirmation" ? `purge-${type}-confirmation-error` : undefined}
                  />
                  {error?.field === "confirmation" ? (
                    <PurgeFieldError id={`purge-${type}-confirmation-error`}>{error.message}</PurgeFieldError>
                  ) : null}
                </div>
                <div className="tw:flex tw:flex-col tw:gap-1.5">
                  <Label htmlFor={`purge-${type}-reason`}>
                    Reason <span aria-hidden="true" className="tw:text-destructive">*</span>
                  </Label>
                  <Textarea
                    ref={reasonRef}
                    id={`purge-${type}-reason`}
                    rows={3}
                    value={reason}
                    placeholder="Why is this record being permanently deleted?"
                    className="tw:placeholder:text-muted-foreground"
                    onChange={(event) => { setReason(event.target.value); setError(null); }}
                    aria-required="true"
                    aria-invalid={error?.field === "reason" ? true : undefined}
                    aria-describedby={error?.field === "reason" ? `purge-${type}-reason-error` : undefined}
                  />
                  {error?.field === "reason" ? (
                    <PurgeFieldError id={`purge-${type}-reason-error`}>{error.message}</PurgeFieldError>
                  ) : null}
                </div>
              </div>
            </div>
          )}
        </PurgeDialogFrame>
      </Dialog>
      <ConfirmDialog
        open={confirmOpen}
        title={`Permanently delete this ${TITLE[type]}?`}
        description={`Delete ${plan?.recordLabel ?? "this record"} and every linked row and file? This cannot be undone. The delete note is kept.`}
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

/** Permanent bulk delete for ticked rows; one request, capped on the server at 50 records. */
export function PurgeBulkButton(props: Parameters<typeof PurgeBulkContent>[0]) {
  const canSelect = usePurgeSelection();
  const { ids, onDone } = props;
  useEffect(() => {
    if (!canSelect && ids.length) onDone?.();
  }, [canSelect, ids.length, onDone]);
  return canSelect ? <PurgeBulkContent {...props} /> : null;
}

function PurgeBulkContent({ type, ids, onDone }: { type: BulkType; ids: readonly string[]; onDone?: () => void }) {
  const preview = usePurgePreview();
  const run = useRunPurge();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [plan, setPlan] = useState<PurgePreview | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<PurgeError | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [retryIds, setRetryIds] = useState<string[] | null>(null);
  const confirmationRef = useRef<HTMLInputElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const activeIds = retryIds ?? [...ids];
  const close = () => {
    setOpen(false);
    setRetryIds(null);
    setPlan(null);
    setConfirmation("");
    setReason("");
    setError(null);
    setConfirmOpen(false);
  };
  // A fresh open always starts from the current selection, never an earlier preview.
  const openDialog = () => {
    setRetryIds(null);
    setPlan(null);
    setConfirmation("");
    setReason("");
    setError(null);
    setConfirmOpen(false);
    setOpen(true);
  };
  if (activeIds.length === 0) return null;

  const loadPreview = () => {
    setError(null);
    if (activeIds.length === 0) {
      setError({ field: null, message: "No records remain to delete." });
      return;
    }
    void preview.mutateAsync({ type, ids: activeIds }).then(
      (result) => {
        // Drop ids another cleanup already removed before showing the preview.
        const missing = new Set(result.missingRecordIds ?? []);
        const remaining = activeIds.filter((id) => !missing.has(id));
        if (missing.size > 0 && remaining.length === 0) {
          // Close explicitly; an empty retry list would unmount the button before this notice.
          setRetryIds(null);
          setPlan(null);
          setOpen(false);
          setConfirmation("");
          setReason("");
          notify.warning("Nothing left to delete.", "Those records were already removed. Refresh the list and choose again.");
          onDone?.();
          return;
        }
        if (remaining.length !== activeIds.length) setRetryIds(remaining);
        setPlan(result);
      },
      (err: unknown) => notify.actionError(err, "Preview failed."),
    );
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!plan) return;
    if (confirmation.trim() !== "DELETE") {
      setError({ field: "confirmation", message: "Type DELETE to confirm a bulk delete." });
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
    void run.mutateAsync({ type, ids: activeIds, confirmation: "DELETE", reason: reason.trim() }).then(
      (note) => {
        setConfirmOpen(false);
        close();
        setPlan(null);
        setConfirmation("");
        setReason("");
        const deleted = note.recordIds.length;
        toast.success(`${deleted} ${deleted === 1 ? BULK_NOUN[type] : BULK_LABEL[type]} permanently deleted.`, { description: type === "audit" ? "One delete note records the removed audit rows." : "Each record kept its own delete note." });
        void queryClient.invalidateQueries();
        onDone?.();
      },
      (err: unknown) => {
        setConfirmOpen(false);
        void queryClient.invalidateQueries();
        const fields = err instanceof ApiRequestError ? err.fields : undefined;
        const remaining = bulkRetryIds(err);
        if (err instanceof ApiRequestError && err.code === "bulk_partial" && remaining.length > 0) {
          setRetryIds(remaining);
          setPlan(null);
          setConfirmation("");
          setError({ field: null, message: `Deleted ${fields?.completedRecordIds?.split(",").filter(Boolean).length ?? "some"} records. ${remaining.length} remain selected; preview them again to retry.` });
          onDone?.();
          return;
        }
        notify.actionError(err, "Bulk delete failed.");
      },
    );
  };

  return (
    <>
      <Button type="button" variant="destructive" className="tw:min-h-11 tw:sm:min-h-8" onClick={openDialog}>
        <Trash2 aria-hidden="true" className="tw:size-4" />
        Delete ({activeIds.length})
      </Button>
      <Dialog open={open} onOpenChange={(next) => (!next && !run.isPending ? close() : undefined)}>
        <PurgeDialogFrame
          title={`Permanently delete ${activeIds.length} selected ${activeIds.length === 1 ? BULK_NOUN[type] : BULK_LABEL[type]}?`}
          description={type === "audit" ? "Deletes the selected audit events. Cannot be undone." : "Deletes the records, linked rows and files. Cannot be undone."}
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
            <div className="tw:flex tw:flex-col tw:gap-4">
              {error ? <PurgeErrorMessage>{error.message}</PurgeErrorMessage> : null}
              <PurgePreviewPrompt audit={type === "audit"} confirmation="DELETE" />
            </div>
          ) : (
            <div className="tw:flex tw:flex-col tw:gap-5">
              <PurgePreviewSummary plan={plan} showMoney={type !== "audit"} />
              <div className="tw:flex tw:flex-col tw:gap-4">
                <div className="tw:flex tw:flex-col tw:gap-1.5">
                  <Label htmlFor="purge-bulk-confirmation">
                    Type DELETE to confirm <span aria-hidden="true" className="tw:text-destructive">*</span>
                  </Label>
                  <Input
                    ref={confirmationRef}
                    id="purge-bulk-confirmation"
                    value={confirmation}
                    placeholder="DELETE"
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    className="tw:placeholder:text-muted-foreground"
                    onChange={(event) => { setConfirmation(event.target.value); setError(null); }}
                    aria-required="true"
                    aria-invalid={error?.field === "confirmation" ? true : undefined}
                    aria-describedby={error?.field === "confirmation" ? "purge-bulk-confirmation-error" : undefined}
                  />
                  {error?.field === "confirmation" ? (
                    <PurgeFieldError id="purge-bulk-confirmation-error">{error.message}</PurgeFieldError>
                  ) : null}
                </div>
                <div className="tw:flex tw:flex-col tw:gap-1.5">
                  <Label htmlFor="purge-bulk-reason">
                    Reason <span aria-hidden="true" className="tw:text-destructive">*</span>
                  </Label>
                  <Textarea
                    ref={reasonRef}
                    id="purge-bulk-reason"
                    rows={3}
                    value={reason}
                    placeholder="Why are these records being permanently deleted?"
                    className="tw:placeholder:text-muted-foreground"
                    onChange={(event) => { setReason(event.target.value); setError(null); }}
                    aria-required="true"
                    aria-invalid={error?.field === "reason" ? true : undefined}
                    aria-describedby={error?.field === "reason" ? "purge-bulk-reason-error" : undefined}
                  />
                  {error?.field === "reason" ? (
                    <PurgeFieldError id="purge-bulk-reason-error">{error.message}</PurgeFieldError>
                  ) : null}
                </div>
              </div>
            </div>
          )}
        </PurgeDialogFrame>
      </Dialog>
      <ConfirmDialog
        open={confirmOpen}
        title={`Permanently delete ${activeIds.length} ${activeIds.length === 1 ? BULK_NOUN[type] : BULK_LABEL[type]}?`}
        description={type === "audit" ? "The ticked audit events are removed. This cannot be undone. One delete note is kept." : "Every linked row and file goes. This cannot be undone. A delete note is kept for each record."}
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

const BULK_LABEL: Record<BulkType, string> = {
  customer: "customers",
  receipt: "receipts",
  sale: "sales",
  member: "members",
  staff: "staff",
  department: "departments",
  role: "roles",
  account: "accounts",
  tierLevel: "card levels",
  product: "products",
  outlet: "outlets",
  referenceEntry: "list entries",
  igpUnit: "units or lots",
  igpProject: "IGP projects",
  audit: "audit events",
};

const BULK_NOUN: Record<BulkType, string> = {
  customer: "customer",
  receipt: "receipt",
  sale: "sale",
  member: "member",
  staff: "staff member",
  department: "department",
  role: "role",
  account: "account",
  tierLevel: "card level",
  product: "product",
  outlet: "outlet",
  referenceEntry: "list entry",
  igpUnit: "unit or lot",
  igpProject: "IGP project",
  audit: "audit event",
};

/**
 * Permanent delete button for one record. It renders nothing unless the account holds
 * `data.purge` (Super Administrator only).
 */
export function PurgeRecordButton({ type, recordId, onDone, label = "Delete permanently" }: { type: RecordType; recordId: string; onDone?: () => void; label?: string }) {
  const canDelete = usePurgeSelection();
  const [open, setOpen] = useState(false);
  if (!canDelete) return null;
  return (
    <>
      <Button type="button" variant="outline" className="tw:min-h-11 tw:sm:min-h-8 tw:text-destructive" onClick={() => setOpen(true)}>
        <Trash2 aria-hidden="true" className="tw:size-4" />
        {label}
      </Button>
      {open ? <PurgeDialog type={type} recordId={recordId} open onClose={() => setOpen(false)} onDone={() => { setOpen(false); onDone?.(); }} /> : null}
    </>
  );
}
