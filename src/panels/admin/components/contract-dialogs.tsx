"use client";

import { useState } from "react";
import { BadgeCheck, Tag, Wallet } from "lucide-react";
import { toast } from "sonner";
import { useApproveDeal, useContractAction, useContractPayments, useUpdateContract, useVipProducts } from "@/data/business-queries";
import { usePaymentSchemes } from "@/data/business-queries";
import type { ContractView } from "@/data/contracts/contract-repository";
import type { PaymentView } from "@/data/contracts/payment-repository";
import { CANCELLATION_GROUNDS, CANCELLATION_GROUND_LABELS, type ContractCancellationGround } from "@/modules/contracts/types";
import { buildNonStandardSchedule, buildSchedule, creditTransferSplit } from "@/modules/contracts/rules";
import { totalVerifiedCentavos } from "@/modules/finance/rules";
import { schemePriceCentavos } from "@/modules/vip/rules";
import { CheckboxField, MoneyField, SelectField, StandardDateField, TextAreaField, TextField } from "@/shared/forms/modern";
import { manilaToday } from "@/shared/lib/dates";
import { centavosToInputText, formatPeso, parsePesoToCentavos } from "@/shared/lib/money";
import { FormDialog, ReasonDialog } from "@/shared/components/modern/form-dialog";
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
  const product = (useVipProducts().data ?? []).find((item) => item.code === contract.productCode);
  const [price, setPrice] = useState(centavosToInputText(contract.priceCentavos));
  const [schemeId, setSchemeId] = useState(contract.schemeId);
  const [reason, setReason] = useState("");
  const [months, setMonths] = useState(String(contract.schedule.filter((line) => line.purpose === "installment").length));
  const currentDates = () => Object.fromEntries(contract.schedule.map((line) => [line.seq, line.dueDate ?? ""]));
  const [dates, setDates] = useState<Record<number, string>>(currentDates);
  const [error, setError] = useState<string | undefined>();
  const scheme = schemes.data?.find((item) => item.id === schemeId);
  const normalPrice = product && scheme ? schemePriceCentavos(product, scheme) : null;
  // Another plan has its own payments and due dates, counted from the reservation date (doc 05 item 27). Only dates typed here are sent.
  const planChanged = schemeId !== contract.schemeId;
  const reservationDate = contract.schedule.find((line) => line.purpose === "reservation")?.dueDate ?? manilaToday();
  const lines = !planChanged ? contract.schedule
    : !product || !scheme ? []
      : contract.classification === "N" ? buildNonStandardSchedule(parsePesoToCentavos(price) ?? 0, scheme.reservationCentavos ?? 0, Number(months), reservationDate).schedule
        : buildSchedule(product, scheme, reservationDate).schedule;
  const choosePlan = (value: string) => {
    setSchemeId(value);
    setDates(value === contract.schemeId ? currentDates() : {});
    const next = schemes.data?.find((item) => item.id === value);
    // A Non-Standard price is agreed with the customer, so a plan change never replaces it.
    if (contract.classification === "N" || !product || !next) return;
    setPrice(centavosToInputText(value === contract.schemeId ? contract.priceCentavos : schemePriceCentavos(product, next)));
  };
  const send = async () => {
    const parsed = Number(price.replace(/,/g, ""));
    if (!Number.isFinite(parsed) || parsed <= 0) return setError("Enter a total price greater than zero.");
    if (!reason.trim()) return setError("Enter the reason for the change.");
    try {
      const parsedMonths = Number(months);
      if (contract.classification === "N" && (!Number.isInteger(parsedMonths) || parsedMonths < 1 || parsedMonths > 12)) return setError("Enter between 1 and 12 monthly payments.");
      await action.mutateAsync({ id: contract.id, action: "proposeTermsAmendment", priceCentavos: Math.round(parsed * 100), schemeId, reason: reason.trim(), dueDates: dates, ...(contract.classification === "N" ? { months: parsedMonths } : {}) });
      toast.success("Terms change submitted for approval.");
      onClose();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not submit the terms change."); }
  };
  return <FormDialog open title="Change Contract Terms" description="The current price, payment plan, and payment history will be reviewed before any change takes effect." submitText="Submit Terms Change" pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void send()}>
    <MoneyField label="New total price" required value={price} onChange={setPrice} />
    {normalPrice !== null && parsePesoToCentavos(price) !== normalPrice ? <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">Normal price for this plan: {formatPeso(normalPrice)}</p> : null}
    <SelectField label="Payment plan" required value={schemeId} options={(schemes.data ?? []).filter((item) => item.availability === "available" && item.applicableTiers.includes(contract.productCode)).map((item) => ({ value: item.id, label: item.label }))} onChange={choosePlan} />
    {contract.classification === "N" ? <TextField label="Monthly payments (1 to 12)" required value={months} onChange={setMonths} inputMode="numeric" /> : null}
    {lines.map((line) => <StandardDateField key={line.seq} label={`Payment ${line.seq} due date`} value={dates[line.seq] ?? line.dueDate ?? ""} onChange={(value) => setDates((current) => ({ ...current, [line.seq]: value }))} />)}
    <TextAreaField placeholder="Why are the price or payments changing?" label="Reason" required value={reason} onChange={setReason} />
    {contract.signedAgreementRecordedDate ? <TextField label="Signed Reference" value="Assigned Automatically" onChange={() => undefined} disabled hint="The system numbers the signed terms change." /> : null}
  </FormDialog>;
}

/**
 * Card level change dialog (doc 05 §13 item 7, doc 06 §9.3). Before a VIP Number exists it proposes a
 * terms change carrying the new product code; after the number exists it requests a replacement sale.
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
  const [price, setPrice] = useState(centavosToInputText(returned?.priceCentavos ?? contract.priceCentavos));
  const [months, setMonths] = useState(String((returned?.schedule ?? contract.schedule).filter((line) => line.purpose === "installment").length));
  const priceCentavos = special ? parsePesoToCentavos(price) ?? 0 : target && scheme ? schemePriceCentavos(target, scheme) : 0;
  const paidCentavos = totalVerifiedCentavos(payments);
  const split = priceCentavos > 0 ? creditTransferSplit(paidCentavos, priceCentavos) : { creditCentavos: 0, excessCentavos: 0 };
  const [reason, setReason] = useState(returned?.reason ?? "");
  const [error, setError] = useState<string | undefined>();

  const chooseProduct = (value: string) => {
    setProductCode(value);
    const first = schemes.find((item) => item.availability === "available" && item.applicableTiers.includes(value));
    if (first) setSchemeId(first.id);
  };

  const send = async () => {
    if (!target || !scheme) return setError("Choose a card level and payment plan.");
    if (!reason.trim()) return setError("Enter the reason for the card level change.");
    if (priceCentavos <= 0) return setError(special ? "Enter the agreed price in pesos, with up to two decimal places." : "Choose a card level and plan with a price.");
    const count = Number(months);
    if (special && (!Number.isInteger(count) || count < 1 || count > 12)) return setError("Enter between 1 and 12 monthly payments.");
    try {
      if (beforeNumber) {
        await action.mutateAsync({ id: contract.id, action: "proposeTermsAmendment", productCode: target.code, priceCentavos, schemeId: scheme.id, reason: reason.trim(), ...(special ? { months: count } : {}) });
        toast.success("Level change submitted for approval.");
      } else {
        await action.mutateAsync({ id: contract.id, action: "requestTierChange", productCode: target.code, schemeId: scheme.id, reason: reason.trim(), ...(special ? { priceCentavos, months: count } : {}) });
        toast.success(special ? "Card level change sent to the Super Administrator." : "Card level change requested. The Administrator approves it, then a different Finance user confirms it.");
      }
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not submit the card level change.");
    }
  };

  const money = (value: number) => `₱${(value / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}`;
  return (
    <FormDialog open title="Change Card Level" description={beforeNumber ? "No VIP Number yet. This change keeps the same contract, sale, and approved payments." : "New VIP Number and replacement sale. Excess to Finance review."} submitText={beforeNumber ? "Submit Change" : "Request Level Change"} pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void send()}>
      <SelectField label="New card level" required value={productCode} options={products.map((product) => ({ value: product.code, label: product.name || product.tier }))} onChange={chooseProduct} />
      <SelectField label="Payment plan" required value={scheme?.id ?? ""} options={availableSchemes.map((item) => ({ value: item.id, label: item.label }))} onChange={setSchemeId} />
      {special ? <>
        <MoneyField label="Agreed total price" required value={price} onChange={setPrice} />
        <TextField label="Monthly payments (1 to 12)" required value={months} onChange={setMonths} inputMode="numeric" />
      </> : null}
      {target && scheme && priceCentavos > 0 ? (
        <div className="tw:rounded-md tw:border tw:border-border tw:p-3 tw:text-sm">
          <dl className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:gap-2">
            <dt className="tw:flex tw:items-center tw:gap-2 tw:text-muted-foreground"><Tag aria-hidden="true" className="tw:size-4 tw:shrink-0" />New Price:</dt>
            <dd className="tw:text-right tw:font-medium">{money(priceCentavos)}</dd>
            <dt className="tw:flex tw:items-center tw:gap-2 tw:text-muted-foreground"><BadgeCheck aria-hidden="true" className="tw:size-4 tw:shrink-0" />Verified Money Credited:</dt>
            <dd className="tw:text-right">{money(split.creditCentavos)}</dd>
            <dt className="tw:flex tw:items-center tw:gap-2 tw:text-muted-foreground"><Wallet aria-hidden="true" className="tw:size-4 tw:shrink-0" />{split.excessCentavos > 0 ? "Excess for Refund Review:" : "Balance After Credit:"}</dt>
            <dd className="tw:text-right">{money(split.excessCentavos > 0 ? split.excessCentavos : Math.max(0, priceCentavos - split.creditCentavos))}</dd>
          </dl>
          <hr className="tw:my-4 tw:border-0 tw:border-t tw:border-border" />
          <p className="tw:text-muted-foreground">{beforeNumber ? "Rebuilds the schedule, benefits, validity and payment code. Excess goes to Finance review." : "Old sale closes as Upgraded or Downgraded. New sale starts from zero."}</p>
        </div>
      ) : null}
      <TextField label={beforeNumber ? "Signed Reference" : "Signed Agreement Reference"} value={returned?.signedReference ?? "Assigned Automatically"} onChange={() => undefined} disabled hint="The system numbers the signed agreement." />
      <TextAreaField placeholder="Why is the customer changing card level?" label="Reason" required value={reason} onChange={setReason} />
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
  return <FormDialog open title="Approve Non-Standard Level Change" description={`Signed agreement or terms change reference: ${change?.signedReference ?? "Not recorded"}. Enter the separate signed approval reference.`} submitText="Approve Level Change" pending={action.isPending} error={error} onClose={onClose} onSubmit={() => void send()}>
    <TextField placeholder="Signed approval document number" label="Signed approval reference" required value={reference} onChange={setReference} />
  </FormDialog>;
}

/** Loads the contract's payments for the level-change dialog, so a list row can open it without prefetching them. */
export function TierChangeDialogForContract({ contract, onClose }: DialogProps) {
  const payments = useContractPayments(contract.id).data?.items ?? [];
  return <TierChangeDialog contract={contract} payments={payments} onClose={onClose} />;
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
      <TextAreaField placeholder="What did the customer say or do?" label="Reason" required value={reason} onChange={setReason} />
    </FormDialog>
  );
}

export function ReturnContractDialog({ contract, open, onClose }: ReasonProps) {
  const action = useContractAction();
  return <ReasonDialog placeholder="What must the preparer correct?" open={open} title="Request Fix" description="The preparer can correct the contract and submit it again." confirmText="Return" tone="warning" successText="Contract returned." onClose={onClose} onSubmit={(reason) => action.mutateAsync({ id: contract.id, action: "return", reason })} />;
}

/** Finance sends back Non-Standard terms; both approvals are cleared (doc 05 §10.2 step 3). */
export function SendBackNonStandardDialog({ contract, open, onClose }: ReasonProps) {
  const action = useContractAction();
  return <ReasonDialog placeholder="Which price, payment or reason must be fixed?" open={open} title="Send Back Non-Standard Terms" description="The contract goes back to the preparer to fix the price, payments or reason. The Administrator and Finance then approve it again." confirmText="Send Back" tone="warning" successText="Contract sent back." onClose={onClose} onSubmit={(reason) => action.mutateAsync({ id: contract.id, action: "return", reason })} />;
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
      await approveDeal.mutateAsync({ contractId: contract.id, approvalReference: reference.trim() });
      toast.success("Deal approved.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not approve the deal.");
    }
  };
  return (
    <FormDialog open title="Approve This Deal?" description="This approves the customer, sale, and Non-Standard terms. The signed Reservation Agreement is recorded separately after the VIP Number is issued. Finance must confirm the Non-Standard terms." submitText="Approve Deal" submitVariant="success" pending={approveDeal.isPending} error={error} onClose={onClose} onSubmit={() => void send()}>
      <NonStandardTermsList contract={contract} />
      <TextField placeholder="Signed approval document number" label="Signed approval reference" required value={reference} onChange={setReference} maxLength={120} />
    </FormDialog>
  );
}

export function CancelContractDialog({ contract, open, onClose }: ReasonProps) {
  const action = useContractAction();
  return <ReasonDialog placeholder="Why is this contract being cancelled?" open={open} title="Cancel Contract" description="The linked sale and membership are cancelled. This is recorded in the audit history." confirmText="Cancel Contract" danger successText="Contract cancelled." onClose={onClose} onSubmit={(reason) => action.mutateAsync({ id: contract.id, action: "cancel", reason })} />;
}

export function ApproveArrangementDialog({ contract, open, onClose }: ReasonProps) {
  const action = useContractAction();
  return <ReasonDialog placeholder="Signed approval document number" open={open} title="Approve Special Arrangement" label="Signed approval reference" description={`Record the written approval for ${contract.arrangement?.schemeLabel ?? "this arrangement"}. Enter the reference of the signed approval.`} confirmText="Approve" tone="success" successText="Arrangement approved." onClose={onClose} onSubmit={(reason) => action.mutateAsync({ id: contract.id, action: "approveArrangement", reference: reason })} />;
}

export function ResolvePaymentCodeDialog({ contract, open, onClose }: ReasonProps) {
  const action = useContractAction();
  return <ReasonDialog placeholder="Approval document number" open={open} title="Set Code" label="Approval reference" description="Finds the payment code (part of the VIP Number) from the approved mapping for this payment plan and card level. Enter the reference of the approval." confirmText="Set Code" successText="Payment code recorded." onClose={onClose} onSubmit={(reason) => action.mutateAsync({ id: contract.id, action: "resolvePaymentCode", reference: reason })} />;
}

export function ConfirmCancellationDialog({ contract, open, onClose }: ReasonProps) {
  const action = useContractAction();
  return <ReasonDialog placeholder="Why is this cancellation confirmed?" open={open} title="Confirm Cancellation, Payments Kept" description="The contract, sale and pending membership are cancelled. Verified payments stay on record as kept by the company, a Confirmed Sale is undone this month, and unpaid commissions go on hold." confirmText="Confirm Cancellation" danger successText="Contract cancelled, payments kept." onClose={onClose} onSubmit={(reason) => action.mutateAsync({ id: contract.id, action: "decideCancel", decision: "confirm", reason })} />;
}

export function DeclineCancellationDialog({ contract, open, onClose }: ReasonProps) {
  const action = useContractAction();
  return <ReasonDialog placeholder="Why should the contract continue?" open={open} title="Decline Cancellation" description="The contract stays as it is. The request and your reason are recorded in the audit history." confirmText="Decline" tone="warning" successText="Cancellation request declined." onClose={onClose} onSubmit={(reason) => action.mutateAsync({ id: contract.id, action: "decideCancel", decision: "decline", reason })} />;
}
