"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useRecordFollowUp } from "@/data/business-queries";
import { FOLLOW_UP_RESULTS, followUpErrors, type FollowUpInput, type FollowUpResult } from "@/modules/finance/follow-up";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { SelectField, StandardDateField, TextAreaField } from "@/shared/forms/modern";
import { manilaToday } from "@/shared/lib/dates";

/** One call or message about a customer's payments. It changes no payment and no balance. */
export function FollowDialog({ contractId, customerName, onClose }: { contractId: string; customerName: string; onClose: () => void }) {
  const record = useRecordFollowUp();
  const today = manilaToday();
  const [input, setInput] = useState<Omit<FollowUpInput, "result"> & { result: FollowUpResult | "" }>({ contactDate: today, result: "", note: "", nextCallDate: null });
  const [errors, setErrors] = useState<ReturnType<typeof followUpErrors>>({});
  const [failure, setFailure] = useState<string>();
  const change = (part: Partial<typeof input>) => setInput((current) => ({ ...current, ...part }));
  const submit = () => {
    const note = { ...input, result: input.result as FollowUpResult };
    const found = followUpErrors(note, today);
    setErrors(found);
    if (Object.keys(found).length) return;
    record.mutateAsync({ contractId, ...note }).then(
      () => { toast.success("Follow-up saved."); onClose(); },
      (error: Error) => setFailure(error.message),
    );
  };
  return (
    <FormDialog open title="Add Follow-Up" description={customerName} submitText="Save Follow-Up" pending={record.isPending} error={failure} onClose={onClose} onSubmit={submit}>
      <StandardDateField label="Date" required value={input.contactDate} error={errors.contactDate} onChange={(contactDate) => change({ contactDate })} />
      <SelectField label="Result" required value={input.result || undefined} error={errors.result} options={FOLLOW_UP_RESULTS.map(({ value, label }) => ({ value, label }))} onChange={(result) => change({ result: result as FollowUpResult })} />
      <TextAreaField label="Note" required={input.result === "other"} placeholder="What did the customer say?" value={input.note} error={errors.note} onChange={(note) => change({ note })} />
      <StandardDateField label="Next Call Date" value={input.nextCallDate ?? ""} error={errors.nextCallDate} onChange={(value) => change({ nextCallDate: value || null })} hint="Optional. The contract shows under Follow-up call due on this date." />
    </FormDialog>
  );
}
