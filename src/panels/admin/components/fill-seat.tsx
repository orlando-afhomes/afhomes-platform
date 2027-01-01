"use client";

import { useState } from "react";
import type { OrgMember } from "@/modules/organization/types";
import type { SeatFillMethod, SeatVacancy } from "@/modules/sales-network/vacancy";
import { designationLabel } from "@/modules/sales-network/display";
import { manilaToday } from "@/modules/accreditation/dates";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { useFillSeatVacancy } from "@/data/queries";
import { formatDate } from "@/shared/lib/format-date";
import { notify } from "@/shared/components/modern/app-toaster";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { SelectField, StandardDateField } from "@/shared/forms/modern";
import { Button } from "@/shared/ui/button";
import { ACCREDITATION_ROW_BUTTON, AccreditationActionRow } from "./accreditation-row";

const METHODS: Array<{ value: SeatFillMethod; label: string }> = [
  { value: "promotion", label: "Promotion" },
  { value: "transfer", label: "Team transfer" },
];

/** Records who took over a vacant leader seat (doc 02 section 5.1.1). The promotion or transfer itself is done first, on that person's page. */
export function FillSeatAction({ vacancy, seat, members }: { vacancy: SeatVacancy | null; seat: OrgMember; members: readonly OrgMember[] }) {
  const access = useAccessSnapshot();
  const fill = useFillSeatVacancy();
  const [open, setOpen] = useState(false);
  const [holderId, setHolderId] = useState("");
  const [method, setMethod] = useState<SeatFillMethod>("promotion");
  const [filledOn, setFilledOn] = useState("");
  const [error, setError] = useState<string>();
  if (!vacancy || !access.can("sales-network-members", "edit") || !access.operations.has("sales-network.oversight")) return null;
  const position = designationLabel(seat.designation);
  const holders = members.filter((item) => item.id !== seat.id && item.designation === seat.designation && item.status === "active");

  const start = () => {
    setHolderId("");
    setMethod("promotion");
    setFilledOn(manilaToday() > vacancy.startDate ? manilaToday() : vacancy.startDate);
    setError(undefined);
    setOpen(true);
  };
  const submit = async () => {
    if (!holderId) return setError("Choose the person who takes over this seat.");
    if (!filledOn || filledOn < vacancy.startDate) return setError(`Enter a fill date on or after ${formatDate(vacancy.startDate)}.`);
    setError(undefined);
    try {
      await fill.mutateAsync({ vacancyId: vacancy.id, method, filledOn, newHolderMemberId: holderId });
      setOpen(false);
      notify.success("Seat filled.", `${members.find((item) => item.id === holderId)?.displayName ?? "The new leader"} holds this seat from ${formatDate(filledOn)}.`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The seat could not be filled. Try again.");
    }
  };

  return (
    <>
      <AccreditationActionRow title="Vacant seat" description="Record who took over">
        <Button type="button" variant="outline" className={ACCREDITATION_ROW_BUTTON} onClick={start}>Fill Seat</Button>
      </AccreditationActionRow>
      <FormDialog
        open={open}
        title="Fill Vacant Seat"
        description={`${seat.displayName}'s seat is vacant since ${formatDate(vacancy.startDate)}. From the fill date, the team's sales no longer count toward the leader above.`}
        submitText="Fill Seat"
        pending={fill.isPending}
        error={error}
        onClose={() => setOpen(false)}
        onSubmit={() => void submit()}
      >
        <SelectField
          id="fill-seat-holder"
          label="New Leader"
          required
          value={holderId || undefined}
          options={holders.map((item) => ({ value: item.id, label: `${item.displayName}${item.aaNumber ? ` (${item.aaNumber})` : ""}` }))}
          onChange={setHolderId}
          hint={`Only an active ${position} is listed. Promote or transfer the person first, then choose them here.`}
        />
        <SelectField id="fill-seat-method" label="Filled By" required value={method} options={METHODS} onChange={(value) => setMethod(value === "transfer" ? "transfer" : "promotion")} />
        <StandardDateField id="fill-seat-date" label="Fill Date" required value={filledOn} onChange={setFilledOn} />
      </FormDialog>
    </>
  );
}
