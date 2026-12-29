"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import type { AccreditationRecord } from "@/modules/accreditation/types";
import { manilaToday } from "@/modules/accreditation/dates";
import { useEndAccreditation, useLiftSuspension, useSuspendAccreditation } from "@/data/queries";
import { formatDate } from "@/shared/lib/format-date";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";
import { SelectField, StandardDateField } from "@/shared/forms/modern";
import { ACCREDITATION_ROW_BUTTON, AccreditationActionRow } from "./accreditation-row";

type LifecycleAction = "suspend" | "lift" | "end";

const COPY: Record<LifecycleAction, { button: string; title: string; intro: string; confirmTitle: string; confirmText: string; success: string }> = {
  suspend: {
    button: "Suspend",
    title: "Suspend Selling Rights",
    intro: "Set the first day of the rights suspension. The seller can still sign in to view their records, but new sales and sponsoring dated on or after that day are blocked.",
    confirmTitle: "Suspend this seller?",
    confirmText: "Suspend",
    success: "Suspension recorded.",
  },
  lift: {
    button: "Lift suspension",
    title: "Lift Rights Suspension",
    intro: "The seller returns to Accredited with the same number and dates. The lift date cannot be later than today.",
    confirmTitle: "Lift this suspension?",
    confirmText: "Lift suspension",
    success: "Suspension lifted.",
  },
  end: {
    button: "Record Exit",
    title: "Record Resignation or Termination",
    intro: "Record the kind, the last day and the reason. Sales after the end date are blocked; the seller login closes after it unless the account has another active role.",
    confirmTitle: "End this seller's accreditation?",
    confirmText: "Record end",
    success: "Seller accreditation ended.",
  },
};

export function AccreditationLifecycleActions({
  record,
  memberName,
  canManage,
}: {
  record: AccreditationRecord | null;
  memberName: string;
  canManage: boolean;
}) {
  const [action, setAction] = useState<LifecycleAction | null>(null);
  if (!record || !canManage) return null;
  const canSuspend = record.adminStatus === "active";
  const canLift = record.adminStatus === "suspended";
  const canEnd = record.adminStatus === "active" || record.adminStatus === "suspended";
  return (
    <>
      {canSuspend ? (
        <AccreditationActionRow title="Selling rights" description="Pause new sales and sponsoring">
          <Button type="button" variant="warning" className={ACCREDITATION_ROW_BUTTON} onClick={() => setAction("suspend")}>Suspend</Button>
        </AccreditationActionRow>
      ) : null}
      {canLift ? (
        <AccreditationActionRow title="Selling rights" description="Allow sales and sponsoring again">
          <Button type="button" variant="success" className={ACCREDITATION_ROW_BUTTON} onClick={() => setAction("lift")}>Lift suspension</Button>
        </AccreditationActionRow>
      ) : null}
      {canEnd ? (
        <AccreditationActionRow title="Leaving the company" description="Resignation or termination">
          <Button type="button" variant="destructive" className={ACCREDITATION_ROW_BUTTON} onClick={() => setAction("end")}>
            <LogOut aria-hidden="true" />
            Record Exit
          </Button>
        </AccreditationActionRow>
      ) : null}
      {action ? <LifecycleDialog action={action} record={record} memberName={memberName} onClose={() => setAction(null)} /> : null}
    </>
  );
}

function LifecycleDialog({
  action,
  record,
  memberName,
  onClose,
}: {
  action: LifecycleAction;
  record: AccreditationRecord;
  memberName: string;
  onClose: () => void;
}) {
  const copy = COPY[action];
  const [date, setDate] = useState(manilaToday());
  const [reason, setReason] = useState("");
  const [kind, setKind] = useState<"resigned" | "terminated">("resigned");
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const suspend = useSuspendAccreditation();
  const lift = useLiftSuspension();
  const end = useEndAccreditation();
  const pending = suspend.isPending || lift.isPending || end.isPending;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!reason.trim()) {
      setError("Provide a reason for this change.");
      return;
    }
    if (action === "lift" && date > manilaToday()) {
      setError("The lift date cannot be later than today.");
      return;
    }
    setError(null);
    setConfirmOpen(true);
  };

  const run = () => {
    const trimmed = reason.trim();
    const expectedPrevious = record.adminStatus;
    const request = action === "suspend"
      ? suspend.mutateAsync({ recordId: record.id, data: { startDate: date, reason: trimmed, expectedPrevious } })
      : action === "lift"
        ? lift.mutateAsync({ recordId: record.id, data: { liftDate: date, reason: trimmed, expectedPrevious } })
        : end.mutateAsync({ recordId: record.id, data: { kind, endDate: date, reason: trimmed, expectedPrevious } });
    void request.then(
      () => {
        setConfirmOpen(false);
        toast.success(copy.success, { description: `${memberName} is updated.` });
        onClose();
      },
      (err: unknown) => {
        setConfirmOpen(false);
        notify.actionError(err, `${copy.title} failed.`);
      },
    );
  };

  const confirmDescription = action === "suspend"
    ? `Suspend ${memberName} from ${formatDate(date)}? New sales and sponsoring dated on or after that date are blocked. Existing sales stay.`
    : action === "lift"
      ? `Lift ${memberName}'s suspension from ${formatDate(date)}? They return to Accredited with the same number and dates.`
      : `${kind === "resigned" ? "Record resignation" : "Record termination"} for ${memberName}, with ${formatDate(date)} as the last day? Sales after it are blocked; the login closes after it unless the account has another active role.`;

  return (
    <>
      <Dialog open onOpenChange={(next) => (!next && !pending ? onClose() : undefined)}>
        <DialogContent className="tw:sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription>{copy.intro}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} noValidate className="tw:flex tw:flex-col tw:gap-4">
            {action === "end" ? (
              <SelectField
                id="lifecycle-kind"
                label="Kind"
                required
                value={kind}
                options={[
                  { value: "resigned", label: "Resigned" },
                  { value: "terminated", label: "Terminated" },
                ]}
                onChange={(value) => setKind(value === "terminated" ? "terminated" : "resigned")}
              />
            ) : null}
            <StandardDateField
              id="lifecycle-date"
              label={action === "suspend" ? "Suspension start date" : action === "lift" ? "Lift date" : "End date"}
              required
              value={date}
              onChange={setDate}
            />
            <div className="tw:flex tw:flex-col tw:gap-1.5">
              <Label htmlFor="lifecycle-reason">
                Reason <span aria-hidden="true">*</span>
              </Label>
              <Textarea placeholder={action === "suspend" ? "Why is this seller being suspended?" : action === "lift" ? "Why is the suspension being lifted?" : "Why is this seller leaving?"}
                id="lifecycle-reason"
                rows={3}
                value={reason}
                aria-required="true"
                aria-invalid={error ? true : undefined}
                onChange={(event) => {
                  setReason(event.target.value);
                  setError(null);
                }}
              />
              {error ? <p role="alert" className="tw:text-sm tw:text-destructive">{error}</p> : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} className="tw:min-h-11 tw:sm:min-h-8" onClick={onClose}>Cancel</Button>
              <Button type="submit" className="tw:min-h-11 tw:sm:min-h-8">{copy.button}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmOpen}
        title={copy.confirmTitle}
        description={confirmDescription}
        confirmText={copy.confirmText}
        danger={action === "end"}
        tone={action === "end" ? "destructive" : action === "lift" ? "success" : "warning"}
        pending={pending}
        onConfirm={run}
        onClose={() => (!pending ? setConfirmOpen(false) : undefined)}
      />
    </>
  );
}
