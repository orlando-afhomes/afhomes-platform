"use client";

import { useState } from "react";
import { toast } from "sonner";
import { PencilLine } from "lucide-react";
import type { AccreditationRecord } from "@/modules/accreditation/types";
import { useCorrectAccreditationDate } from "@/data/queries";
import { StandardDateField, TextAreaField } from "@/shared/forms/modern";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { Button } from "@/shared/ui/button";
import { ACCREDITATION_ROW_BUTTON, AccreditationActionRow } from "./accreditation-row";

/**
 * Correct the original accreditation date (doc 03). Administrator and Super Administrator only.
 * Before a renewal the expiry and, when the month changes, the current AA number are recomputed;
 * after a renewal only the original date and its history change.
 */
export function AccreditationDateCorrectionAction({ record, canCorrect }: { record: AccreditationRecord | null; canCorrect: boolean }) {
  const correct = useCorrectAccreditationDate();
  const [open, setOpen] = useState(false);
  const [correctedDate, setCorrectedDate] = useState(record?.originalAccreditationDate ?? "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();

  if (!canCorrect || !record || !record.originalAccreditationDate) return null;

  const submit = async () => {
    setError(undefined);
    if (!correctedDate) return setError("Enter the corrected accreditation date.");
    if (!reason.trim()) return setError("A reason is required for a data correction.");
    try {
      const updated = await correct.mutateAsync({
        recordId: record.id,
        correctedDate,
        expectedOriginalDate: record.originalAccreditationDate ?? undefined,
        reason: reason.trim(),
      });
      setOpen(false);
      toast.success("Accreditation date corrected.", {
        description: updated.aaNumber && updated.aaNumber !== record.aaNumber
          ? `New accreditation number ${updated.aaNumber}, valid until ${updated.expiryDate ?? ""}.`
          : undefined,
      });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not correct the accreditation date.");
    }
  };

  return (
    <>
      <AccreditationActionRow title="Accreditation date" description="Fix a wrong date">
        <Button type="button" variant="outline" className={ACCREDITATION_ROW_BUTTON} onClick={() => setOpen(true)}>
          <PencilLine aria-hidden="true" />
          Correct Date
        </Button>
      </AccreditationActionRow>
      <FormDialog
        open={open}
        title="Correct Accreditation Date"
        description="Correct the original accreditation date with a reason. Before a renewal the expiry and, when the month changes, the current number are recomputed; after a renewal only the original date and its history change."
        submitText="Save Correction"
        pending={correct.isPending}
        error={error}
        onClose={() => setOpen(false)}
        onSubmit={() => void submit()}
      >
        <StandardDateField label="Corrected Accreditation Date" required value={correctedDate} onChange={setCorrectedDate} />
        <TextAreaField placeholder="Why is the original date wrong?" label="Reason" required value={reason} onChange={setReason} maxLength={500} />
      </FormDialog>
    </>
  );
}
