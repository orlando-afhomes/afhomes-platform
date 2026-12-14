"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { Money } from "@/shared/components/modern/money";
import { humanize } from "@/shared/lib/humanize";
import { useOperation } from "@/data/business-queries";
import { ApiRequestError } from "@/data/http/client";
import { usePurgePreview, usePurgeSettings, useRunPurge } from "@/data/queries";
import type { PurgePreview, PurgeType } from "@/modules/data-cleanup/types";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";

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
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const loadPreview = () => {
    setError(null);
    void preview.mutateAsync({ type, [ID_KEY[type]]: recordId }).then(setPlan, (err: unknown) => notify.actionError(err, "Preview failed."));
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!plan) return;
    if (confirmation.trim() !== plan.recordLabel) {
      setError(`Type the ${LABEL[type]} exactly: ${plan.recordLabel}`);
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
        <DialogContent className="tw:sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Permanently delete this {TITLE[type]}?</DialogTitle>
            <DialogDescription>
              This permanently deletes the record. It removes every linked row and file, and it cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {!plan ? (
            <div className="tw:flex tw:flex-col tw:gap-4">
              <InfoNote title="Preview first">
                The preview lists every linked row, money, VIP Numbers, closed months and files before anything is deleted.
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
                        <th scope="row" className="tw:px-3 tw:py-2 tw:text-left tw:font-medium">{humanize(table)}</th>
                        <td className="tw:px-3 tw:py-2 tw:text-right">{count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="tw:flex tw:flex-wrap tw:gap-4 tw:text-sm">
                <span>Files: {plan.files}</span>
                <span>Money: <Money value={plan.moneyCentavos} /></span>
                <span>VIP Numbers: {plan.vipNumbers.length ? plan.vipNumbers.join(", ") : "None"}</span>
              </div>
              {plan.warnings.map((warning) => <InfoNote key={warning} title="Warning">{warning}</InfoNote>)}
              <div className="tw:flex tw:flex-col tw:gap-1.5">
                <Label htmlFor={`purge-${type}-confirmation`}>Type the {LABEL[type]} to confirm <span aria-hidden="true">*</span></Label>
                <Input
                  id={`purge-${type}-confirmation`}
                  value={confirmation}
                  onChange={(event) => { setConfirmation(event.target.value); setError(null); }}
                  aria-required="true"
                  aria-invalid={error ? true : undefined}
                />
              </div>
              <div className="tw:flex tw:flex-col tw:gap-1.5">
                <Label htmlFor={`purge-${type}-reason`}>Reason <span aria-hidden="true">*</span></Label>
                <Textarea id={`purge-${type}-reason`} rows={3} value={reason} onChange={(event) => { setReason(event.target.value); setError(null); }} aria-required="true" />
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
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [retryIds, setRetryIds] = useState<string[] | null>(null);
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
      setError("No records remain to delete.");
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
      setError("Type DELETE to confirm a bulk delete.");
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
          setError(`Deleted ${fields?.completedRecordIds?.split(",").filter(Boolean).length ?? "some"} records. ${remaining.length} remain selected; preview them again to retry.`);
          onDone?.();
          return;
        }
        notify.actionError(err, "Bulk delete failed.");
      },
    );
  };

  return (
    <>
      <Button type="button" variant="outline" className="tw:min-h-11 tw:sm:min-h-8 tw:text-destructive" onClick={openDialog}>
        <Trash2 aria-hidden="true" className="tw:size-4" />
        Delete ({activeIds.length})
      </Button>
      <Dialog open={open} onOpenChange={(next) => (!next && !run.isPending ? close() : undefined)}>
        <DialogContent className="tw:sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Permanently delete {activeIds.length} selected {activeIds.length === 1 ? BULK_NOUN[type] : BULK_LABEL[type]}?</DialogTitle>
            <DialogDescription>{type === "audit" ? "The ticked audit events are permanently removed. It cannot be undone." : "Each record and its linked rows and files are permanently removed. It cannot be undone."}</DialogDescription>
          </DialogHeader>
          {!plan ? (
            <div className="tw:flex tw:flex-col tw:gap-4">
              <InfoNote title="Preview first">{type === "audit" ? "The preview counts the audit events that still exist before anything is deleted." : "The preview lists every linked row, money, VIP Numbers, closed months and files before anything is deleted."}</InfoNote>
              {error ? <p role="alert" className="tw:text-sm tw:text-destructive">{error}</p> : null}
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
                        <th scope="row" className="tw:px-3 tw:py-2 tw:text-left tw:font-medium">{humanize(table)}</th>
                        <td className="tw:px-3 tw:py-2 tw:text-right">{count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {type === "audit" ? null : (
                <div className="tw:flex tw:flex-wrap tw:gap-4 tw:text-sm">
                  <span>Files: {plan.files}</span>
                  <span>Money: <Money value={plan.moneyCentavos} /></span>
                  <span>VIP Numbers: {plan.vipNumbers.length ? plan.vipNumbers.join(", ") : "None"}</span>
                </div>
              )}
              {plan.warnings.map((warning) => <InfoNote key={warning} title="Warning">{warning}</InfoNote>)}
              <div className="tw:flex tw:flex-col tw:gap-1.5">
                <Label htmlFor="purge-bulk-confirmation">Type DELETE to confirm <span aria-hidden="true">*</span></Label>
                <Input id="purge-bulk-confirmation" value={confirmation} onChange={(event) => { setConfirmation(event.target.value); setError(null); }} aria-required="true" aria-invalid={error ? true : undefined} />
              </div>
              <div className="tw:flex tw:flex-col tw:gap-1.5">
                <Label htmlFor="purge-bulk-reason">Reason <span aria-hidden="true">*</span></Label>
                <Textarea id="purge-bulk-reason" rows={3} value={reason} onChange={(event) => { setReason(event.target.value); setError(null); }} aria-required="true" />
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
