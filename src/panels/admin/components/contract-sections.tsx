"use client";

import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";

import { useId, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { BadgeCheck, Calendar, CalendarCheck, CalendarDays, Check, Clock, CreditCard, Crown, Diamond, FileText, Hash, Hourglass, IdCard, Layers, Percent, Scale, Star, Tag, User, UserCheck, type LucideIcon } from "lucide-react";
import { useContract, useContractPayments, useMemberships } from "@/data/business-queries";
import { ApiRequestError, NotConnectedError } from "@/data/http/client";
import { useAccounts } from "@/data/queries";
import { nonStandardStage, vipNumberStatus } from "@/modules/contracts/rules";
import type { ContractView } from "@/data/contracts/contract-repository";
import type { PaymentView } from "@/data/contracts/payment-repository";
import { deriveMilestones } from "@/modules/finance/milestones";
import { buildCollectionLedger, buildScheduleState, netVerifiedCentavos, outstandingBalanceCentavos, totalVerifiedCentavos, type LedgerEntry } from "@/modules/finance/rules";
import type { ScheduleLineState } from "@/modules/finance/types";
import type { AdminModuleId } from "@/modules/identity/permissions";
import { manilaToday } from "@/shared/lib/dates";
import { EMPTY } from "@/shared/lib/empty-value";
import { formatDate } from "@/shared/lib/format-date";
import { BizBadge } from "@/shared/components/business/biz-badge";
import type { BreadcrumbItem } from "@/shared/components/modern/breadcrumbs";
import { PurgeBulkButton, usePurgeSelection } from "./purge-button";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { DetailList, DetailRow, InfoNote, LABEL_COLON } from "@/shared/components/modern/detail-list";
import { ErrorState } from "@/shared/components/modern/error-state";
import { Money } from "@/shared/components/modern/money";
import { ImagePreview } from "@/shared/components/modern/image-preview";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import { DetailSkeleton } from "@/shared/components/modern/skeletons";
import { AdminPage, AdminSection, AdminSectionHeading, AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { humanize } from "@/shared/lib/humanize";
import { shortHistoryNote } from "@/modules/audit/self-approval";
import { formatNotificationAction } from "@/modules/notifications/format-action";
import { recordLabel } from "@/shared/lib/record-label";
import { cn } from "@/shared/lib/utils";
import { useAdminAreaTabAccess } from "../use-navigation";
import { useContractHref } from "./use-href";
import { useTierDisplayName } from "./use-name";
import { Fact, InfoBox, ProgressStep } from "./info-box";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { validUntilText } from "@/modules/membership/rules";

/** Contract with its payments, membership, schedule, ledger and milestones, derived once for every detail page. */
export function useContractRecord(contractId: string, includePaymentReference = false) {
  const contracts = useContract(contractId);
  const payments = useContractPayments(contractId);
  const memberships = useMemberships();
  const tierName = useTierDisplayName();
  // A first-load failure of payments or memberships leaves no data to render, so the page
  // must not show an empty ledger or balances. A failed background refetch keeps its data
  // and is allowed to stay on screen.
  // The membership module is outside the pilot, so its "not connected" error hides membership
  // details with a notice instead of blocking the contract and receipts that are connected.
  // A role without the Membership module (403) must still be able to use the contract page,
  // for example a Clerk requesting a card-level change.
  const membershipDenied = memberships.isError && memberships.error instanceof ApiRequestError && memberships.error.status === 403;
  const membershipUnavailable = memberships.isError && (memberships.error instanceof NotConnectedError || membershipDenied);
  const dataError = (payments.isError && payments.data === undefined) || (memberships.isError && !membershipUnavailable && memberships.data === undefined);
  const error = contracts.error ?? payments.error ?? (membershipUnavailable ? null : memberships.error);
  const refetch = () => Promise.all([contracts.refetch(), payments.refetch(), memberships.refetch()]);
  const contract = contracts.data ?? undefined;
  const planName = tierName(contract?.productCode);
  const contractPayments = useMemo(() => payments.data?.items ?? [], [payments.data]);
  const membership = memberships.data?.find((item) => item.contractId === contractId);
  const today = manilaToday();
  const schedule = useMemo(() => (contract ? buildScheduleState(contract, contractPayments, today) : []), [contract, contractPayments, today]);
  const ledger = useMemo(() => (contract ? buildCollectionLedger(contract, contractPayments) : []), [contract, contractPayments]);
  const milestones = useMemo(
    () => (contract ? deriveMilestones({ contract, payments: contractPayments, saleConfirmedDate: contract.sale?.confirmedDate ?? null, activationDate: membership?.activationDate ?? null, cardId: membership?.cardId ?? null, vipNumber: contract.vipNumber, vipNumberIssuedDate: contract.vipNumberIssuedDate, signedAgreementRecordedDate: contract.signedAgreementRecordedDate, includePaymentReference }) : []),
    [contract, contractPayments, membership?.activationDate, membership?.cardId, includePaymentReference],
  );
  return {
    isLoading: contracts.isLoading || payments.isLoading || memberships.isLoading,
    contractError: contracts.isError,
    dataError,
    membershipUnavailable,
    membershipDenied,
    error,
    refetch,
    contract,
    planName,
    payments: contractPayments,
    membership,
    schedule,
    ledger,
    milestones,
  };
}

export type ContractRecord = Omit<ReturnType<typeof useContractRecord>, "contract"> & { contract: ContractView };

export function ContractCommissionRateNotice({ contract, membership }: ContractRecord) {
  const access = useAdminAreaTabAccess("commissions");
  if (membership?.cardId || contract.missingCommissionRates.length === 0) return null;
  return (
    <InfoNote title="Approved Commission Rates Needed">
      <p>AFHomes needs these rates before it can issue the VIP Number. Add a rate period for the position, or set an approved seller-specific override.</p>
      <ul className="tw:mt-2 tw:space-y-1">
        {contract.missingCommissionRates.map(({ role, memberName }) => {
          const recipient = role === "DSC" ? "closing seller" : "referrer";
          return (
            <li key={role} className="tw:flex tw:flex-wrap tw:items-baseline tw:gap-x-3">
              <span>{memberName ? `${memberName} needs an approved VIP ${recipient} rate.` : `The ${recipient} needs an approved VIP rate.`}</span>
              {access.rates ? (
                <>
                  <Link
                    href="/admin/commissions?tab=rates"
                    className="tw:font-semibold tw:text-primary tw:underline tw:underline-offset-4"
                  >
                    Open Rate Schedule
                  </Link>
                  {contract.sale ? (
                    <Link
                    href={`/admin/commissions?tab=commissions&sale=${encodeURIComponent(contract.sale.id)}&role=${role}`}
                      className="tw:font-semibold tw:text-primary tw:underline tw:underline-offset-4"
                    >
                      Set {role === "DSC" ? "Closing Seller" : "Referrer"} Override
                    </Link>
                  ) : null}
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
    </InfoNote>
  );
}

/** Shared page frame: loading and not-found states, then the page body for a found contract. */
export function ContractPageFrame({
  contractId,
  anyOf,
  parentCrumbs,
  includePaymentReference = false,
  requiresCancellation = false,
  actions,
  children,
}: {
  contractId: string;
  anyOf: AdminModuleId[];
  parentCrumbs: BreadcrumbItem[];
  includePaymentReference?: boolean;
  requiresCancellation?: boolean;
  actions?: (record: ContractRecord) => ReactNode;
  children: (record: ContractRecord) => ReactNode;
}) {
  const record = useContractRecord(contractId, includePaymentReference);
  if (record.isLoading) {
    return (
      <AdminPage anyOf={anyOf} title="Contract" crumbs={parentCrumbs}>
        <DetailSkeleton />
      </AdminPage>
    );
  }
  if (record.contractError && !record.contract) {
    return (
      <AdminPage anyOf={anyOf} title="Contract Unavailable" crumbs={parentCrumbs}>
        <ErrorState text={record.error instanceof Error ? record.error.message : undefined} onRetry={() => void record.refetch()} />
      </AdminPage>
    );
  }
  if (record.dataError) {
    return (
      <AdminPage anyOf={anyOf} title="Contract Data Unavailable" crumbs={parentCrumbs}>
        <ErrorState
          title="Contract data could not be loaded"
          text="Payments or the membership record could not be loaded, so the balances on this page would be incomplete. Try again before acting on this contract."
          onRetry={() => void record.refetch()}
        />
      </AdminPage>
    );
  }
  const { contract } = record;
  if (!contract) {
    return (
      <AdminPage anyOf={anyOf} title="Contract Not Found" crumbs={parentCrumbs}>
        <InfoNote>This contract does not exist or is not visible to this account.</InfoNote>
      </AdminPage>
    );
  }
  const full: ContractRecord = { ...record, contract };
  const title = contract.replacedByContractId ? recordLabel("Replaced", contract.customerName) : recordLabel(contract.customerName);
  return (
    <AdminPage anyOf={anyOf} title={title} crumbs={[...parentCrumbs, { label: title }]} actions={actions?.(full)}>
      <ReadOpenedRecord type="contract" id={record.contractError || (requiresCancellation && !contract.cancellation) ? null : contract.id} />
      {record.membershipUnavailable ? (
        <div className="tw:mb-4">
          <InfoNote title={record.membershipDenied ? "Membership data is hidden" : "Membership data is not connected"}>
            {record.membershipDenied
              ? "This account cannot view membership and card details. Contract and receipt balances are unaffected."
              : "Membership and card details are omitted until the membership module is connected. Contract and receipt balances are unaffected."}
          </InfoNote>
        </div>
      ) : null}
      {children(full)}
    </AdminPage>
  );
}

/** White feature card with an icon-led heading, local to the contract detail pages. */
function ContractCard({ icon: Icon, title, description, children }: { icon: LucideIcon; title: string; description?: string; children: ReactNode }) {
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  return (
    // Named by its visible heading and described by its subtitle, so the region's accessible name never drifts from the screen.
    <section
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className="contract-detail__card tw:flex tw:h-full tw:min-w-0 tw:flex-col tw:rounded-2xl tw:border tw:border-border tw:bg-card tw:p-5 tw:text-card-foreground tw:shadow-(--shadow-soft) tw:sm:p-6"
    >
      <div className="tw:flex tw:flex-wrap tw:items-start tw:gap-x-3 tw:gap-y-3">
        <Icon aria-hidden="true" className="contract-detail__card-icon tw:mt-0.5 tw:size-6 tw:shrink-0 tw:text-primary" strokeWidth={1.75} />
        {/* A 14rem basis lets the heading wrap below the icon on narrow cards instead of squeezing it. */}
        <div className="tw:min-w-0 tw:flex-[1_1_14rem]">
          <h2 id={titleId} className="tw:text-lg tw:leading-snug tw:font-semibold tw:text-foreground">
            {title}
          </h2>
          {description ? (
            <p id={descriptionId} className="tw:mt-0.5 tw:text-sm tw:text-muted-foreground">
              {description}
            </p>
          ) : null}
        </div>
      </div>
      <div className="tw:mt-5 tw:flex tw:min-w-0 tw:flex-1 tw:flex-col">{children}</div>
    </section>
  );
}

export function ContractTiles({ contract, payments }: { contract: ContractView; payments: PaymentView[] }) {
  const replaced = Boolean(contract.replacedByContractId);
  return (
    <div role="group" aria-label="Contract summary">
      <AdminStatGrid columns={4}>
        <AdminStatCard label={replaced ? "Original Contract Price" : "Contract Price"} value={<Money value={contract.priceCentavos} />} icon={Layers} tone="brand" description={contract.priceStatus === "conflict" ? "Source conflict" : "Snapshot"} />
        <AdminStatCard label={replaced ? "Remaining for Refund Review" : "Verified Payments"} value={<Money value={totalVerifiedCentavos(payments)} />} icon={CreditCard} tone="success" />
        <AdminStatCard label={replaced ? "Amount Due" : "Outstanding Balance"} value={<Money value={replaced ? 0 : outstandingBalanceCentavos(contract, payments)} />} icon={Clock} tone={replaced ? "neutral" : "warning"} description={replaced ? "No payment due" : undefined} />
        <AdminStatCard label="Status" value={replaced ? "Replaced" : <BizBadge status={contract.status} />} icon={Tag} tone="neutral" />
      </AdminStatGrid>
    </div>
  );
}

/** The contract's four milestones, each with the date it happened. */
export function ContractProgressSection({ record }: { record: ContractRecord }) {
  const { contract, membership } = record;
  const sale = contract.sale;
  return (
    <ContractCard icon={BadgeCheck} title="Contract Progress">
      <ol className="tw:m-0 tw:grid tw:list-none tw:grid-cols-1 tw:gap-4 tw:p-0 tw:sm:grid-cols-2 tw:lg:grid-cols-4">
        <ProgressStep number={1} title="Agreement Signed" done={Boolean(contract.signedAgreementRecordedDate)} date={contract.signedAgreementRecordedDate} />
        <ProgressStep number={2} title="Contract Finalized" done={Boolean(contract.finalizedAt)} date={contract.finalizedAt} />
        <ProgressStep number={3} title="Sale Confirmed" done={sale?.status === "confirmed"} date={sale?.confirmedDate} badge={sale && sale.status !== "confirmed" ? <BizBadge status={sale.status} /> : undefined} />
        <ProgressStep number={4} last title="Membership Activated" done={Boolean(membership?.activationDate)} date={membership?.activationDate} />
      </ol>
    </ContractCard>
  );
}

/** Each fact appears once: money is in the tiles above and dates are in Contract Progress. */
export function ContractDetailsSection({ record }: { record: ContractRecord }) {
  const { contract, membership } = record;
  const contractHref = useContractHref();
  const numberStatus = contract.vipNumber ? vipNumberStatus(contract, contract.sale?.status) : null;
  const numberNote = numberStatus === "CANCELLED" ? "Cancelled" : numberStatus === "UPGRADED" ? "Upgraded" : numberStatus === "DOWNGRADED" ? "Downgraded" : null;
  // The card carries the VIP Number, so it is listed again only when the two differ or the number has a state.
  const showVipNumber = !membership?.cardId || membership.cardId !== contract.vipNumber || numberNote !== null;
  const vipNumber = contract.vipNumber
    ? [contract.vipNumber, numberNote].filter(Boolean).join(" · ")
    : ["submitted", "under_review", "finalized"].includes(contract.status) ? "Pending issuance" : EMPTY;
  return (
    <ContractCard icon={FileText} title="Contract Details">
      <div className="tw:grid tw:grid-cols-1 tw:items-start tw:gap-4 tw:md:grid-cols-3">
        <InfoBox label="Contract" icon={FileText}>
          <dl className="tw:m-0">
            <Fact icon={User} term="Customer">{contract.customerName}</Fact>
            <Fact icon={UserCheck} term="Seller">{contract.sellerName ?? "Company"}</Fact>
            <Fact icon={Diamond} term="Contract Type">{contract.classification === "S" ? "Standard (S)" : "Non-Standard (N)"}</Fact>
            <Fact icon={Check} term="Customer Accepted">{contract.customerAccepted ? "Yes" : "No"}</Fact>
            {contract.arrangement ? (
              <Fact icon={FileText} term="Special Arrangement">
                {contract.arrangement.status === "approved"
                  ? `Approved ${formatDate(contract.arrangement.approvedAt)} · ${contract.arrangement.approvalReference}`
                  : "Awaiting Super Admin written approval"}
              </Fact>
            ) : null}
            {contract.raNumber && contract.raNumber !== contract.vipNumber ? <Fact icon={IdCard} term="Historical Reservation Agreement number">{contract.raNumber}</Fact> : null}
            {contract.replacesContractId ? <Fact icon={Layers} term="Replaces"><Link href={contractHref(contract.replacesContractId)} className="tw:underline">{contract.replacesContractId}</Link></Fact> : null}
            {contract.replacedByContractId ? <Fact icon={Layers} term="Replaced By"><Link href={contractHref(contract.replacedByContractId)} className="tw:underline">{contract.replacedByContractId}</Link></Fact> : null}
            {contract.holds.length > 0 ? (
              <Fact icon={Hourglass} term="Holds"><ul className="tw:m-0 tw:list-disc tw:ps-5">{contract.holds.map((hold) => <li key={hold}>{hold}</li>)}</ul></Fact>
            ) : null}
          </dl>
        </InfoBox>
        <InfoBox label="VIP Plan" icon={Crown}>
          <dl className="tw:m-0">
            <Fact icon={Crown} term="Card Level">{record.planName ?? EMPTY}</Fact>
            <Fact icon={Calendar} term="Validity">{contract.validityYears} Years</Fact>
            <Fact icon={CreditCard} term="Payment Plan">{`${contract.schemeLabel}${contract.paymentCode ? ` (${contract.paymentCode})` : ""}`}</Fact>
            <Fact icon={Percent} term="VIP Discount">{contract.benefits.vipDiscountPercent}%</Fact>
          </dl>
        </InfoBox>
        <InfoBox label="VIP Membership" icon={IdCard} badge={membership ? <StatusBadge status={membership.status} /> : null}>
          <dl className="tw:m-0">
            {membership?.cardId ? <Fact icon={IdCard} term="VIP Card Number">{membership.cardId}</Fact> : null}
            {showVipNumber ? <Fact icon={Hash} term="VIP Number">{vipNumber}</Fact> : null}
            {membership ? <Fact icon={CalendarCheck} term="Valid Until">{validUntilText(membership)}</Fact> : null}
            {membership?.financialHold ? <Fact icon={Hourglass} term="Payment Hold">Yes</Fact> : null}
            <Fact icon={Star} term="Lifetime Points">{contract.benefits.lifetimePoints.toLocaleString("en-PH")}</Fact>
            <Fact icon={Star} term="Points Per Cycle">{contract.benefits.pointsPerCycle.toLocaleString("en-PH")}</Fact>
          </dl>
        </InfoBox>
      </div>
    </ContractCard>
  );
}

function paymentsText(count: number): string {
  return count === 0 ? "Full payment" : `${count} monthly payment${count === 1 ? "" : "s"}`;
}

/** Normal vs Non-Standard price and payments, the reason, and where the two approvals stand (doc 05 §10.2). */
export function NonStandardTermsList({ contract }: { contract: ContractView }) {
  const accounts = useAccounts().data ?? [];
  const accountName = (id: string | null) => (id ? accounts.find((account) => account.id === id)?.displayName ?? id : EMPTY);
  const terms = contract.nonStandard;
  if (!terms) return null;
  const stage = nonStandardStage(contract);
  const months = contract.schedule.filter((line) => line.purpose === "installment").length;
  const approved = terms.approvedBy ? `Approved by ${accountName(terms.approvedBy)} on ${formatDate(terms.approvedAt)} · ${terms.approvalReference ?? EMPTY}${terms.selfApproved ? " · same person prepared and approved" : ""}` : null;
  const confirmed = terms.confirmedBy ? `Confirmed by ${accountName(terms.confirmedBy)} on ${formatDate(terms.confirmedAt)}${terms.confirmedBy === terms.approvedBy ? " · same person approved and confirmed" : ""}` : null;
  return (
    <DetailList>
      <DetailRow term="Normal price"><Money value={terms.standardPriceCentavos} /></DetailRow>
      <DetailRow term="This price"><Money value={contract.priceCentavos} /></DetailRow>
      <DetailRow term="Normal payments">{paymentsText(terms.standardInstallments)}</DetailRow>
      <DetailRow term="These payments">{paymentsText(months)}</DetailRow>
      <DetailRow term="Reason">{terms.justification}</DetailRow>
      <DetailRow term="Status">
        <span className="tw:font-medium">{stage === "admin" ? "Waiting for Administrator" : stage === "finance" ? "Waiting for Finance" : "Approved"}</span>
        {approved ? <span className="tw:block tw:text-sm tw:text-muted-foreground">{approved}</span> : null}
        {confirmed ? <span className="tw:block tw:text-sm tw:text-muted-foreground">{confirmed}</span> : null}
      </DetailRow>
    </DetailList>
  );
}

export function ContractNonStandardSection({ contract }: { contract: ContractView }) {
  if (!contract.nonStandard) return null;
  return (
    <ContractCard icon={Scale} title="Non-Standard Terms">
      <NonStandardTermsList contract={contract} />
    </ContractCard>
  );
}

export function ContractScheduleSection({ record }: { record: ContractRecord }) {
  const { contract, schedule } = record;
  const [line, setLine] = useState<ScheduleLineState | null>(null);
  const columns = useMemo<ColumnDef<ScheduleLineState, unknown>[]>(
    () => [
      { id: "label", header: "Installment", cell: ({ row }) => <span className="tw:font-semibold">{row.original.label}</span> },
      { id: "due", header: "Due", cell: ({ row }) => (row.original.dueDate ? formatDate(row.original.dueDate) : EMPTY) },
      { id: "amount", header: "Amount", cell: ({ row }) => <Money value={row.original.amountCentavos} /> },
      { id: "paid", header: "Paid", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => <Money value={row.original.allocatedCentavos} /> },
      { id: "status", header: "Status", cell: ({ row }) => <BizBadge status={row.original.status} /> },
    ],
    [],
  );
  const sheetRows: Array<{ icon: LucideIcon; label: string; value: ReactNode }> = line
    ? [
        { icon: Calendar, label: "Due", value: line.dueDate ? formatDate(line.dueDate) : EMPTY },
        { icon: Layers, label: "Amount", value: <Money value={line.amountCentavos} /> },
        { icon: CreditCard, label: "Paid", value: <Money value={line.allocatedCentavos} /> },
        { icon: Layers, label: "Remaining", value: <Money value={line.amountCentavos - line.allocatedCentavos} /> },
      ]
    : [];
  return (
    <>
      <Sheet open={line !== null} onOpenChange={(next) => (next ? undefined : setLine(null))}>
        <SheetContent className="contract-detail__sheet tw:overflow-y-auto tw:data-[side=right]:w-full tw:sm:data-[side=right]:max-w-md">
          <SheetHeader className="tw:gap-2 tw:border-b tw:border-border tw:pr-12">
            <SheetTitle className="tw:text-lg tw:font-semibold tw:tracking-tight">{line?.label ?? "Installment"}</SheetTitle>
            <SheetDescription>{recordLabel(contract.customerName, record.planName)}</SheetDescription>
            {line ? <div><BizBadge status={line.status} /></div> : null}
          </SheetHeader>
          <div className="tw:flex tw:flex-col tw:gap-5 tw:px-4">
            {line ? (
              <section aria-label="Installment Details" className="contract-detail__sheet-card tw:flex tw:flex-col tw:rounded-xl tw:border tw:border-border tw:bg-card tw:p-4 tw:shadow-(--shadow-soft)">
                <div className="tw:flex tw:items-start tw:gap-3">
                  <span aria-hidden="true" className="tw:flex tw:size-9 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-lg tw:bg-[var(--color-brand-soft)] tw:text-primary">
                    <FileText className="tw:size-5" strokeWidth={1.75} />
                  </span>
                  <h3 className="tw:min-w-0 tw:text-sm tw:font-semibold tw:text-foreground">Installment Details</h3>
                </div>
                <dl className="tw:m-0 tw:mt-3 tw:flex tw:flex-col">
                  {sheetRows.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.label} className="tw:flex tw:items-center tw:gap-3 tw:border-b tw:border-border tw:py-2 tw:last:border-b-0">
                        <span aria-hidden="true" className="tw:flex tw:size-5 tw:shrink-0 tw:items-center tw:justify-center tw:text-muted-foreground">
                          <Icon className="tw:size-4" strokeWidth={1.75} />
                        </span>
                        <dt className={`tw:w-20 tw:shrink-0 tw:font-medium tw:text-muted-foreground ${LABEL_COLON}`}>{item.label}</dt>
                        <dd className="tw:m-0 tw:min-w-0 tw:flex-1 tw:break-words">{item.value}</dd>
                      </div>
                    );
                  })}
                </dl>
              </section>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
      <section className="tw:flex tw:flex-col tw:gap-4">
        <AdminSectionHeading title="Payment Schedule" icon={CalendarDays} />
        <DataTable data={schedule} columns={columns} getRowId={(row) => String(row.seq)} emptyText="No schedule." caption="Payment Schedule" onRowOpen={setLine} getRowLabel={(row) => `Open ${row.label}`} />
      </section>
    </>
  );
}

export function ContractMilestonesSection({ record }: { record: ContractRecord }) {
  const total = record.milestones.length;
  const completed = record.milestones.filter((milestone) => Boolean(milestone.date)).length;
  const pending = total - completed;

  return (
    <AdminSection title="Collection Milestones" icon={CalendarCheck}>
      <div className="tw:flex tw:flex-col tw:gap-4">
        <div className="tw:flex tw:flex-col tw:gap-2">
          <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-x-4 tw:gap-y-1 tw:text-xs tw:font-medium">
            <span className="tw:inline-flex tw:items-center tw:gap-1.5 tw:text-foreground">
              <Check aria-hidden="true" className="tw:size-3.5 tw:text-success" strokeWidth={2.25} />
              {completed} Completed
            </span>
            <span className="tw:inline-flex tw:items-center tw:gap-1.5 tw:text-muted-foreground">
              <Clock aria-hidden="true" className="tw:size-3.5" />
              {pending} Pending
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Collection milestones completed"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={completed}
            className="tw:flex tw:gap-1.5"
          >
            {record.milestones.map((milestone) => (
              <span
                key={milestone.key}
                aria-hidden="true"
                className={cn("tw:h-1.5 tw:flex-1 tw:rounded-full", milestone.date ? "tw:bg-success" : "tw:bg-border")}
              />
            ))}
          </div>
        </div>

        <ol className="tw:m-0 tw:grid tw:grid-cols-1 tw:list-none tw:gap-x-8 tw:p-0 tw:lg:grid-cols-2">
          {record.milestones.map((milestone, index) => {
            const done = Boolean(milestone.date);
            const note = milestone.note?.replace(/\d{4}-\d{2}-\d{2}/, (date) => formatDate(date));
            const isLastRow = index >= total - 2;
            return (
              <li
                key={milestone.key}
                className={cn(
                  "tw:flex tw:min-w-0 tw:items-start tw:border-b tw:border-border tw:py-3.5",
                  index === 0 && "tw:pt-0",
                  index === 1 && "tw:lg:pt-0",
                  isLastRow && "tw:lg:border-b-0 tw:lg:pb-0",
                  index === total - 1 && "tw:border-b-0 tw:pb-0",
                )}
              >
                <div className="tw:flex tw:min-w-0 tw:flex-1 tw:items-start tw:gap-3">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "tw:mt-0.5 tw:flex tw:size-8 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-full tw:border",
                      done ? "tw:border-success/25 tw:bg-success/10 tw:text-success" : "tw:border-border tw:bg-muted tw:text-muted-foreground",
                    )}
                  >
                    {done ? <Check className="tw:size-4" strokeWidth={2.25} /> : <Clock className="tw:size-4" />}
                  </span>
                  <div className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col tw:gap-0.5">
                    <div className="tw:flex tw:flex-wrap tw:items-baseline tw:justify-between tw:gap-x-3 tw:gap-y-1">
                      <p className="tw:m-0 tw:min-w-0 tw:text-sm tw:font-medium tw:leading-snug tw:text-foreground">{milestone.label}</p>
                      {milestone.date ? (
                        <time dateTime={milestone.date} className="tw:shrink-0 tw:whitespace-nowrap tw:text-sm tw:font-medium tw:text-foreground tw:tabular-nums">
                          {formatDate(milestone.date)}
                        </time>
                      ) : (
                        <span className="tw:inline-flex tw:shrink-0 tw:items-center tw:rounded-full tw:border tw:border-border tw:bg-muted/60 tw:px-2.5 tw:py-0.5 tw:text-xs tw:font-medium tw:text-muted-foreground">
                          Pending
                        </span>
                      )}
                    </div>
                    {note ? <p className="tw:m-0 tw:wrap-anywhere tw:text-xs tw:text-muted-foreground">{note}</p> : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </AdminSection>
  );
}

/** Readable name for a ledger entry kind, shared by the table column, row label and details sheet. */
function ledgerEntryLabel(kind: LedgerEntry["kind"]): string {
  return kind === "payment" ? "Payment" : kind === "reversal" ? "Undo" : "Refund";
}

export function ContractLedgerSection({ record }: { record: ContractRecord }) {
  const { contract, payments, ledger } = record;
  const [entry, setEntry] = useState<LedgerEntry | null>(null);
  // A ledger row only carries its payment id; reference and status come from the payment itself.
  const entryPayment = entry ? payments.find((payment) => payment.id === entry.paymentId) : undefined;
  const columns = useMemo<ColumnDef<LedgerEntry, unknown>[]>(
    () => [
      { id: "date", header: "Date", cell: ({ row }) => formatDate(row.original.date) },
      { id: "event", header: "Entry", cell: ({ row }) => ledgerEntryLabel(row.original.kind) },
      { id: "purpose", header: "Purpose", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => row.original.label },
      { id: "amount", header: "Amount", cell: ({ row }) => <Money value={row.original.amountCentavos} /> },
      { id: "balance", header: "Balance", cell: ({ row }) => <Money value={row.original.balanceCentavos} /> },
    ],
    [],
  );
  return (
    <>
      <RecordDetailsSheet
        open={entry !== null}
        onClose={() => setEntry(null)}
        title={entry ? `${ledgerEntryLabel(entry.kind)} · ${entry.label}` : "Ledger Entry"}
        subtitle={recordLabel(contract.customerName, record.planName)}
        badge={entry ? <BizBadge status={entry.kind} label={ledgerEntryLabel(entry.kind)} /> : undefined}
        sections={
          entry
            ? [
                {
                  title: "Ledger Entry",
                  rows: [
                    { label: "Date", value: formatDate(entry.date) },
                    { label: "Entry", value: ledgerEntryLabel(entry.kind) },
                    { label: "Purpose", value: entry.label },
                    { label: "Amount", value: <Money value={entry.amountCentavos} /> },
                    { label: "Balance", value: <Money value={entry.balanceCentavos} /> },
                    { label: "Net verified", value: <Money value={entry.netCentavos} /> },
                  ],
                },
                {
                  title: "Payment",
                  rows: [
                    { label: "Reference no.", value: entryPayment?.referenceNo ?? null },
                    { label: "Invoice / Receipt no.", value: entryPayment?.documentNo ?? null },
                    { label: "Receipt file", value: <ImagePreview src={entryPayment?.evidenceFileDataUrl} fileName={entryPayment?.evidenceFileName} contentType={entryPayment?.evidenceContentType} label="Receipt file" /> },
                    { label: "Status", value: entryPayment ? <BizBadge status={entryPayment.status} /> : null },
                  ],
                },
              ]
            : []
        }
      />
      <section className="tw:flex tw:flex-col tw:gap-4">
        <AdminSectionHeading title="Payment Ledger" />
        <DataTable
          data={ledger}
          columns={columns}
          getRowId={(row) => `${row.paymentId}-${row.kind}-${row.date}-${row.netCentavos}`}
          emptyText="No verified payments yet."
          caption="Payment Ledger"
          onRowOpen={setEntry}
          getRowLabel={(row) => `Open ${ledgerEntryLabel(row.kind).toLowerCase()} entry of ${formatDate(row.date)}`}
        />
      </section>
    </>
  );
}

/** Payments list. Pass `actions` (from usePaymentActions) to make rows actionable; omitted, the list is read-only. */
export function ContractPaymentsSection({ record, actions }: { record: ContractRecord; actions?: { rowActions: (payment: PaymentView) => ReactNode; open?: (payment: PaymentView) => void } }) {
  const isRowUnread = useUnreadRows("payment");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const canSelectRows = usePurgeSelection();
  const columns = useMemo<ColumnDef<PaymentView, unknown>[]>(
    () => [
      { id: "date", header: "Receipt Date", cell: ({ row }) => formatDate(row.original.paidDate) },
      { id: "purpose", header: "Purpose", cell: ({ row }) => humanize(row.original.purpose) },
      { id: "amount", header: "Amount", cell: ({ row }) => <Money value={row.original.amountCentavos} /> },
      { id: "net", header: "Counted", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => <Money value={netVerifiedCentavos(row.original)} /> },
      { id: "status", header: "Status", cell: ({ row }) => <BizBadge status={row.original.status} /> },
    ],
    [],
  );
  return (
    <section className="tw:flex tw:flex-col tw:gap-4">
      <AdminSectionHeading title="Payments" icon={CreditCard} />
      <div className="tw:flex tw:justify-end">
        <PurgeBulkButton type="receipt" ids={[...selected]} onDone={() => setSelected(new Set())} />
      </div>
      <DataTable
        data={record.payments}
        isRowUnread={isRowUnread}
        columns={columns}
        getRowId={(row) => row.id}
        selection={canSelectRows ? { selected, onChange: setSelected } : undefined}
        emptyText="No payments submitted yet."
        caption="Payments"
        rowActions={actions?.rowActions}
        onRowOpen={actions?.open}
        getRowLabel={(row) => `Open payment of ${formatDate(row.paidDate)}`}
      />
    </section>
  );
}

export function ContractHistorySection({ contract }: { contract: ContractView }) {
  return (
    <ContractCard icon={Clock} title="History">
      {contract.history.length === 0 ? (
        <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">No events yet.</p>
      ) : (
        <ol className="contract-detail__history tw:m-0 tw:flex tw:list-none tw:flex-col tw:p-0">
          {[...contract.history].reverse().map((event, index) => (
            <li key={`${event.at}-${index}`} className="tw:relative tw:flex tw:items-start tw:gap-3.5 tw:pb-5 tw:last:pb-0">
              {index < contract.history.length - 1 ? (
                <span aria-hidden="true" className="tw:absolute tw:top-8 tw:bottom-0 tw:left-[0.9375rem] tw:w-px tw:bg-border" />
              ) : null}
              <span
                aria-hidden="true"
                className="tw:relative tw:z-10 tw:flex tw:size-8 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-full tw:border tw:border-primary/15 tw:bg-primary/10 tw:text-primary"
              >
                <FileText className="tw:size-4" strokeWidth={1.75} />
              </span>
              <div className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col tw:gap-0.5 tw:pt-0.5">
                <div className="tw:flex tw:flex-wrap tw:items-baseline tw:justify-between tw:gap-x-3 tw:gap-y-1">
                  <p className="tw:m-0 tw:min-w-0 tw:text-sm tw:font-medium tw:leading-snug tw:text-foreground">
                    {formatNotificationAction(event.event)}
                  </p>
                  <time dateTime={event.at} className="tw:shrink-0 tw:whitespace-nowrap tw:text-xs tw:font-medium tw:text-muted-foreground tw:tabular-nums">
                    {formatDate(event.at)}
                  </time>
                </div>
                {event.note ? <p className="tw:m-0 tw:wrap-anywhere tw:text-sm tw:leading-relaxed tw:text-muted-foreground">{shortHistoryNote(event.note)}</p> : null}
              </div>
            </li>
          ))}
        </ol>
      )}
    </ContractCard>
  );
}
