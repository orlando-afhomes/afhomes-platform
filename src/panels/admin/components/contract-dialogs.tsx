"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApproveDeal, useContractAction, useUpdateContract, useVipProducts } from "@/data/business-queries";
import { usePaymentSchemes } from "@/data/business-queries";
import type { ContractView } from "@/data/contracts/contract-repository";
import type { PaymentView } from "@/data/contracts/payment-repository";
import { CANCELLATION_GROUNDS, CANCELLATION_GROUND_LABELS, type ContractCancellationGround } from "@/modules/contracts/types";
import { creditTransferSplit } from "@/modules/contracts/rules";
import { totalVerifiedCentavos } from "@/modules/finance/rules";
import { schemePriceCentavos } from "@/modules/vip/rules";
import { CheckboxField, SelectField, StandardDateField, TextAreaField, TextField } from "@/shared/forms/modern";
import { parsePesoToCentavos } from "@/shared/lib/money";
import { FormDialog, ReasonDialog } from "@/shared/components/modern/form-dialog";
import { reportHeldDeal } from "../actions/sales-contract";
import { NonStandardTermsList } from "./contract-sections";

type DialogProps = { contract: ContractView; onClose: () => void };
type ReasonProps = DialogProps & { open: boolean };

export function EditContractDialog({ contract, onClose }: DialogProps) {
  const update = useUpdateContract();
  const [dates, setDates] = useState<Record<number, string>>(() => Object.fromEntries(contract.schedule.map((line) => [line.seq, line.dueDate ?? ""])));
  const [accepted, setAccepted] = useState(contract.customerAccepted);
  const [error, setError] = useState<string | undefined>();
  const send = async () => {
    try {
      await update.mutateAsync({ id: contract.id, input: { dueDates: dates, customerAccepted: accepted } });
      toast.success("Contract updated.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save.");
    }
  };
  return (
    <FormDialog open title="Edit Contract Details" description="Due dates come from Annex A of the signed contract." submitText="Save" pending={update.isPending} error={error} onClose={onClose} onSubmit={() => void send()}>
      {contract.schedule.map((line) => (
        <StandardDateField key={line.seq} label={`${line.label} due date`} value={dates[line.seq] ?? ""} onChange={(value) => setDates((current) => ({ ...current, [line.seq]: value }))} />
      ))}
      {contract.customerAccepted ? null : <CheckboxField label="The customer has read and accepted the contract terms." checked={accepted} onChange={setAccepted} />}
    </FormDialog>
  );
}

export function ProposeTermsAmendmentDialog({ contract, onClose }: DialogProps) {
  const action = useContractAction();
  const schemes = usePaymentSchemes();
  const [price, setPrice] = useState(String(contract.priceCentavos / 100));
  const [schemeId, setSchemeId] = useState(contract.schemeId);
  const [reason, setReason] = useState("");
  const [signedReference, setSignedReference] = useState("");
  const [months, setMonths] = useState(String(contract.schedule.filter((line) => line.purpose === "installment").length));
  const [dates, setDates] = useState<Record<number, string>>(() => Object.fromEntries(contract.schedule.map((line) => [line.seq, line.dueDate ?? ""])));
  const [error, setError] = useState<string | undefined>();
  const send = async () => {
    const parsed = Number(price.replace(/,/g, ""));
    if (!Number.isFinite(parsed) || parsed <= 0) return setError("Enter a total price greater than zero.");
    if (!reason.trim()) return setError("Enter the reason for the change.");
    if (contract.signedAgreementRecordedDate && !signedReference.trim()) return setError("Enter the signed amendment reference.");
    try {
      const parsedMonths = Number(months);
      if (contract.classification === "N" && (!Number.isInteger(parsedMonths) || parsedMonths < 1 || parsedMonths > 12)) return setError("Enter between 1 and 12 monthly payments.");
      await action.mutateAsync({ id: contract.id, action: "proposeTermsAmendment", priceCentavos: Math.round(parsed * 100), schemeId, reason: reason.trim(), dueDates: dates, ...(contract.classification === "N" ? { months: parsedMonths } : {}), ...(signedReference ? { signedReference: signedReference.trim() } : {}) });
      toast.success("Amendment submitted for approval.");
      onClose();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not submit the amendment."); }
  };
  return <FormDialog open title="Amend Contract Terms" description="The current price, payment plan, and payment history will be reviewed before any change takes effect." submitText="Submit Amendment" pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void send()}>
    <TextField label="New total price (₱)" required value={price} onChange={setPrice} inputMode="decimal" />
    <SelectField label="Payment plan" required value={schemeId} options={(schemes.data ?? []).filter((item) => item.availability === "available" && item.applicableTiers.includes(contract.productCode)).map((item) => ({ value: item.id, label: item.label }))} onChange={setSchemeId} />
    {contract.classification === "N" ? <TextField label="Monthly payments (1 to 12)" required value={months} onChange={setMonths} inputMode="numeric" /> : null}
    {contract.schedule.map((line) => <StandardDateField key={line.seq} label={`Payment ${line.seq} due date`} value={dates[line.seq] ?? ""} onChange={(value) => setDates((current) => ({ ...current, [line.seq]: value }))} />)}
    <TextAreaField label="Reason" required value={reason} onChange={setReason} />
    {contract.signedAgreementRecordedDate ? <TextField label="Signed amendment reference" required value={signedReference} onChange={setSignedReference} /> : null}
  </FormDialog>;
}

/**
 * Card level change dialog (doc 05 §13 item 7, doc 06 §9.3). Before a VIP Number exists it proposes a
 * Terms Amendment carrying the new product code; after the number exists it requests a replacement sale.
 */
export function TierChangeDialog({ contract, payments, onClose }: DialogProps & { payments: PaymentView[] }) {
  const action = useContractAction();
  const products = (useVipProducts().data ?? []).filter((product) => product.status === "active" && product.approvalStatus === "approved" && product.code !== contract.productCode);
  const schemes = usePaymentSchemes().data ?? [];
  const beforeNumber = !contract.vipNumber;
  const previousRequest = beforeNumber ? contract.termsAmendment : contract.tierChange;
  const returned = previousRequest?.status === "returned" && previousRequest.productCode ? previousRequest : null;
  const [selectedProduct, setProductCode] = useState(returned?.productCode ?? "");
  const productCode = selectedProduct || products[0]?.code || "";
  const target = products.find((product) => product.code === productCode);
  const availableSchemes = schemes.filter((scheme) => scheme.availability === "available" && scheme.applicableTiers.includes(productCode));
  const [schemeId, setSchemeId] = useState(returned?.schemeId ?? availableSchemes[0]?.id ?? contract.schemeId);
  const scheme = availableSchemes.find((item) => item.id === schemeId) ?? availableSchemes[0];
  const special = contract.classification === "N";
  const [price, setPrice] = useState(String((returned?.priceCentavos ?? contract.priceCentavos) / 100));
  const [months, setMonths] = useState(String((returned?.schedule ?? contract.schedule).filter((line) => line.purpose === "installment").length));
  const priceCentavos = special ? parsePesoToCentavos(price) ?? 0 : target && scheme ? schemePriceCentavos(target, scheme) : 0;
  const paidCentavos = totalVerifiedCentavos(payments);
  const split = priceCentavos > 0 ? creditTransferSplit(paidCentavos, priceCentavos) : { creditCentavos: 0, excessCentavos: 0 };
  const [signedReference, setSignedReference] = useState(returned?.signedReference ?? "");
  const [reason, setReason] = useState(returned?.reason ?? "");
  const needsReference = special || !beforeNumber || Boolean(contract.signedAgreementRecordedDate);
  const [error, setError] = useState<string | undefined>();

  const chooseProduct = (value: string) => {
    setProductCode(value);
    const first = schemes.find((item) => item.availability === "available" && item.applicableTiers.includes(value));
    if (first) setSchemeId(first.id);
  };

  const send = async () => {
    if (!target || !scheme) return setError("Choose a card level and payment plan.");
    if (needsReference && !signedReference.trim()) return setError(beforeNumber ? "Enter the signed amendment reference." : "Enter the signed Reservation Agreement or Grant reference.");
    if (!reason.trim()) return setError("Enter the reason for the card level change.");
    if (priceCentavos <= 0) return setError(special ? "Enter the agreed price in pesos, with up to two decimal places." : "Choose a card level and plan with a price.");
    const count = Number(months);
    if (special && (!Number.isInteger(count) || count < 1 || count > 12)) return setError("Enter between 1 and 12 monthly payments.");
    try {
      if (beforeNumber) {
        await action.mutateAsync({ id: contract.id, action: "proposeTermsAmendment", productCode: target.code, priceCentavos, schemeId: scheme.id, reason: reason.trim(), ...(special ? { months: count } : {}), ...(signedReference.trim() ? { signedReference: signedReference.trim() } : {}) });
        toast.success("Level change submitted for approval.");
      } else {
        await action.mutateAsync({ id: contract.id, action: "requestTierChange", productCode: target.code, schemeId: scheme.id, signedReference: signedReference.trim(), reason: reason.trim(), ...(special ? { priceCentavos, months: count } : {}) });
        toast.success(special ? "Card level change sent to the Super Administrator." : "Card level change requested. The Administrator approves it, then a different Finance user confirms it.");
      }
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not submit the card level change.");
    }
  };

  const money = (value: number) => `₱${(value / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}`;
  return (
    <FormDialog open title="Change Card Level" description={beforeNumber ? "No VIP Number is issued yet, so the level changes on this same contract and sale. Approved payments stay on the contract." : "A new VIP Number and a replacement sale are created. All verified money is credited to the new level; any excess goes to Finance refund review."} submitText={beforeNumber ? "Submit Level Change" : "Request Level Change"} pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void send()}>
      <SelectField label="New card level" required value={productCode} options={products.map((product) => ({ value: product.code, label: product.name || product.tier }))} onChange={chooseProduct} />
      <SelectField label="Payment plan" required value={scheme?.id ?? ""} options={availableSchemes.map((item) => ({ value: item.id, label: item.label }))} onChange={setSchemeId} />
      {special ? <>
        <TextField label="Agreed total price (₱)" required value={price} onChange={setPrice} inputMode="decimal" />
        <TextField label="Monthly payments (1 to 12)" required value={months} onChange={setMonths} inputMode="numeric" />
      </> : null}
      {target && scheme && priceCentavos > 0 ? (
        <div className="tw:rounded-md tw:border tw:border-border tw:p-3 tw:text-sm">
          <div className="tw:grid tw:grid-cols-2 tw:gap-2">
            <span className="tw:text-muted-foreground">New price</span><span className="tw:text-right tw:font-medium">{money(priceCentavos)}</span>
            <span className="tw:text-muted-foreground">Verified money credited</span><span className="tw:text-right">{money(split.creditCentavos)}</span>
            <span className="tw:text-muted-foreground">{split.excessCentavos > 0 ? "Excess for refund review" : "Balance after credit"}</span><span className="tw:text-right">{money(split.excessCentavos > 0 ? split.excessCentavos : Math.max(0, priceCentavos - split.creditCentavos))}</span>
          </div>
          <p className="tw:mt-2 tw:text-muted-foreground">{beforeNumber ? "The Terms Amendment rebuilds the schedule, benefits, validity and payment code. Any excess is flagged for Finance refund review." : "The old sale closes as Upgraded or Downgraded under OCT R32: released unpaid commissions are held and paid commissions are clawed back. The new sale earns at its own level from zero."}</p>
        </div>
      ) : null}
      <TextField label={beforeNumber ? "Signed amendment reference" : "Signed Reservation Agreement or Grant reference"} required={needsReference} value={signedReference} onChange={setSignedReference} />
      <TextAreaField label="Reason" required value={reason} onChange={setReason} />
    </FormDialog>
  );
}

export function ApproveLevelChangeDialog({ contract, onClose }: DialogProps) {
  const action = useContractAction();
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string>();
  const change = contract.vipNumber ? contract.tierChange : contract.termsAmendment;
  const send = async () => {
    const signedApproval = reference.trim();
    if (!signedApproval || signedApproval === change?.signedReference) return setError("Enter a separate signed approval reference.");
    try {
      await action.mutateAsync({ id: contract.id, action: contract.vipNumber ? "approveTierChange" : "approveTermsAmendment", reference: signedApproval });
      toast.success("Level change approved and awaiting confirmation.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not approve the level change.");
    }
  };
  return <FormDialog open title="Approve Non-Standard Level Change" description={`Signed agreement or amendment reference: ${change?.signedReference ?? "Not recorded"}. Enter the separate signed approval reference.`} submitText="Approve Level Change" pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void send()}>
    <TextField label="Signed approval reference" required value={reference} onChange={setReference} />
  </FormDialog>;
}

export function RequestCancellationDialog({ contract, onClose }: DialogProps) {  const action = useContractAction();
  const [ground, setGround] = useState<ContractCancellationGround>("voluntary_withdrawal");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const send = async () => {
    if (!reason.trim()) return setError("A reason is required.");
    try {
      await action.mutateAsync({ id: contract.id, action: "requestCancel", ground, reason: reason.trim() });
      toast.success("Cancellation requested. Finance confirms or declines it.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save.");
    }
  };
  return (
    <FormDialog open title="Request Cancellation" description="This contract has verified payments. Under the Reservation Agreement the company keeps them on cancellation. Finance must confirm the request." submitText="Request Cancellation" submitVariant="warning" pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void send()}>
      <SelectField label="Ground" required value={ground} options={CANCELLATION_GROUNDS.map((value) => ({ value, label: CANCELLATION_GROUND_LABELS[value] }))} onChange={setGround} />
      <TextAreaField label="Reason" required value={reason} onChange={setReason} />
    </FormDialog>
  );
}

export function ReturnContractDialog({ contract, open, onClose }: ReasonProps) {
  const action = useContractAction();
  return <ReasonDialog open={open} title="Request Fix" description="The preparer can correct the contract and submit it again." confirmText="Return" tone="warning" successText="Contract returned." onClose={onClose} onSubmit={(reason) => action.mutateAsync({ id: contract.id, action: "return", reason })} />;
}

/** Finance sends back Non-Standard terms; both approvals are cleared (doc 05 §10.2 step 3). */
export function SendBackNonStandardDialog({ contract, open, onClose }: ReasonProps) {
  const action = useContractAction();
  return <ReasonDialog open={open} title="Send Back Non-Standard Terms" description="The contract goes back to the preparer to fix the price, payments or reason. The Administrator and Finance then approve it again." confirmText="Send Back" tone="warning" successText="Contract sent back." onClose={onClose} onSubmit={(reason) => action.mutateAsync({ id: contract.id, action: "return", reason })} />;
}

/** "Approve deal" for Non-Standard terms not yet approved: shows the difference and asks for the signed approval reference (doc 05 §10.2 step 1). */
export function ApproveNonStandardDealDialog({ contract, onClose }: DialogProps) {
  const approveDeal = useApproveDeal();
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string | undefined>();
  const send = async () => {
    if (!reference.trim()) return setError("Enter the signed approval reference.");
    setError(undefined);
    try {
      reportHeldDeal(await approveDeal.mutateAsync({ contractId: contract.id, approvalReference: reference.trim() }));
      toast.success("Deal approved.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not approve the deal.");
    }
  };
  return (
    <FormDialog open title="Approve This Deal?" description="This records your approval of the Non-Standard terms and confirms the signed Reservation Agreement is on file. The first scheduled payment after the reservation fee must be approved before the VIP Number is issued. Finance confirms the terms before finalization." submitText="Approve Deal" submitVariant="success" pending={approveDeal.isPending} error={error} onClose={onClose} onSubmit={() => void send()}>
      <NonStandardTermsList contract={contract} />
      <TextField label="Signed approval reference" required value={reference} onChange={setReference} maxLength={120} />
    </FormDialog>
  );
}

export function CancelContractDialog({ contract, open, onClose }: ReasonProps) {
  const action = useContractAction();
  return <ReasonDialog open={open} title="Cancel Contract" description="The linked sale and membership are cancelled. This is recorded in the audit history." confirmText="Cancel Contract" danger successText="Contract cancelled." onClose={onClose} onSubmit={(reason) => action.mutateAsync({ id: contract.id, action: "cancel", reason })} />;
}

export function ApproveArrangementDialog({ contract, open, onClose }: ReasonProps) {
  const action = useContractAction();
  return <ReasonDialog open={open} title="Approve Special Arrangement" description={`Record the written approval for ${contract.arrangement?.schemeLabel ?? "this arrangement"}. Enter the reference of the signed approval.`} confirmText="Approve" tone="success" successText="Arrangement approved." onClose={onClose} onSubmit={(reason) => action.mutateAsync({ id: contract.id, action: "approveArrangement", reference: reason })} />;
}

export function ResolvePaymentCodeDialog({ contract, open, onClose }: ReasonProps) {
  const action = useContractAction();
  return <ReasonDialog open={open} title="Set Code" description="Finds the payment code (part of the VIP Number) from the approved mapping for this payment plan and card level. Enter the reference of the approval." confirmText="Set Code" successText="Payment code recorded." onClose={onClose} onSubmit={(reason) => action.mutateAsync({ id: contract.id, action: "resolvePaymentCode", reference: reason })} />;
}

export function ConfirmCancellationDialog({ contract, open, onClose }: ReasonProps) {
  const action = useContractAction();
  return <ReasonDialog open={open} title="Confirm Cancellation, Payments Kept" description="The contract, sale and pending membership are cancelled. Verified payments stay on record as kept by the company, a Confirmed Sale is undone this month, and unpaid commissions go on hold." confirmText="Confirm Cancellation" danger successText="Contract cancelled, payments kept." onClose={onClose} onSubmit={(reason) => action.mutateAsync({ id: contract.id, action: "decideCancel", decision: "confirm", reason })} />;
}

export function DeclineCancellationDialog({ contract, open, onClose }: ReasonProps) {
  const action = useContractAction();
  return <ReasonDialog open={open} title="Decline Cancellation" description="The contract stays as it is. The request and your reason are recorded in the audit history." confirmText="Decline" tone="warning" successText="Cancellation request declined." onClose={onClose} onSubmit={(reason) => action.mutateAsync({ id: contract.id, action: "decideCancel", decision: "decline", reason })} />;
}
