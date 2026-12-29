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
  const [kind, setKind] = useState<"transfer" | "inheritance">("transfer");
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
    const service: CardServiceInput = kind === "transfer" ? { ...references, kind, nextCustomerId, holderNotified }
        : { ...references, kind, nextCustomerId, inheritanceReference, acknowledgementReference };
    try {
      await action.mutateAsync({ id: membership.id, service });
      toast.success("Card transferred.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the card change.");
    }
  };
  return (
    <FormDialog open title="Transfer VIP Card" description={membership.customerName} submitText="Transfer Card" pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void submit()}>
      <SelectField label="Card action" value={kind} onChange={setKind} options={[{ value: "transfer", label: "Transfer to another holder" }, { value: "inheritance", label: "Transfer to an heir" }]} />
      <TextField placeholder="Date or number of the member's request letter" label="Written request reference" required value={requestReference} onChange={setRequest} />
      <TextField placeholder="Signed management approval number" label="Management approval reference" required value={approvalReference} onChange={setApproval} />
      <TextField placeholder="Type the new holder's name" label="Find the new holder by name" value={find} onChange={setFind} /><SelectField label="New holder" required value={nextCustomerId} onChange={(value) => { setHolder(value); setChosen(holders.find((item) => item.id === value) ?? null); }} options={holderOptions} />
      {kind === "transfer" ? <CheckboxField label="The former holder was informed about future bookings." checked={holderNotified} onChange={setNotified} /> : null}
      {kind === "inheritance" ? <>
        <TextField placeholder="Deed or document number for the inheritance" label="Inheritance document reference" required value={inheritanceReference} onChange={setInheritance} />
        <TextField placeholder="Signed acknowledgement number" label="Signed successor acknowledgement reference" required value={acknowledgementReference} onChange={setAcknowledgement} />
      </> : null}
    </FormDialog>
  );
}
