"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useMembers } from "@/data/queries";
import { rowRef, type OldBatchView, type OldRowView, type OldSeller } from "@/modules/history/types";
import type { Designation } from "@/modules/organization/types";
import { calculateApprovedExpiry } from "@/modules/sales-network/accredited-seller";
import { designationLabel } from "@/modules/sales-network/display";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { SelectField, StandardDateField, TextField } from "@/shared/forms/modern";
import { Button } from "@/shared/ui/button";
import { CheckNotes, FormPart, toggled } from "./old-check";
import { EMPTY_PERSON, PersonFields } from "./old-person";

const EMPTY: OldSeller = { different: [], confirmed: [], memberId: "", person: EMPTY_PERSON, designation: "", parentId: "", teamName: "", aaNumber: "", startDate: "", validUntil: "", previous: [], endedOn: "", endReason: "" };
const POSITIONS = (["SVD", "SSM", "SM", "OST"] as const).map((value) => ({ value, label: designationLabel(value) }));

/** One seller from before this system, with the AA Number on the paper. */
export function SellerDialog({ batch, row, pending, error, onSave, onClose }: { batch: OldBatchView; row: OldRowView | null; pending: boolean; error?: string; onSave: (input: OldSeller) => void; onClose: () => void }) {
  const members = useMembers();
  const [input, setInput] = useState<OldSeller>((row?.input as OldSeller | null) ?? EMPTY);
  const change = (part: Partial<OldSeller>) => setInput((current) => ({ ...current, ...part }));
  const changePrevious = (index: number, part: Partial<OldSeller["previous"][number]>) => change({ previous: input.previous.map((item, at) => (at === index ? { ...item, ...part } : item)) });
  const uplines = [
    ...batch.rowsView.filter((item) => item.id !== row?.id && !item.savedRecordId && item.input).map((item) => ({ value: rowRef(item.id), label: `${item.name} (this batch)` })),
    ...(members.data ?? []).map((member) => ({ value: member.id, label: `${member.displayName} (${member.aaNumber ?? member.designation})` })),
  ];
  const setStart = (startDate: string) => change({ startDate, ...(!input.validUntil || input.validUntil === calculateApprovedExpiry(input.startDate) ? { validUntil: calculateApprovedExpiry(startDate) ?? "" } : {}) });
  return (
    <FormDialog open size="lg" scrollBody title={row ? "Edit Old Seller" : "Add Old Seller"} description="Type what is on the company paper. You can save it now and finish it later."
      submitText="Save Record" pending={pending} error={error} onClose={onClose} onSubmit={() => onSave(input)}>
      {row?.check ? (
        <CheckNotes check={row.check} different={input.different} confirmed={input.confirmed} onAnswer={{
          ...(row.check.matches.some((item) => item.id.startsWith("row:")) ? {} : { same: (match) => change({ memberId: match.id }) }),
          different: (match, on) => change({ different: toggled(input.different, match.id, on) }),
          confirm: (ask, on) => change({ confirmed: toggled(input.confirmed, ask.key, on) }),
        }} />
      ) : null}
      <FormPart title="Seller">
        {input.memberId ? (
          <div className="tw:sm:col-span-2">
            <InfoNote title="Same Person">The accreditation is added to {members.data?.find((member) => member.id === input.memberId)?.displayName ?? "the chosen person"}.{" "}
              <Button type="button" variant="link" className="tw:h-auto tw:p-0" onClick={() => change({ memberId: "" })}>Type Another Person</Button></InfoNote>
          </div>
        ) : <PersonFields value={input.person} onChange={(person) => change({ person })} />}
      </FormPart>
      <FormPart title="Position">
        <SelectField label="Position" required value={input.designation || undefined} options={POSITIONS} onChange={(designation) => change({ designation: designation as Designation })} />
        {input.designation === "SVD" ? <TextField label="Team Name" value={input.teamName} onChange={(teamName) => change({ teamName })} />
          : <SelectField label="Upline" required loading={members.isLoading} value={input.parentId || undefined} options={uplines} onChange={(parentId) => change({ parentId })} hint="Add the upline to this batch first if it is not listed." />}
      </FormPart>
      <FormPart title="Accreditation">
        <TextField label="AA Number" required value={input.aaNumber} onChange={(aaNumber) => change({ aaNumber: aaNumber.toUpperCase() })} hint="Exactly as on the paper." />
        <StandardDateField label="Accreditation Date" required value={input.startDate} onChange={setStart} />
        <StandardDateField label="Valid Until" required value={input.validUntil} onChange={(validUntil) => change({ validUntil })} />
        <StandardDateField label="Ended On" value={input.endedOn} onChange={(endedOn) => change({ endedOn })} hint="Only if the seller resigned or was removed." />
        {input.endedOn ? <TextField label="Reason It Ended" required value={input.endReason} onChange={(endReason) => change({ endReason })} /> : null}
      </FormPart>
      <section aria-label="Previous AA Numbers" className="tw:flex tw:flex-col tw:gap-3">
        <h3 className="tw:m-0 tw:text-sm tw:font-semibold">Previous AA Numbers</h3>
        {input.previous.map((item, index) => (
          <div key={index} className="tw:grid tw:items-end tw:gap-3 tw:rounded-lg tw:border tw:p-3 tw:sm:grid-cols-[1fr_1fr_1fr_auto]">
            <TextField label={`Number ${index + 1}`} required value={item.number} onChange={(number) => changePrevious(index, { number: number.toUpperCase() })} />
            <StandardDateField label="Given On" required value={item.date} onChange={(date) => changePrevious(index, { date })} />
            <StandardDateField label="Replaced On" required value={item.replacedOn} onChange={(replacedOn) => changePrevious(index, { replacedOn })} />
            <Button type="button" variant="outline" aria-label={`Remove previous number ${index + 1}`} className="tw:min-h-11" onClick={() => change({ previous: input.previous.filter((_, at) => at !== index) })}><Trash2 aria-hidden="true" /></Button>
          </div>
        ))}
        <Button type="button" variant="outline" className="tw:min-h-11 tw:self-start tw:sm:min-h-8" onClick={() => change({ previous: [...input.previous, { number: "", date: "", replacedOn: "" }] })}><Plus aria-hidden="true" />Add Previous Number</Button>
      </section>
    </FormDialog>
  );
}
