"use client";

import { useMemo } from "react";
import { Ban, BedDouble, Building2, CalendarClock, ChartColumn, Coins, HandCoins, Landmark, ListChecks, PhoneCall, PieChart, Receipt, ReceiptText, Scale, ShieldAlert, Wallet } from "lucide-react";
import { useEffectiveModuleIds } from "@/data/queries";
import { useBookings, useCollectionsPage, useCommissions, useDashboardOverview, useMemberReceipts, useMemberships, useOperation } from "@/data/business-queries";
import { useIgpRegister } from "@/data/igp-queries";
import { Money } from "@/shared/components/modern/money";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { DashboardActivityList } from "@/shared/components/dashboard/activity-list";
import { DashboardDateFilter, useDashboardRange } from "@/shared/components/dashboard/date-filter";
import { DashboardDistributionChart, type DistributionRow } from "@/shared/components/dashboard/distribution-chart";
import { DashboardKpiCard, DashboardKpiGrid } from "@/shared/components/dashboard/dashboard-kpi";
import { DashboardHeader, DashboardSplit } from "@/shared/components/dashboard/dashboard-layout";
import { DashboardPendingActions, DashboardPendingItem } from "@/shared/components/dashboard/pending-actions";
import { DashboardTrendChart } from "@/shared/components/dashboard/trend-chart";
import { formatPeso } from "@/shared/lib/money";
import { manilaToday } from "@/shared/lib/dates";
import {
  commissionPayoutSummary,
  countFinancialHolds,
  countPendingMembershipActivations,
  dateSpan,
  hasIgpReceiptToVerify,
  type DashboardActivityItem,
} from "../dashboard-metrics";
import { CURRENT_SCOPE, SERIES_COLORS, periodScope, periodTrend, toActivityEntries } from "./dashboard-presentation";

import { useAdminAreaTabAccess } from "../use-navigation";
import { TeamPerformance } from "./team-performance";
import { useDashboardActivity } from "./activity-feed";
const RECEIVABLE_ROWS = [
  { state: "settled", label: "Settled", color: "var(--color-brand-primary)" },
  { state: "outstanding", label: "Outstanding, Not Overdue", color: "var(--color-accent-light)" },
  { state: "overdue", label: "Overdue", color: "var(--color-danger)" },
] as const;

/** Finance activity: payment events and commission payouts; approvals and holds stay on their own pages. */
function isFinanceEvent(item: DashboardActivityItem) {
  return item.kind === "payment" || item.action === "COMMISSION_PAID" || item.action === "COMMISSION_PAYOUT_RECORDED";
}

/** Finance overview. Each KPI, chart, and queue checks its own module or operation grant. */
export function FinanceDashboard() {
  const granted = useEffectiveModuleIds();
  const range = useDashboardRange();
  const { from, to, valid } = range;
  const today = manilaToday();
  const canViewCollections = useOperation("finance.reports.view");
  const canVerify = useOperation("finance.verify");
  const canDecideCancellations = useOperation("finance.refund");
  const canReconcile = useOperation("finance.reconcile");
  const canPayout = useOperation("commission.payout");
  const canActivate = useOperation("membership.activate");

  const hasFinance = granted.has("finance");
  const hasCommissions = granted.has("commissions");

  // IR-4B0E: payments and contracts are added up on the server; commissions and memberships are read here.
  const overview = useDashboardOverview(range);
  const data = overview.data;
  const commissions = useCommissions();
  const memberships = useMemberships();
  const igp = useIgpRegister(hasFinance && canVerify);

  const dates = useMemo(() => (valid ? dateSpan(from, to) : []), [valid, from, to]);
  const daily = useMemo(() => {
    const gross = data?.payments.dailyGross ?? dates.map(() => 0);
    const adjustments = data?.payments.dailyAdjustments ?? dates.map(() => 0);
    return { gross, adjustments, net: gross.map((value, index) => value - adjustments[index]) };
  }, [data, dates]);
  const collections = valid && data ? { gross: data.payments.gross.current, adjusted: data.payments.adjusted.current, net: data.payments.gross.current - data.payments.adjusted.current } : null;
  const collectionsTrend = useMemo(
    () => (canViewCollections && data ? periodTrend({ from, to, valid }, (start, end) => (start === from && end === to ? data.payments.gross.current : data.payments.gross.previous)) : undefined),
    [canViewCollections, from, to, valid, data],
  );
  const receivables = data?.receivables ?? { rows: [], contractCount: 0, outstandingCentavos: 0, overdueCentavos: 0 };
  const payouts = useMemo(() => commissionPayoutSummary(commissions.data ?? [], today), [commissions.data, today]);
  const feed = useDashboardActivity(isFinanceEvent);
  const activity = useMemo(() => toActivityEntries(feed.items), [feed.items]);
  const receivableRows: DistributionRow[] = RECEIVABLE_ROWS.map((row) => {
    const totals = receivables.rows.find((item) => item.state === row.state);
    return {
      key: row.state,
      label: row.label,
      count: totals?.count ?? 0,
      color: row.color,
      amountCentavos: row.state === "settled" ? undefined : (totals?.balanceCentavos ?? 0),
    };
  });

  const receivablesLoading = overview.isLoading;
  const receivablesError = overview.error;
  const kpiCount = [hasFinance, canViewCollections, hasFinance, hasCommissions].filter(Boolean).length;
  const queues = {
    payments: hasFinance && canVerify,
    payouts: hasCommissions && canPayout,
    cancellations: hasFinance && canDecideCancellations,
    holds: hasFinance && canReconcile,
    activation: granted.has("membership") && canActivate,
    rooms: useAdminAreaTabAccess("bookings").stays && canVerify,
    receipts: useAdminAreaTabAccess("stay-points")["member-receipts"],
  };
  const dueSoon = useCollectionsPage({ limit: 1, page: 1, status: "due-soon" }, { enabled: queues.payments });
  const callsDue = useCollectionsPage({ limit: 1, page: 1, status: "call-due" }, { enabled: queues.payments });
  const bookings = useBookings(queues.rooms);
  const memberReceipts = useMemberReceipts(queues.receipts);
  const hasQueues = Object.values(queues).some(Boolean);

  return (
    <>
      <DashboardHeader
        title="Finance Overview"
        actions={canViewCollections ? <DashboardDateFilter range={range} /> : undefined}
      />

      <div className="tw:mt-6 tw:flex tw:flex-col tw:gap-6">
        {kpiCount > 0 ? (
          <DashboardKpiGrid columns={kpiCount}>
            {hasFinance ? (
              <DashboardKpiCard
                label="Pending Payment Verifications"
                value={(data?.payments.pendingVerification ?? 0).toLocaleString()}
                icon={Wallet}
                tone="accent"
                scope={CURRENT_SCOPE}
                loading={overview.isLoading}
                error={overview.error}
              />
            ) : null}
            {canViewCollections ? (
              <DashboardKpiCard
                label="Verified Collections"
                value={collections ? <Money value={collections.gross} /> : "—"}
                icon={Landmark}
                tone="brand"
                scope={periodScope(range)}
                trend={collectionsTrend}
                description={collections && collections.adjusted !== 0 ? `Net ${formatPeso(collections.net)} after undone payments and refunds` : undefined}
                loading={overview.isLoading}
                error={overview.error}
              />
            ) : null}
            {hasFinance ? (
              <DashboardKpiCard
                label="Outstanding Receivables"
                value={<Money value={receivables.outstandingCentavos} />}
                icon={ReceiptText}
                tone="info"
                scope={CURRENT_SCOPE}
                description={receivables.overdueCentavos > 0 ? `${formatPeso(receivables.overdueCentavos)} overdue` : undefined}
                loading={receivablesLoading}
                error={receivablesError}
              />
            ) : null}
            {hasCommissions ? (
              <DashboardKpiCard
                label="Approved Unpaid Commissions"
                value={<Money value={payouts.approvedUnpaidCentavos} />}
                icon={Coins}
                tone="violet"
                scope={CURRENT_SCOPE}
                description={`${payouts.approvedCount} approved, ${payouts.awaitingConfirmation} waiting to be paid out`}
                loading={commissions.isLoading}
                error={commissions.error}
              />
            ) : null}
          </DashboardKpiGrid>
        ) : (
          <InfoNote title="No Dashboard Metrics">
            No Finance dashboard metrics are available for this account. Authorized modules remain available in the navigation.
          </InfoNote>
        )}

        <TeamPerformance />

        <DashboardSplit
          primary={
            canViewCollections ? (
              <DashboardTrendChart
                title="Collections Performance"
                description=""
                icon={ChartColumn}
                dates={dates}
                series={[
                  { key: "gross", label: "Verified", color: SERIES_COLORS.primary, values: daily.gross, emptyText: "No verified collections in this period." },
                  { key: "adjustments", label: "Undone Payments & Refunds", color: SERIES_COLORS.secondary, values: daily.adjustments, emptyText: "No undone payments or refunds in this period." },
                  { key: "net", label: "Net", color: SERIES_COLORS.tertiary, values: daily.net, emptyText: "No net collections in this period." },
                ]}
                loading={overview.isLoading}
                error={overview.error}
                invalidRange={!valid}
                emptyText="No verified collections, undone payments, or refunds in this period."
              />
            ) : undefined
          }
          secondary={
            hasFinance ? (
              <DashboardDistributionChart
                title="Receivables Overview"
                description=""
                icon={PieChart}
                rows={receivableRows}
                unit={["contract", "contracts"]}
                loading={receivablesLoading}
                error={receivablesError}
                emptyText="No finalized contracts yet."
              />
            ) : undefined
          }
        />

        <DashboardSplit
          at="lg"
          ratio="1-1"
          primary={
            hasFinance ? (
              <DashboardActivityList
                description=""
                items={activity}
                loading={feed.isLoading}
                error={feed.error}
                emptyText="No recent Finance activity."
                viewAllHref="/admin/finance?tab=verification&show=all"
              />
            ) : undefined
          }
          secondary={
            hasQueues ? (
              <DashboardPendingActions>
                {queues.payments ? (
                  <DashboardPendingItem
                    href="/admin/finance?tab=verification&show=waiting"
                    label="Payment Verification"
                    count={data?.payments.pendingVerification ?? 0}
                    icon={Wallet}
                    tone="info"
                    loading={overview.isLoading}
                    error={overview.error}
                  />
                ) : null}
                {queues.payments ? (
                  <DashboardPendingItem
                    href="/admin/sales?tab=igp&status=receipts-to-verify"
                    label="Property Receipts To Verify"
                    count={(igp.data?.sales ?? []).filter(hasIgpReceiptToVerify).length}
                    icon={Building2}
                    tone="info"
                    loading={igp.isLoading}
                    error={igp.error}
                  />
                ) : null}
                {queues.payments ? (
                  <DashboardPendingItem
                    href="/admin/finance?tab=collections&state=due-soon"
                    label="Payments Due in 7 Days"
                    count={dueSoon.data?.total ?? 0}
                    icon={CalendarClock}
                    tone="info"
                    loading={dueSoon.isLoading}
                    error={dueSoon.error}
                  />
                ) : null}
                {queues.payments ? (
                  <DashboardPendingItem
                    href="/admin/finance?tab=collections&state=call-due"
                    label="Follow-Up Calls Due"
                    count={callsDue.data?.total ?? 0}
                    icon={PhoneCall}
                    tone="accent"
                    loading={callsDue.isLoading}
                    error={callsDue.error}
                  />
                ) : null}
                {queues.rooms ? (
                  <DashboardPendingItem
                    href="/admin/bookings?tab=stays"
                    label="Room Payments To Approve"
                    count={(bookings.data?.stays ?? []).filter((booking) => booking.status === "pending_payment").length}
                    icon={BedDouble}
                    tone="info"
                    loading={bookings.isLoading}
                    error={bookings.error}
                  />
                ) : null}
                {queues.receipts ? (
                  <DashboardPendingItem
                    href="/admin/stay-points?tab=member-receipts"
                    label="Member Receipts To Check"
                    count={(memberReceipts.data ?? []).filter((receipt) => receipt.status === "sent").length}
                    icon={Receipt}
                    tone="info"
                    loading={memberReceipts.isLoading}
                    error={memberReceipts.error}
                  />
                ) : null}
                {queues.payouts ? (
                  <DashboardPendingItem
                    href="/admin/commissions?tab=commissions"
                    label="Commission Payouts"
                    count={payouts.ready + payouts.awaitingConfirmation}
                    icon={HandCoins}
                    tone="violet"
                    loading={commissions.isLoading}
                    error={commissions.error}
                  />
                ) : null}
                {queues.payments ? (
                  <DashboardPendingItem
                    href="/admin/finance?tab=collections&state=nonstandard"
                    label="Contract Terms To Confirm"
                    count={data?.contracts.nonStandardToConfirm ?? 0}
                    icon={Scale}
                    tone="info"
                    loading={overview.isLoading}
                    error={overview.error}
                  />
                ) : null}
                {queues.cancellations ? (
                  <DashboardPendingItem
                    href="/admin/finance?tab=cancellations"
                    label="Cancellation Requests"
                    count={data?.contracts.cancellationRequests ?? 0}
                    icon={Ban}
                    tone="accent"
                    loading={overview.isLoading}
                    error={overview.error}
                  />
                ) : null}
                {queues.holds ? (
                  <DashboardPendingItem
                    href="/admin/finance?tab=collections"
                    label="Payment Holds"
                    count={countFinancialHolds(memberships.data ?? [])}
                    icon={ShieldAlert}
                    tone="accent"
                    loading={memberships.isLoading}
                    error={memberships.error}
                  />
                ) : null}
                {queues.activation ? (
                  <DashboardPendingItem
                    href="/admin/membership?status=pending"
                    label="Membership Activation"
                    count={countPendingMembershipActivations(memberships.data ?? [])}
                    icon={ListChecks}
                    tone="brand"
                    loading={memberships.isLoading}
                    error={memberships.error}
                  />
                ) : null}
              </DashboardPendingActions>
            ) : undefined
          }
        />
      </div>
    </>
  );
}
