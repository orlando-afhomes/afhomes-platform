"use client";

import { useRef, useState } from "react";
import { useIssueAppCode } from "@/data/business-queries";
import type { MembershipView } from "@/data/contracts/membership-repository";
import type { AppAccessState, AppCodeResult } from "@/modules/customer-portal/types";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { CheckboxField } from "@/shared/forms/modern";
import { manilaDateOf } from "@/shared/lib/dates";
import { formatDate } from "@/shared/lib/format-date";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";

const stamp = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });

/** The "App access" line of the membership details. */
export function appAccessText(access: AppAccessState): string {
  switch (access.state) {
    case "none": return "Not opened yet";
    case "code_given": return access.codeExpiresAt ? `Code given (valid until ${stamp.format(new Date(access.codeExpiresAt))})` : "Code given";
    case "code_expired": return "Code expired";
    case "open": return access.openedAt ? `App opened on ${formatDate(manilaDateOf(access.openedAt))}` : "App opened";
    case "locked": return "Locked";
  }
}

/**
 * Makes a one-time member app code after the ID check, then shows it once. The code lives only in this dialog's state.
 * `second`: the name of the second cardholder, when the code is for that person.
 */
export function AppCodeDialog({ membership, second, onClose }: { membership: MembershipView; second?: string; onClose: () => void }) {
  const { issue, refresh } = useIssueAppCode(second !== undefined);
  const person = second === undefined ? "member" : "second cardholder";
  const [idChecked, setIdChecked] = useState(false);
  const [idError, setIdError] = useState<string>();
  const [error, setError] = useState<string>();
  const [issued, setIssued] = useState<AppCodeResult | null>(null);
  const codeRef = useRef<HTMLParagraphElement>(null);
  // Blocks a second click before React has rendered the pending state; a second code would cancel the first.
  const running = useRef(false);

  const submit = async () => {
    if (running.current) return;
    if (!idChecked) {
      setIdError(`Check the ${person}'s valid ID in person first.`);
      return;
    }
    running.current = true;
    setError(undefined);
    try {
      setIssued(await issue.mutateAsync(membership.id));
      // The mutation result also holds the code; drop it at once.
      issue.reset();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not make the app code.");
    } finally {
      running.current = false;
    }
  };

  const close = () => {
    // Nothing changed when the dialog is only cancelled, and the membership list is slow to read again.
    const changed = issued !== null || error !== undefined;
    setIssued(null);
    onClose();
    // The list refreshes only now: a failed refresh would remove the table, and the code with it.
    if (changed) refresh();
  };

  if (!issued) {
    return (
      <FormDialog open title={second === undefined ? "Give App Code" : "Second Holder App Code"} description={`${second ?? membership.customerName} · ${membership.cardId}`} submitText="Make Code" pending={issue.isPending} error={error} onClose={close} onSubmit={() => void submit()}>
        {second === undefined
          ? <p>This makes a new one-time code. The member uses it to open the member app and choose a PIN.</p>
          : <p>This makes a one-time code for the second cardholder. They can only look: points, gifts, places and their own card QR. The main cardholder is not affected.</p>}
        <p>If the {person} already uses the app, their current PIN stops working and every phone where {second === undefined ? "the app is open" : "they are signed in"} is signed out. Any earlier code stops working too.</p>
        <CheckboxField label={`I checked the ${person}'s valid ID in person`} checked={idChecked} disabled={issue.isPending} error={idError} onChange={(next) => { setIdChecked(next); setIdError(undefined); }} />
      </FormDialog>
    );
  }

  const groups = [issued.code.slice(0, 4), issued.code.slice(4)];
  return (
    // A stray click outside must not throw away a code that is shown only once.
    <Dialog open disablePointerDismissal onOpenChange={(next) => (!next ? close() : undefined)}>
      <DialogContent initialFocus={codeRef} className="tw:max-h-[90vh] tw:overflow-y-auto tw:sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{second === undefined ? "App Code" : "Second Holder App Code"}</DialogTitle>
          <DialogDescription>{second ?? membership.customerName}</DialogDescription>
        </DialogHeader>
        <p ref={codeRef} tabIndex={-1} role="status" className="tw:rounded-lg tw:border tw:bg-muted/50 tw:px-3 tw:py-5 tw:text-center tw:font-mono tw:text-4xl tw:font-bold tw:tabular-nums tw:outline-none tw:focus-visible:ring-3 tw:focus-visible:ring-ring/50">
          {/* Screen readers hear single digits, not two large numbers. */}
          <span className="tw:sr-only">{groups.map((group) => group.split("").join(" ")).join(", ")}</span>
          <span aria-hidden="true">{groups.join(" ")}</span>
        </p>
        <p className="tw:text-center tw:text-base">Valid until <strong>{stamp.format(new Date(issued.expiresAt))}</strong> (Manila time)</p>
        <p className="tw:text-base">Hand this to the {person} in person. It is shown only once.</p>
        <DialogFooter>
          <Button type="button" className="tw:min-h-11 tw:sm:min-h-8" onClick={close}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
