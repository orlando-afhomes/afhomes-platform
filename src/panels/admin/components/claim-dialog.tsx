"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useRecordCardClaim } from "@/data/business-queries";
import type { MembershipView } from "@/data/contracts/membership-repository";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { TextField } from "@/shared/forms/modern";

/** Records that the member picked up the card today. Validity starts from this date. */
export function CardClaimDialog({ membership, onClose }: { membership: MembershipView; onClose: () => void }) {
  const claim = useRecordCardClaim();
  const [termsVersion, setTerms] = useState("");
  const [signatureReference, setSignature] = useState("");
  const [error, setError] = useState<string>();
  const submit = async () => {
    try {
      await claim.mutateAsync({ id: membership.id, claim: { termsVersion, signatureReference } });
      toast.success("Card pickup recorded.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not record card pickup.");
    }
  };
  return (
    <FormDialog open title="Record Card Pickup" description={`${membership.customerName} picked up the card today. The card's valid years start from this date.`} submitText="Record Pickup" pending={claim.isPending} error={error} onClose={onClose} onSubmit={() => void submit()}>
      <TextField placeholder="Version number printed on the Terms of Use" label="Terms of Use version accepted" value={termsVersion} onChange={setTerms} />
      <TextField placeholder="Folder or cabinet holding the signature" label="Where the signature is kept" value={signatureReference} onChange={setSignature} />
    </FormDialog>
  );
}
