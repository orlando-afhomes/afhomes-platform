"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useRenewAccreditation } from "@/data/queries";
import { calculateRenewedExpiry, classifyRenewalTiming, manilaToday } from "@/modules/accreditation/dates";
import type { AccreditationRecord } from "@/modules/accreditation/types";
import { DetailList, DetailRow } from "@/shared/components/modern/detail-list";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { StandardDateField } from "@/shared/forms/modern";
import { EMPTY } from "@/shared/lib/empty-value";
import { formatDate } from "@/shared/lib/format-date";

/** The reason a date cannot be used, in the same cases the server refuses. */
export function renewalDateError(expiryDate: string | null, date: string, today: string): string | undefined {
  const timing = classifyRenewalTiming(expiryDate, date);
  if (timing === "invalid") return "Enter a valid date.";
  if (date > today) return "The renewal date cannot be in the future.";
  if (date.endsWith("-02-29")) return "February 29 needs a decision from management first. Use another date.";
  return timing === "too_early" ? "A renewal starts in the month the accreditation ends. Use a date in that month or later." : undefined;
}

/** Renews one seller from the date on the papers. A new accreditation number is issued for that month. */
export function RenewDialog({ record, memberName, onClose }: { record: AccreditationRecord; memberName: string; onClose: () => void }) {
  const renew = useRenewAccreditation();
  const today = manilaToday();
  const [date, setDate] = useState(today);
  const [failure, setFailure] = useState<string>();
  const error = renewalDateError(record.expiryDate, date, today);
  const validUntil = !error && record.expiryDate ? calculateRenewedExpiry(record.expiryDate, date) : null;
  const submit = () => {
    if (error) return;
    renew.mutateAsync({ recordId: record.id, expectedAaNumber: record.aaNumber ?? undefined, renewalDate: date }).then(
      (renewed) => {
        toast.success("Accreditation renewed.", { description: `New accreditation number ${renewed.aaNumber ?? ""}, valid until ${formatDate(renewed.expiryDate)}.` });
        onClose();
      },
      (problem: Error) => setFailure(problem.message),
    );
  };
  return (
    <FormDialog open title="Renew Accreditation?" submitText="Renew" submitVariant="success" pending={renew.isPending} error={failure} onClose={onClose} onSubmit={submit}
      description={`A new accreditation number is issued for ${memberName}. The current number ${record.aaNumber} is kept in the Accreditation Number History, and all sales, team and referrer links carry over.`}>
      <StandardDateField label="Renewal Date" required value={date} error={error} onChange={setDate} hint="The date the renewal papers were accepted." />
      <DetailList>
        <DetailRow term="Current Validity">{`Until ${formatDate(record.expiryDate)}`}</DetailRow>
        <DetailRow term="New Validity">{validUntil ? `Until ${formatDate(validUntil)}` : EMPTY}</DetailRow>
      </DetailList>
    </FormDialog>
  );
}
