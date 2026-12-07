"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useCommissionRates, useSetContractStartDate } from "@/data/business-queries";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { SelectField, StandardDateField } from "@/shared/forms/modern";
import { formatDate } from "@/shared/lib/format-date";

/**
 * Records the day an Internal Seller's service contract starts. The Qualifying Period runs from that day to one month later,
 * less a day, and the Allowance Review splits each month by it (doc 08 section 15.3).
 */
export function ContractStartDialog({ onClose }: { onClose: () => void }) {
  const directory = useCommissionRates(true).data;
  const action = useSetContractStartDate();
  const [memberId, setMemberId] = useState("");
  const [date, setDate] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  // Only leaders earn allowances, so only SM, SSM and SVD need a start date.
  const leaders = (directory?.members ?? []).filter(({ designation }) => designation === "SM" || designation === "SSM" || designation === "SVD");
  const current = leaders.find(({ id }) => id === memberId)?.contractStartDate ?? null;
  const shown = date ?? current ?? "";
  return (
    <FormDialog open title="Contract Start Date" submitText="Save" pending={action.isPending} error={error} onClose={onClose}
      description="The first month from this date is the Qualifying Period. Without a date, the Allowance Review puts the whole month in the Extended Period."
      onSubmit={() => {
        if (!memberId) { setError("Choose the leader."); return; }
        void action.mutateAsync({ memberId, startDate: shown || null })
          .then(() => { toast.success("Contract start date saved."); onClose(); })
          .catch((failure: Error) => setError(failure.message));
      }}>
      <SelectField label="Leader" value={memberId} required options={leaders.map(({ id, name, designation }) => ({ value: id, label: `${name} · ${designation}` }))}
        onChange={(value) => { setMemberId(value); setDate(null); setError(undefined); }} />
      <StandardDateField label="Contract start date" value={shown} hint={memberId ? (current ? `Currently ${formatDate(current)}. Clear the date to remove it.` : "No start date on record.") : undefined}
        onChange={(value) => { setDate(value); setError(undefined); }} />
    </FormDialog>
  );
}
