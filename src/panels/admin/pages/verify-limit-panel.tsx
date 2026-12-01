"use client";

import { useState } from "react";
import { useUpdateVerifyLimit, useVerifyLimit } from "@/data/verify-limit-queries";
import { resetLabel, VERIFY_MAX_SEARCHES_RANGE, VERIFY_RESET_OPTIONS, verifyLimitProblem, type VerifyLimit } from "@/modules/verify-limit/rules";
import { CardSection } from "@/shared/components/modern/card-section";
import { QueryState } from "@/shared/components/modern/query-state";
import { TableSkeleton } from "@/shared/components/modern/skeletons";
import { useConfirmRun } from "@/shared/components/modern/use-confirm-run";
import { SelectField, TextAreaField, TextField } from "@/shared/forms/modern";
import { Button } from "@/shared/ui/button";

const RESET_ITEMS = VERIFY_RESET_OPTIONS.map((option) => ({ value: String(option.hours), label: option.label }));

/**
 * Settings, Public Verify: how many searches one device may make on the public /verify page, and when its tries
 * come back. Super Administrator only (settings.security.manage); every change needs a reason and is audited.
 */
export function VerifyLimitPanel() {
  const query = useVerifyLimit();
  return (
    <QueryState isLoading={query.isLoading} error={query.error} onRetry={() => void query.refetch()} skeleton={<TableSkeleton />}>
      {query.data ? <VerifyLimitForm current={query.data} /> : null}
    </QueryState>
  );
}

function VerifyLimitForm({ current }: { current: VerifyLimit }) {
  const update = useUpdateVerifyLimit();
  const { confirmRun, dialog } = useConfirmRun();
  const [tries, setTries] = useState(String(current.maxSearches));
  const [hours, setHours] = useState(String(current.resetHours));
  const [reason, setReason] = useState("");
  const [showErrors, setShowErrors] = useState(false);

  const next: VerifyLimit = { maxSearches: Number(tries), resetHours: Number(hours) };
  const problem = verifyLimitProblem(next);
  const unchanged = next.maxSearches === current.maxSearches && next.resetHours === current.resetHours;
  const reasonMissing = reason.trim() === "";

  const save = () => {
    setShowErrors(true);
    if (problem || reasonMissing || unchanged) return;
    confirmRun({
      title: "Change the public search limit?",
      description: `Each device will get ${next.maxSearches} ${next.maxSearches === 1 ? "search" : "searches"} every ${resetLabel(next.resetHours)}. This applies to the next search on the public Verify page.`,
      confirmText: "Save limit",
      action: () => update.mutateAsync({ ...next, reason: reason.trim() }).then(() => { setReason(""); setShowErrors(false); }),
      successTitle: "Search limit saved",
      errorTitle: "Could not save the limit",
    });
  };

  return (
    <CardSection
      title="Public Verify search limit"
      description={`Now: ${current.maxSearches} ${current.maxSearches === 1 ? "search" : "searches"} per device every ${resetLabel(current.resetHours)}. Every search counts, whether or not a seller is found. When a device uses all its tries it is blocked, and all tries come back together when the time is up.`}
    >
      <form noValidate className="verify-limit-panel__form tw:flex tw:max-w-md tw:flex-col tw:gap-4" onSubmit={(event) => { event.preventDefault(); save(); }}>
        <TextField
          label="Searches allowed per device"
          required
          inputMode="numeric"
          value={tries}
          maxLength={2}
          hint={`From ${VERIFY_MAX_SEARCHES_RANGE.min} to ${VERIFY_MAX_SEARCHES_RANGE.max}.`}
          error={showErrors && problem && problem.startsWith("Enter") ? problem : undefined}
          onChange={(value) => setTries(value.replace(/\D/g, ""))}
        />
        <SelectField
          label="Tries come back after"
          required
          value={hours}
          options={RESET_ITEMS}
          error={showErrors && problem && !problem.startsWith("Enter") ? problem : undefined}
          onChange={setHours}
        />
        <TextAreaField label="Reason for the change" required value={reason} error={showErrors && reasonMissing ? "Enter the reason." : undefined} onChange={setReason} />
        <div>
          <Button type="submit" disabled={unchanged}>Save limit</Button>
        </div>
      </form>
      {dialog}
    </CardSection>
  );
}
