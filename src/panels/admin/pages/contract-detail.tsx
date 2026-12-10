"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { useApproveDeal, useContractAction, useMarkSaleDefaulted, useOperation, useSaleOfContract } from "@/data/business-queries";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { canCorrectPayment } from "@/modules/identity/record-scope";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { ReasonDialog } from "@/shared/components/modern/form-dialog";
import { Button } from "@/shared/ui/button";
import { outstandingBalanceCentavos, totalVerifiedCentavos } from "@/modules/finance/rules";
import { BizBadge } from "@/shared/components/business/biz-badge";
import { EMPTY } from "@/shared/lib/empty-value";
import { formatDate } from "@/shared/lib/format-date";
import { ApproveArrangementDialog, ApproveNonStandardDealDialog, CancelContractDialog, EditContractDialog, ProposeTermsAmendmentDialog, RequestCancellationDialog, ResolvePaymentCodeDialog, ReturnContractDialog, SendBackNonStandardDialog, TierChangeDialog } from "../components/contract-dialogs";
import { ContractDetailTabs, type ContractDetailTab } from "../components/contract-tabs";
import { approveDealConfirm, approveTierChangeConfirm, buildContractMenuProps, canConfirmNonStandard, confirmNonStandardConfirm, confirmTierChangeConfirm, distinctActionButtonVariants, needsNonStandardApproval, orderActionItems } from "../actions/sales-contract";
import { ContractStatusCard, ContractSummaryCard } from "../components/contract-cards";
import { ContractCommissionRateNotice, ContractHistorySection, ContractLedgerSection, ContractMilestonesSection, ContractNonStandardSection, ContractPageFrame, ContractPaymentsSection, ContractScheduleSection, ContractTermsSection, ContractTiles } from "../components/contract-sections";
import { PaymentSubmitDialog, usePaymentActions, useUnmatchedReceiptActions } from "../components/payment-actions";
import { ContractPrintControls, FinancePrintControl } from "../documents/print-controls";
import { humanize } from "@/shared/lib/humanize";

const CRUMBS = [{ label: "Sales" }, { label: "Contracts", href: "/admin/sales?tab=contracts" }];
const BUTTON = "tw:min-h-11 tw:sm:min-h-8";

/** Contract terms, schedule, submitted payments, and actions allowed for the viewer. */
export function SalesContractDetailPage({ contractId }: { contractId: string }) {
  const action = useContractAction();
  const paymentActions = usePaymentActions();
  const unmatchedReceipts = useUnmatchedReceiptActions();
  const { identity } = useDevIdentity();
  const { confirmRun, dialog } = useConfirmRun();
  const access = useAccessSnapshot();
  const canPrepare = access.can("sales", "edit");
  const canSubmitPayment = access.can("finance", "create");
  const canApprove = useOperation("contracts.approve");
  const canApproveCustomer = useOperation("customers.approve");
  const canVerify = useOperation("finance.verify");
  const { sale: saleOfContract } = useSaleOfContract(contractId);
  const approveDeal = useApproveDeal();
  const markDefaulted = useMarkSaleDefaulted();
  const isSuperAdmin = identity.status === "active" && identity.roles.includes("super_admin");
  const [dialogKind, setDialogKind] = useState<"payment" | "edit" | "amend" | "cancel" | "return" | "requestCancel" | "approveArrangement" | "resolvePaymentCode" | "approveNonStandard" | "sendBack" | "tierChange" | null>(null);
  const [saleDefaultOpen, setSaleDefaultOpen] = useState(false);
  const [tab, setTab] = useState<ContractDetailTab>("overview");
  const close = () => setDialogKind(null);

  return (
    <ContractPageFrame
      contractId={contractId}
      anyOf={["sales", "vip-products", "finance"]}
      parentCrumbs={CRUMBS}
      actions={({ contract, payments, membership }) => {
        const editable = contract.status === "draft" || contract.status === "returned";
        const moneyLocked = totalVerifiedCentavos(payments) > 0 || contract.sale?.status === "confirmed";
        const sale = saleOfContract ?? null;
        const menu = buildContractMenuProps({ ...contract, saleView: sale }, {
          canPrepare,
          canApprove,
          canApproveCustomer,
          canSubmitPayment,
          isSuperAdmin,
          hasVerifiedMoney: moneyLocked,
          hasActiveMembership: membership?.status === "active",
          hasCard: membership?.cardId != null,
          canConfirmNonStandard: canConfirmNonStandard(contract, { id: identity.id, canVerify, isSuperAdmin }),
          canConfirmTierChange: canVerify && contract.tierChange?.status === "pending_finance" && (contract.tierChange.approvedBy !== identity.id || isSuperAdmin),
        }, {
          onSubmitPayment: () => setDialogKind("payment"),
          onSubmitContract: () => confirmRun({ title: "Submit This Contract?", description: "It will be sent to Admin review and a Pending sale will be recorded.", confirmText: "Submit This Contract", action: () => action.mutateAsync({ id: contract.id, action: "submit" }), successTitle: "Contract submitted.", errorTitle: "Action failed" }),
          onApproveDeal: () => needsNonStandardApproval(contract) ? setDialogKind("approveNonStandard") : confirmRun(approveDealConfirm(() => approveDeal.mutateAsync({ contractId: contract.id }))),
          onConfirmNonStandard: () => confirmRun(confirmNonStandardConfirm(() => action.mutateAsync({ id: contract.id, action: "confirmNonStandard" }))),
          onSendBackNonStandard: () => setDialogKind("sendBack"),
          onReturn: () => setDialogKind("return"),
          onRecordPaymentCode: () => setDialogKind("resolvePaymentCode"),
          onApproveArrangement: () => setDialogKind("approveArrangement"),
          onCancel: () => setDialogKind("cancel"),
          onRequestCancellation: () => setDialogKind("requestCancel"),
          onMarkDefaulted: sale ? () => setSaleDefaultOpen(true) : undefined,
          onChangeCardLevel: () => setDialogKind("tierChange"),
          onApproveTierChange: () => confirmRun(approveTierChangeConfirm(() => action.mutateAsync({ id: contract.id, action: "approveTierChange" }))),
          onConfirmTierChange: () => confirmRun(confirmTierChangeConfirm(() => action.mutateAsync({ id: contract.id, action: "confirmTierChange" }))),
        });
        const items = orderActionItems([
          ...menu.extraItems,
          ...(canPrepare && editable ? [{ key: "edit-details", label: "Edit Details", tone: "warning" as const, icon: Pencil, onClick: () => setDialogKind("edit") }] : []),
          ...(canPrepare && contract.termsAmendment?.status !== "pending_admin" && contract.termsAmendment?.status !== "pending_finance" ? [{ key: "amend-terms", label: "Amend Terms", tone: "warning" as const, icon: Pencil, onClick: () => setDialogKind("amend") }] : []),
        ]);
        const variants = distinctActionButtonVariants(items);
        return (
          <>
            {items.map((item, index) => {
              const Icon = item.icon;
              return <Button key={item.key} variant={variants[index]} className={BUTTON} onClick={item.onClick}><Icon aria-hidden="true" />{item.label}</Button>;
            })}
          </>
        );
      }}
    >
      {(record) => {
        const { contract } = record;
        const sale = saleOfContract ?? null;
        const inReview = contract.status === "submitted" || contract.status === "under_review";
        return (
          <>
            {dialog}
            <ReasonDialog open={saleDefaultOpen} title="Mark Sale as Stopped Paying" description={sale?.customerName ?? ""} confirmText="Stopped Paying" tone="warning" successText="Sale marked as Stopped Paying." onClose={() => setSaleDefaultOpen(false)} onSubmit={(reason) => sale ? markDefaulted.mutateAsync({ id: sale.id, reason }) : Promise.resolve()} />
          {record.contract.status === "returned" && record.contract.returnReason ? <InfoNote tone="warning" title="Returned for Correction">{record.contract.returnReason}</InfoNote> : null}
          {contract.termsAmendment ? <InfoNote title={contract.termsAmendment.status === "pending_admin" ? "Terms Amendment Awaiting Administrator" : contract.termsAmendment.status === "pending_finance" ? "Terms Amendment Awaiting Finance" : "Terms Amendment Confirmed"}>
            <div className="tw:flex tw:flex-col tw:gap-2">
              {contract.termsAmendment.productCode ? <span>Card level: {contract.termsAmendment.previousProductCode} → {contract.termsAmendment.productCode}</span> : null}
              <span>{contract.termsAmendment.reason} · ₱{(contract.termsAmendment.priceCentavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}</span>
              {contract.termsAmendment.financeReviewRequired && contract.termsAmendment.financeReviewNote ? <span>{contract.termsAmendment.financeReviewNote}</span> : null}
              {canApprove && contract.termsAmendment.status === "pending_admin" ? <Button type="button" className={BUTTON} onClick={() => void action.mutateAsync({ id: contract.id, action: "approveTermsAmendment" })}>Approve Amendment</Button> : null}
              {canVerify && contract.termsAmendment.status === "pending_finance" ? <Button type="button" className={BUTTON} onClick={() => void action.mutateAsync({ id: contract.id, action: "confirmTermsAmendment" })}>Confirm Amendment</Button> : null}
            </div>
          </InfoNote> : null}
          {contract.tierChange && contract.tierChange.status !== "confirmed" ? <InfoNote tone="warning" title={contract.tierChange.status === "pending_admin" ? "Card Level Change Awaiting Administrator" : "Card Level Change Awaiting Finance"}>
            <div className="tw:flex tw:flex-col tw:gap-2">
              <span>{contract.tierChange.previousProductCode} → {contract.tierChange.productCode} · {contract.tierChange.schemeLabel} · ₱{(contract.tierChange.priceCentavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}</span>
              <span>{contract.tierChange.reason}</span>
              <span className="tw:text-muted-foreground">The old sale closes as Upgraded or Downgraded and its commissions follow OCT R32. A different Finance user confirms this request.</span>
              {canApprove && contract.tierChange.status === "pending_admin" ? <Button type="button" className={BUTTON} onClick={() => confirmRun(approveTierChangeConfirm(() => action.mutateAsync({ id: contract.id, action: "approveTierChange" })))}>Approve Level Change</Button> : null}
              {canVerify && contract.tierChange.status === "pending_finance" ? <Button type="button" className={BUTTON} onClick={() => confirmRun(confirmTierChangeConfirm(() => action.mutateAsync({ id: contract.id, action: "confirmTierChange" })))}>Confirm Level Change</Button> : null}
            </div>
          </InfoNote> : null}
          {contract.replacedByContractId ? <InfoNote title="Replaced by a Card Level Change">This contract&apos;s number is marked {contract.sale?.status === "upgraded" ? "Upgraded" : "Downgraded"}. Open the replacement contract from the Replaced by row in Contract Terms. Verified money above the new price stays here for Finance refund review.</InfoNote> : null}
          {canApprove && inReview && contract.holds.length > 0 ? (
            <InfoNote tone="warning" title="Finalization Is on Hold">
              <ul className="tw:list-disc tw:pl-5">{contract.holds.map((hold) => <li key={hold}>{hold}</li>)}</ul>
            </InfoNote>
          ) : null}
          {canApprove && contract.cancellation?.status === "requested" ? <InfoNote tone="warning" title="Cancellation Awaiting Finance Confirmation">Finance confirms or declines this request.</InfoNote> : null}
          <ContractCommissionRateNotice {...record} />
          {canPrepare || canApprove ? (
            <ContractPrintControls
              contract={contract}
              payments={record.payments}
              referrerId={sale?.referrerMemberId ?? contract.referrerMemberId}
              summaryControl={canVerify ? <FinancePrintControl contract={contract} payments={record.payments} /> : undefined}
            />
          ) : canVerify ? (
            <div className="tw:grid tw:w-full tw:gap-2 tw:sm:w-fit">
              <FinancePrintControl contract={contract} payments={record.payments} />
            </div>
          ) : null}
          <ContractTiles contract={record.contract} payments={record.payments} />
          <ContractDetailTabs value={tab} onChange={setTab} />
          {tab === "overview" ? (
            <div className="tw:grid tw:grid-cols-1 tw:gap-6 tw:lg:grid-cols-5">
              <div className="tw:min-w-0 tw:lg:col-span-3">
                <ContractTermsSection record={record} />
              </div>
              <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-6 tw:lg:col-span-2">
                <ContractStatusCard
                  finalized={formatDate(record.contract.finalizedAt)}
                  sale={record.contract.sale ? <BizBadge status={record.contract.sale.status} /> : EMPTY}
                  membership={
                    record.membership ? (
                      <span>
                        {humanize(record.membership.status)}
                        {record.membership.cardId ? ` · Card ${record.membership.cardId}` : ""}
                        {record.membership.financialHold ? " · Payment Hold" : ""}
                      </span>
                    ) : (
                      EMPTY
                    )
                  }
                />
                <ContractSummaryCard
                  priceCentavos={record.contract.priceCentavos}
                  verifiedCentavos={totalVerifiedCentavos(record.payments)}
                  outstandingCentavos={outstandingBalanceCentavos(record.contract, record.payments)}
                />
              </div>
            </div>
          ) : null}
          {tab === "overview" ? <ContractNonStandardSection contract={contract} /> : null}
          {tab === "schedule" ? <ContractScheduleSection record={record} /> : null}
          {tab === "payments" ? (
            <>
              {unmatchedReceipts.canRecord ? (
                <div className="tw:flex tw:justify-end">
                  <Button type="button" variant="outline" className={BUTTON} onClick={unmatchedReceipts.openIntake}>Add Receipt</Button>
                </div>
              ) : null}
              <ContractPaymentsSection record={record} actions={canSubmitPayment ? {
                rowActions: (payment) => canCorrectPayment(identity, payment.submittedBy) ? paymentActions.rowActions(payment) : null,
              } : undefined} />
              {canSubmitPayment ? paymentActions.dialogs : null}
              {unmatchedReceipts.dialogs}
            </>
          ) : null}
          {tab === "history" ? (
            <div className="tw:flex tw:flex-col tw:gap-6">
              <ContractHistorySection contract={record.contract} />
              <ContractMilestonesSection record={record} />
              <ContractLedgerSection record={record} />
            </div>
          ) : null}
          <PaymentSubmitDialog contractId={record.contract.id} open={dialogKind === "payment"} onClose={close} />
          {dialogKind === "edit" ? <EditContractDialog contract={record.contract} onClose={close} /> : null}
          <CancelContractDialog contract={record.contract} open={dialogKind === "cancel"} onClose={close} />
          {dialogKind === "requestCancel" ? <RequestCancellationDialog contract={contract} onClose={close} /> : null}
          <ReturnContractDialog contract={contract} open={dialogKind === "return"} onClose={close} />
          <ApproveArrangementDialog contract={contract} open={dialogKind === "approveArrangement"} onClose={close} />
          <ResolvePaymentCodeDialog contract={contract} open={dialogKind === "resolvePaymentCode"} onClose={close} />
          <SendBackNonStandardDialog contract={contract} open={dialogKind === "sendBack"} onClose={close} />
          {dialogKind === "approveNonStandard" ? <ApproveNonStandardDealDialog contract={contract} onClose={close} /> : null}
          {dialogKind === "amend" ? <ProposeTermsAmendmentDialog contract={contract} onClose={close} /> : null}
          {dialogKind === "tierChange" ? <TierChangeDialog contract={contract} payments={record.payments} onClose={close} /> : null}
          </>
        );
      }}
    </ContractPageFrame>
  );
}
