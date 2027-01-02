"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useStopFamily } from "@/data/business-queries";
import type { MembershipView } from "@/data/contracts/membership-repository";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { TextAreaField } from "@/shared/forms/modern";

/** Ends the member app access of the second cardholder of a card. */
export function FamilyStopDialog({ membership, onClose }: { membership: MembershipView; onClose: () => void }) {
  const stop = useStopFamily();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();

  const submit = async () => {
    if (!reason.trim()) return setError("Write a reason.");
    setError(undefined);
    try {
      await stop.mutateAsync({ id: membership.id, reason: reason.trim() });
      toast.success("Second holder app stopped.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not stop the access.");
    }
  };

  return (
    <FormDialog open title="Stop Second Holder App" description={`${membership.familyName} · ${membership.cardId}`} submitText="Stop Access" submitVariant="destructive" pending={stop.isPending} error={error} onClose={onClose} onSubmit={() => void submit()}>
      <p>The second cardholder is signed out on every phone and needs a new code to come back. The main cardholder is not affected.</p>
      <TextAreaField label="Reason" required placeholder="The member asked us to stop it" value={reason} onChange={setReason} />
    </FormDialog>
  );
}
