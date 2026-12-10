"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useServiceCard } from "@/data/business-queries";
import type { MembershipView } from "@/data/contracts/membership-repository";
import { useCustomersPage } from "@/data/queries";
import type { CardServiceInput } from "@/modules/membership/types";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { CheckboxField, SelectField, TextField } from "@/shared/forms/modern";

export function CardServiceDialog({ membership, onClose }: { membership: MembershipView; onClose: () => void }) {
  // The new holder is found on the server by name, among approved customers and active members (never the whole list).
  const [find, setFind] = useState("");
  const customers = useCustomersPage({ limit: 50, page: 1, status: "holder", q: find.trim() || undefined });
  const action = useServiceCard();
  const [kind, setKind] = useState<CardServiceInput["kind"]>("replacement");
  const [custody, setCustody] = useState<"voided" | "recalled">("voided");
  const [requestReference, setRequest] = useState("");
  const [approvalReference, setApproval] = useState("");
  const [nextCustomerId, setHolder] = useState("");
  const [holderNotified, setNotified] = useState(false);
  const [inheritanceReference, setInheritance] = useState("");
  const [acknowledgementReference, setAcknowledgement] = useState("");
  const [error, setError] = useState<string>();
  const [chosen, setChosen] = useState<{ id: string; displayName: string } | null>(null);
  const holders = (customers.data?.items ?? []).filter((item) => item.id !== membership.customerId);
  const holderOptions = [...(chosen && !holders.some((item) => item.id === chosen.id) ? [chosen] : []), ...holders].map((item) => ({ value: item.id, label: item.displayName }));
  const submit = async () => {
    const references = { requestReference, approvalReference };
    const service: CardServiceInput = kind === "replacement" ? { ...references, kind, custody }
      : kind === "transfer" ? { ...references, kind, nextCustomerId, holderNotified }
        : { ...references, kind, nextCustomerId, inheritanceReference, acknowledgementReference };
    try {
      await action.mutateAsync({ id: membership.id, service });
      toast.success(kind === "replacement" ? "Card replaced." : "Card transferred.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the card change.");
    }
  };
  return (
    <FormDialog open title="Replace or Transfer VIP Card" description={membership.customerName} submitText={kind === "replacement" ? "Replace Card" : "Transfer Card"} pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void submit()}>
      <SelectField label="Card action" value={kind} onChange={setKind} options={[{ value: "replacement", label: "Replace card" }, { value: "transfer", label: "Transfer to another holder" }, { value: "inheritance", label: "Transfer to an heir" }]} />
      <TextField label="Written request reference" required value={requestReference} onChange={setRequest} />
      <TextField label="Management approval reference" required value={approvalReference} onChange={setApproval} />
      {kind === "replacement" ? <SelectField label="Former card" value={custody} onChange={setCustody} options={[{ value: "voided", label: "Voided" }, { value: "recalled", label: "Recalled" }]} />
        : <><TextField label="Find the new holder by name" value={find} onChange={setFind} /><SelectField label="New holder" required value={nextCustomerId} onChange={(value) => { setHolder(value); setChosen(holders.find((item) => item.id === value) ?? null); }} options={holderOptions} /></>}
      {kind === "transfer" ? <CheckboxField label="The former holder was informed about future bookings." checked={holderNotified} onChange={setNotified} /> : null}
      {kind === "inheritance" ? <>
        <TextField label="Inheritance document reference" required value={inheritanceReference} onChange={setInheritance} />
        <TextField label="Signed successor acknowledgement reference" required value={acknowledgementReference} onChange={setAcknowledgement} />
      </> : null}
    </FormDialog>
  );
}
