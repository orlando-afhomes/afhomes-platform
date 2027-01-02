"use client";

import { validUntilText } from "@/modules/membership/rules";
import { labelCase } from "@/shared/lib/label-case";
import { ReadOpenedRecord } from "../notifications/record-read";

import { EMPTY } from "@/shared/lib/empty-value";
import { customerRecordName } from "@/modules/customers/rules";
import { humanize } from "@/shared/lib/humanize";
import { formatNotificationAction } from "@/modules/notifications/format-action";
import { recordLabel } from "@/shared/lib/record-label";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Crown, BadgeCheck, CalendarDays, Coins, CreditCard, FileText, IdCard, Trash2 } from "lucide-react";
import { DuplicateNotice } from "../components/duplicate-notice";
import { useApproveCustomer, useContractsPage, useDeleteRejectedCustomer, useDiscardCustomerDraft, useDuplicateCheck, useMemberships, useOperation, usePaymentSchemes, usePaymentsPage, useRejectCustomer, useSaleOfContract, useSendBackCustomer } from "@/data/business-queries";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { canPrepareVipContract, isEditableContractStatus, preferOpenContract } from "@/modules/contracts/rules";
import { supportedPrintTier } from "@/modules/contracts/print-data";
import { formatDate } from "@/shared/lib/format-date";
import { formatPeso } from "@/shared/lib/money";
import type { ContractView } from "@/data/contracts/contract-repository";
import { ConfirmDialog, NoticeDialog } from "@/shared/components/modern/confirm-dialog";
import { ReasonDialog } from "@/shared/components/modern/form-dialog";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { useCustomer, useMembers } from "@/data/queries";
import { useAuditEvents } from "@/data/queries";
import { usePurgeSelection } from "../components/purge-button";
import { PurgeCustomerDialog } from "../components/purge-customer";
import { SelectField } from "@/shared/forms/modern";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { ErrorState } from "@/shared/components/modern/error-state";
import { DetailSkeleton } from "@/shared/components/modern/skeletons";
import { AdminPage } from "@/shared/components/admin";
import { PrepareContractDialog } from "../components/prepare-dialog";
import { buildCustomerMenuProps } from "../actions/customer-actions";
import { DetailActions, type DetailAction } from "@/shared/components/modern/detail-actions";
import type { RowActionItem } from "@/shared/components/modern/row-menu";
import { useContractHref } from "../components/use-href";
import { ApplicationReprint } from "../documents/print-controls";
import { useTierDisplayName } from "../components/use-name";
import { CustomerDetailHero } from "../components/customer-hero";
import { CustomerDetailTabs, type CustomerDetailTab } from "../components/customer-tabs";
import { CustomerFilesSection } from "../components/contract-files";
import { PaymentSlipsSection } from "../components/payment-slips";
import {
  AuditTabPanel,
  ContractTabPanel,
  CustomerInfoCard,
  CustomerProgressCard,
  LinkedRecordsCard,
  MembershipTabPanel,
  RecentActivityCard,
  SalesTabPanel,
} from "../components/customer-panels";

/** Row-menu tones shown as the same colors on the header buttons. */
const TONE_VARIANT = { default: "outline", success: "success", warning: "warning", info: "info", danger: "destructive" } as const satisfies Record<NonNullable<RowActionItem["tone"]>, DetailAction["variant"]>;

export function CustomerDetailPage({ customerId }: { customerId: string }) {
  const router = useRouter();
  const canPurge = usePurgeSelection();
  const [purging, setPurging] = useState(false);
  const customers = useCustomer(customerId);
  const tierName = useTierDisplayName();
  const members = useMembers();
  const contracts = useContractsPage({ limit: 500, page: 1, customerId });
  const schemes = usePaymentSchemes();
  const access = useAccessSnapshot();
  const canSeeMembership = access.can("membership", "view");
  const memberships = useMemberships({ enabled: canSeeMembership });
  // Without the data the page says so; it never shows an active member as pending.
  const membershipHidden = access.ready && !canSeeMembership;
  const membershipNote = membershipHidden ? "This account cannot view membership and card details."
    : memberships.isError && !memberships.data ? "Membership details could not be loaded. Reload the page to try again." : null;
  const canManage = access.can("customers", "edit");
  const canDraft = access.can("customers", "edit");
  const canDelete = access.can("customers", "delete");
  const canApprove = useOperation("customers.approve");
  const officeManages = useOperation("customers.manage");
  const approve = useApproveCustomer();
  const discard = useDiscardCustomerDraft();
  const deleteRejected = useDeleteRejectedCustomer();
  const sendBack = useSendBackCustomer();
  const reject = useRejectCustomer();
  const [review, setReview] = useState<"approve" | "send_back" | "reject" | null>(null);
  const [duplicate, setDuplicate] = useState<string>();
  const checkDuplicates = useDuplicateCheck();
  const [discarding, setDiscarding] = useState(false);
  const [showDeleteRestriction, setShowDeleteRestriction] = useState(false);
  const canPrepare = useOperation("contracts.prepare");
  const canReadAudit = useOperation("audit.read");
  const contractHref = useContractHref();
  const [preparing, setPreparing] = useState<"initial" | "separate" | null>(null);
  const [tab, setTab] = useState<CustomerDetailTab>("overview");

  const customer = customers.data ?? undefined;
  const [selectedContractId, setSelectedContractId] = useState("");
  const purchases = useMemo(() => contracts.data?.items ?? [], [contracts.data]);
  const currentPurchase = purchases.reduce<ContractView | undefined>(preferOpenContract, undefined);
  const hasPurchaseHistory = purchases.length > 0;
  const contract = purchases.find((item) => item.id === selectedContractId) ?? currentPurchase ?? purchases[0];
  const { sale } = useSaleOfContract(contract?.id);
  const membership = memberships.data?.find((item) => item.contractId === contract?.id);
  // The customer's current plan is the plan of the purchase in force today, not the original application.
  const currentMembership = memberships.data?.find((item) => item.customerId === customerId && item.status === "active")
    ?? memberships.data?.find((item) => item.customerId === customerId && item.status === "pending");
  const currentPlanCode = currentPurchase?.productCode ?? currentMembership?.productCode ?? customer?.vipPlan ?? null;
  const owner = members.data?.find((item) => item.id === customer?.ownerMemberId);
  const recommender = members.data?.find((item) => item.id === (customer?.referrerMemberId || customer?.recommenderMemberId));
  const audit = useAuditEvents(
    { entityType: "customer", entityId: customerId, pageSize: 20 },
    { enabled: tab === "audit" && canReadAudit },
  );
  const filesPayments = usePaymentsPage({ limit: 500, page: 1, customerId }, { enabled: tab === "files" });

  const activity = (() => {
    const items: { id: string; label: string; timestamp: string }[] = [];
    if (customer?.statusHistory?.length) {
      customer.statusHistory.forEach((entry, index) => items.push({ id: `${customer.id}-${index}-${entry.status}`, label: labelCase(`Registration ${humanize(entry.status).toLowerCase()}`), timestamp: entry.at }));
    } else if (customer?.submittedAt) {
      items.push({ id: `${customer.id}-submitted`, label: "Customer Record Submitted", timestamp: customer.submittedAt });
    }
    for (const event of contract?.history ?? []) {
      items.push({ id: `${contract?.id}-${event.at}-${event.event}`, label: formatNotificationAction(event.event), timestamp: event.at });
    }
    if (sale?.confirmedDate) {
      items.push({ id: `${sale.id}-confirmed`, label: "Sale Confirmed", timestamp: sale.confirmedDate });
    }
    for (const event of membership?.history ?? []) {
      items.push({ id: `${membership?.id}-${event.at}-${event.event}`, label: formatNotificationAction(event.event), timestamp: event.at });
    }
    return items
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
      .slice(0, 3);
  })();

  const membershipActivatedAt = membership?.history.findLast((event) => event.event === "MEMBERSHIP_ACTIVATED")?.at;
  const dated = (label: string, value: string | null | undefined) => (value ? [{ icon: CalendarDays, label, value: formatDate(value) }] : []);

  if (customers.isLoading) {
    return (
      <AdminPage anyOf={["customers"]} title="Customer" crumbs={[{ label: "Customers", href: "/admin/customers" }, { label: "Detail" }]}>
        <DetailSkeleton />
      </AdminPage>
    );
  }
  // A failed load is never a "not found": the error branch comes first with a retry.
  if (customers.error && !customer) {
    return (
      <AdminPage anyOf={["customers"]} title="Customer Unavailable" crumbs={[{ label: "Customers", href: "/admin/customers" }, { label: "Detail" }]}>
        <ErrorState text={customers.error instanceof Error ? customers.error.message : undefined} onRetry={() => void customers.refetch()} />
      </AdminPage>
    );
  }
  if (!customer) {
    return (
      <AdminPage anyOf={["customers"]} title="Customer Not Found" crumbs={[{ label: "Customers", href: "/admin/customers" }, { label: "Detail" }]}>
        <InfoNote>This customer does not exist or is not visible to this account.</InfoNote>
      </AdminPage>
    );
  }

  const ownRecord = !customer.restricted;
  const canStartPurchase = canPrepare && ownRecord && contracts.isSuccess && canPrepareVipContract(customer.status);
  const viewCustomer = ownRecord
    ? customer
    : {
        ...customer,
        mobileNumber: null,
        email: null,
        address: null,
        dateOfBirth: null,
        governmentIdImage: null,
        supplementaryHolder: null,
        customerNumber: customer.customerNumber,
      };
  const ownerName = owner?.displayName ?? "Company";
  const recommenderName = recommender?.displayName ?? "—";
  const scheme = schemes.data?.find((item) => item.id === customer.paymentSchemeId) ?? null;
  const schemeLabel = contract?.schemeLabel ?? scheme?.label ?? null;
  const printTier = contract?.productCode ?? customer.vipPlan;
  const applicationPrint = ownRecord && printTier && supportedPrintTier(printTier) && Boolean(contract || customer.paymentSchemeId);
  const auditEvents = (audit.data?.items ?? []).map((event) => ({
    id: event.id,
    label: formatNotificationAction(event.action),
    timestamp: event.timestamp,
  }));
  // One list, shared with the Customers table row menu, so the header and the row always offer the same actions (owner rule, 2026-12-14).
  const openPurchase = currentPurchase ? () => router.push(contractHref(currentPurchase.id)) : undefined;
  const actionSet = buildCustomerMenuProps(
    customer,
    { canManage, canDraft, canDelete, canApprove, canPrepare, canPurge, ownRecord, hasContract: hasPurchaseHistory },
    {
      onEdit: () => router.push(`/admin/customers/${customer.id}/edit`),
      onDiscard: () => discard.mutateAsync(customer.id),
      onDeleteRejected: () => deleteRejected.mutateAsync(customer.id),
      onApprove: () => void checkDuplicates({ customerId: customer.id }).then((warning) => { setDuplicate(warning); setReview("approve"); }),
      onSendBack: () => setReview("send_back"),
      onReject: () => setReview("reject"),
      onContinueContract: currentPurchase && isEditableContractStatus(currentPurchase.status) ? openPurchase : undefined,
      onOpenContract: openPurchase,
      onPrepare: contracts.isSuccess ? () => setPreparing("initial") : undefined,
      onNewPurchase: contracts.isSuccess ? () => setPreparing("separate") : undefined,
      onPurge: () => setPurging(true),
    },
  );
  const headerActions: DetailAction[] = [
    ...actionSet.extraItems.map((item) => ({ key: item.key, label: item.label, icon: item.icon, onClick: item.onClick, variant: item.variant ?? TONE_VARIANT[item.tone ?? "default"] })),
    ...(actionSet.onDelete || actionSet.deleteDisabledReason ? [{ key: "delete", label: actionSet.deleteLabel, icon: Trash2, variant: "destructive" as const, onClick: () => actionSet.onDelete ? setDiscarding(true) : setShowDeleteRestriction(true) }] : []),
  ];

  return (
    <AdminPage
      anyOf={["customers"]}
      title={customerRecordName(customer)}
      crumbs={[{ label: "Customers", href: "/admin/customers" }, { label: customerRecordName(customer) }]}
      actions={headerActions.length ? <DetailActions header actions={headerActions} /> : null}
    >
      <ReadOpenedRecord type="customer" id={customers.isSuccess ? customer.id : null} />
      {customer.status === "draft" && ownRecord && !canManage ? <InfoNote title="Draft with the Office">The office Clerk completes and submits this draft. You can keep editing it until then.</InfoNote> : null}
      {customer.status === "sent_back" && customer.reviewReason ? <InfoNote title="Sent Back to the Clerk">{customer.reviewReason}</InfoNote> : null}
      {customer.status === "rejected" && customer.reviewReason ? <InfoNote title="Rejected">{customer.reviewReason}</InfoNote> : null}
      {customer.restricted ? <InfoNote title="Summary View">This customer belongs to someone in your team. Contact details, address, government ID and payment details are not shown.</InfoNote> : null}
      {customer.status === "submitted" && (canApprove || officeManages) ? <DuplicateNotice customerId={customer.id} /> : null}
      <CustomerDetailHero
        displayName={customerRecordName(customer)}
        status={customer.status}
        vipPlan={tierName(currentPlanCode)}
        originalPlan={currentPlanCode !== customer.vipPlan ? tierName(customer.vipPlan) : null}
        customerNumber={ownRecord ? (customer.customerNumber ?? null) : null}
        submittedAt={customer.submittedAt ?? null}
        classification={customer.contractClassification ?? null}
        schemeLabel={schemeLabel}
      />
      {purchases.length > 1 ? <SelectField label="VIP purchase" value={contract?.id} options={purchases.map((item) => ({ value: item.id, label: recordLabel(item.vipNumber ?? EMPTY, tierName(item.productCode), item.replacedByContractId ? "Replaced" : humanize(item.status)) }))} onChange={(value) => setSelectedContractId(value ?? "")} /> : null}
      <CustomerDetailTabs value={tab} onChange={setTab} />
      {tab === "overview" ? (
        <div className="tw:flex tw:flex-col tw:gap-6">
          <CustomerInfoCard
            customer={viewCustomer}
            vipPlanName={tierName(currentPlanCode)}
            ownerName={ownerName}
            recommenderName={recommenderName}
            referralReference={ownRecord ? customer.referralReference : null}
            action={applicationPrint ? <ApplicationReprint customerId={customer.id} contractId={contract?.id} /> : undefined}
          />
          <CustomerProgressCard
            submittedAt={customer.submittedAt ?? null}
            contractStatus={contract?.status ?? null}
            contractDate={contract?.history.findLast((event) => event.event === "CONTRACT_FINALIZED")?.at ?? contract?.finalizedAt}
            membershipStatus={membership?.status ?? null}
            membershipDate={membershipActivatedAt ?? membership?.activationDate}
            membershipHidden={membershipNote !== null}
          />
          <LinkedRecordsCard
            contract={contract ? {
              status: contract.replacedByContractId ? "Replaced" : contract.status,
              details: [
                { icon: Crown, label: "VIP Plan", value: tierName(contract.productCode) ?? EMPTY },
                { icon: CreditCard, label: "Payment Plan", value: contract.schemeLabel || EMPTY },
                ...dated("Finalized On", contract.history.findLast((event) => event.event === "CONTRACT_FINALIZED")?.at),
              ],
            } : null}
            sale={sale ? {
              status: sale.status,
              details: [
                ...(ownRecord && sale.valueCentavos != null ? [{ icon: Coins, label: "Sale Value", value: formatPeso(sale.valueCentavos) }] : []),
                ...dated("Recorded On", sale.recordedDate),
                ...dated("Confirmed On", sale.confirmedDate),
              ],
            } : null}
            membership={membership ? {
              status: membership.status,
              details: [
                ...(ownRecord ? [{ icon: IdCard, label: "Card Number", value: membership.cardId ?? "Not Issued Yet" }] : []),
                ...dated("Activated On", membershipActivatedAt),
                { icon: CalendarDays, label: "Valid Until", value: validUntilText(membership) },
              ],
            } : null}
            membershipNote={membershipNote}
            onOpen={setTab}
          />
          <RecentActivityCard items={activity} onViewAll={() => setTab("audit")} />
        </div>
      ) : null}
      {tab === "contract" ? (
        contract ? (
          <ContractTabPanel
            summary={{ title: `${tierName(contract.productCode) ?? "VIP"} Contract`, status: contract.replacedByContractId ? "Replaced" : contract.status }}
            facts={[
              { icon: IdCard, label: "VIP Number", value: contract.vipNumber ?? "Not issued yet" },
              { icon: CreditCard, label: "Payment Plan", value: contract.schemeLabel || EMPTY },
              { icon: FileText, label: "Contract Type", value: contract.classification === "N" ? "Non-Standard (N)" : "Standard (S)" },
              { icon: Coins, label: "Contract Price", value: formatPeso(contract.priceCentavos) },
            ]}
            contractHref={contractHref(contract.id)}
          />
        ) : (
          <ContractTabPanel summary={null} facts={[]} contractHref={null} />
        )
      ) : null}
      {tab === "sales" ? (
        <SalesTabPanel
          summary={sale ? { title: `${tierName(contract?.productCode) ?? "VIP"} Sale`, status: sale.status } : null}
          facts={sale ? [
            { icon: CalendarDays, label: "Recorded", value: formatDate(sale.recordedDate) },
            { icon: BadgeCheck, label: "Confirmed", value: sale.confirmedDate ? formatDate(sale.confirmedDate) : "Not confirmed yet" },
          ] : []}
          saleValueCentavos={ownRecord ? (sale?.valueCentavos ?? null) : null}
        />
      ) : null}
      {tab === "membership" ? membershipNote ? (
        <InfoNote title={membershipHidden ? "Membership data is hidden" : "Membership data is not available"}>{membershipNote}</InfoNote>
      ) : (
        <MembershipTabPanel
          status={membership?.status ?? "pending"}
          cardId={ownRecord ? (membership?.cardId ?? null) : null}
          validUntil={membership ? validUntilText(membership) : EMPTY}
          onHold={membership?.financialHold ?? false}
        />
      ) : null}
      {tab === "files" ? <PaymentSlipsSection customerId={customer.id} /> : null}
      {tab === "files" ? (
        <CustomerFilesSection
          customer={customer}
          contracts={purchases}
          payments={filesPayments.data?.items ?? []}
          paymentsError={filesPayments.isError}
        />
      ) : null}
      {tab === "audit" ? (
        <AuditTabPanel
          events={auditEvents}
          authorized={canReadAudit}
          loading={audit.isFetching && !audit.data}
          failed={audit.isError}
          onRetry={() => void audit.refetch()}
        />
      ) : null}
      {actionSet.deleteDisabledReason ? <NoticeDialog open={showDeleteRestriction} title="Deletion unavailable" description={actionSet.deleteDisabledReason} onClose={() => setShowDeleteRestriction(false)} /> : null}
      {preparing && canStartPurchase ? <PrepareContractDialog customer={customer} repeatPurchase={preparing === "separate"} open onClose={() => setPreparing(null)} /> : null}
      <ConfirmDialog
        open={discarding}
        title={actionSet.deleteTitle ?? "Discard this draft?"}
        description={actionSet.deleteDescription ?? "This action cannot be undone."}
        confirmText={actionSet.deleteLabel}
        danger
        pending={discard.isPending || deleteRejected.isPending}
        onClose={() => setDiscarding(false)}
        onConfirm={() => {
          (customer.status === "rejected" ? deleteRejected : discard).mutateAsync(customer.id).then(
            () => {
              setDiscarding(false);
              toast.success(`${actionSet.itemName} deleted successfully.`);
              router.push("/admin/customers");
            },
            (failure) => {
              setDiscarding(false);
              notify.actionError(failure, "Delete failed.");
            },
          );
        }}
      />
      <ConfirmDialog
        open={review === "approve"}
        title="Approve This Registration?"
        description={`The customer registration is approved. This does not activate a VIP membership.${duplicate ? ` ${duplicate}` : ""}`}
        confirmText={duplicate ? "Approve Anyway" : "Approve"} tone="success"
        pending={approve.isPending}
        onClose={() => setReview(null)}
        onConfirm={() => {
          approve.mutateAsync(customer.id).then(
            () => {
              toast.success("Registration approved.");
              setReview(null);
            },
            (failure) => {
              // The resolver lists every field message (closing seller, referral reference) so the Clerk can fix them.
              notify.actionError(failure, "Approval failed.");
              setReview(null);
            },
          );
        }}
      />
      <ReasonDialog placeholder="What must the Clerk fix?"
        open={review === "send_back"}
        title="Send Back to the Clerk"
        description="The Clerk sees the reason and can fix and resubmit. Nothing is deleted."
        confirmText="Send Back" tone="warning"
        successText="Sent back to the Clerk."
        onClose={() => setReview(null)}
        onSubmit={(reason) => sendBack.mutateAsync({ id: customer.id, reason })}
      />
      <ReasonDialog placeholder="Why is this registration rejected?"
        open={review === "reject"}
        title="Reject This Registration"
        description="The record and its history are kept. An Administrator can delete a rejected application afterwards."
        confirmText="Reject"
        successText="Registration rejected."
        danger
        onClose={() => setReview(null)}
        onSubmit={(reason) => reject.mutateAsync({ id: customer.id, reason })}
      />
      {purging ? (
        <PurgeCustomerDialog
          customerId={customer.id}
          customerName={customerRecordName(customer)}
          open
          onClose={() => setPurging(false)}
          onDone={() => {
            setPurging(false);
            router.push("/admin/customers");
          }}
        />
      ) : null}
    </AdminPage>
  );
}
