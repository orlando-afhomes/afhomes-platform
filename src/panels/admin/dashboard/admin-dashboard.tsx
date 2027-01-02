"use client";

import { useMemo } from "react";
import { Ban, Building2, CalendarClock, ChartColumn, CircleAlert, ClipboardCheck, CreditCard, Coins, FilePenLine, FileSignature, FileText, Layers, ListChecks, UserCheck, UserCog, UserPlus, UserRoundPen, Users, Wallet } from "lucide-react";
import { useAccreditations, useEffectiveModuleIds, useMembers, useRegistrationApplications, useRoleApprovals } from "@/data/queries";
import { useDashboardOverview, useMemberships, useOperation, useVipProducts } from "@/data/business-queries";
import { useIgpRegister } from "@/data/igp-queries";
import { canDecideRegistrations, isAwaitingOffice } from "@/modules/accreditation/registration";
import { renewalReminder } from "@/modules/accreditation/eligibility";
import { endsWithin } from "@/modules/membership/rules";
import { confirmedValueInPeriod } from "@/modules/sales/rules";
import { manilaToday } from "@/shared/lib/dates";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { Money } from "@/shared/components/modern/money";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { DashboardActivityList } from "@/shared/components/dashboard/activity-list";
import { compactPeso } from "@/shared/components/dashboard/chart-model";
import { DashboardDateFilter, useDashboardRange } from "@/shared/components/dashboard/date-filter";
import { DashboardDistributionChart } from "@/shared/components/dashboard/distribution-chart";
import { DashboardKpiCard, DashboardKpiGrid } from "@/shared/components/dashboard/dashboard-kpi";
import { DashboardHeader, DashboardSplit } from "@/shared/components/dashboard/dashboard-layout";
import { DashboardPendingActions, DashboardPendingItem } from "@/shared/components/dashboard/pending-actions";
import { DashboardTrendChart, type TrendSeries } from "@/shared/components/dashboard/trend-chart";
import {
  countPendingMembershipActivations,
  countVisibleMembers,
  dailyConfirmedSales,
  dateSpan,
  hasIgpReceiptToVerify,
  tierDistributionFromCounts,
  type DashboardActivityItem,
} from "../dashboard-metrics";
import { CURRENT_SCOPE, SERIES_COLORS, periodScope, periodTrend, tierRows, toActivityEntries } from "./dashboard-presentation";
import { TeamPerformance } from "./team-performance";
import { useDashboardActivity } from "./activity-feed";

const isAdminActivity = (item: DashboardActivityItem) => item.kind !== "sale" && item.kind !== "commission";

/** Super Administrator and Administrator overview. Each widget checks its own grant. */
export function AdminDashboard() {
  const granted = useEffectiveModuleIds();
  const range = useDashboardRange();
  const canReadAudit = useOperation("audit.read");
  const canApproveContracts = useOperation("contracts.approve");
  const canViewCollections = useOperation("finance.reports.view");
  const canActivate = useOperation("membership.activate");
  const canVerifyPayments = useOperation("finance.verify");
  const canManageIgp = useOperation("igp.manage");
  const canApproveCustomers = useOperation("customers.approve");
  const canDecideCancellations = useOperation("finance.refund");
  const canOversee = useOperation("sales-network.oversight");
  const { identity } = useDevIdentity();
  const isSuperAdmin = identity.status === "active" && identity.roles.includes("super_admin");

  const canSeeCustomers = granted.has("customers");
  const canSeeMembers = granted.has("sales-network");
  const canSeeSales = granted.has("sales");
  const canSeeContracts = granted.has("vip-products") || canSeeSales;
  const canReview = granted.has("vip-products") && canApproveContracts;
  const canSeePaymentQueue = (granted.has("finance") || granted.has("sales")) && canVerifyPayments;
  const canSeeActivation = granted.has("membership") && canActivate;
  const canSeeActivity = canSeeContracts || granted.has("finance");

  const products = useVipProducts();
  const members = useMembers();
  // IR-4B0E: customers, contracts, payments and sales are added up on the server; only IGP, memberships and members are read here.
  const overview = useDashboardOverview(range);
  const igp = useIgpRegister(canSeeSales);
  const igpSales = useMemo(() => igp.data?.sales ?? [], [igp.data]);
  const memberships = useMemberships();
  const roleApprovals = useRoleApprovals({ enabled: isSuperAdmin });
  const data = overview.data;

  const dates = useMemo(() => (range.valid ? dateSpan(range.from, range.to) : []), [range.valid, range.from, range.to]);
  // Server sales plus the IGP sales this page still reads, day by day.
  const salesSeries = useMemo(() => {
    const igpDaily = dailyConfirmedSales(igpSales, dates);
    return (data?.sales.all.daily ?? dates.map(() => 0)).map((value, index) => value + igpDaily[index]);
  }, [data, igpSales, dates]);
  const series = useMemo(() => {
    const list: TrendSeries[] = [];
    if (canSeeSales) {
      list.push({
        key: "sales",
        label: "Sales",
        color: SERIES_COLORS.primary,
        values: salesSeries,
        emptyText: "No confirmed sales in this period.",
      });
    }
    if (canViewCollections) {
      list.push({
        key: "collections",
        label: "Collections",
        color: SERIES_COLORS.secondary,
        values: data?.payments.dailyGross ?? dates.map(() => 0),
        emptyText: "No verified collections in this period.",
      });
    }
    return list;
  }, [canSeeSales, canViewCollections, salesSeries, data, dates]);
  const { from, to, valid } = range;
  const salesTrend = useMemo(
    () => (canSeeSales && data ? periodTrend({ from, to, valid }, (start, end) => (start === from && end === to ? data.sales.all.value.current : data.sales.all.value.previous) + confirmedValueInPeriod(igpSales, start, end)) : undefined),
    [canSeeSales, from, to, valid, igpSales, data],
  );
  const salesValue = (data?.sales.all.value.current ?? 0) + confirmedValueInPeriod(igpSales, from, to);
  const adjusted = canViewCollections && range.valid ? data?.payments.adjusted.current ?? 0 : 0;
  const tiers = useMemo(() => tierRows(tierDistributionFromCounts(data?.contracts.tierCounts ?? {}, products.data).rows), [data, products.data]);
  const feed = useDashboardActivity(isAdminActivity);
  const activity = useMemo(() => toActivityEntries(feed.items), [feed.items]);

  const today = manilaToday();
  const queues = {
    customers: canSeeCustomers && canApproveCustomers,
    applications: granted.has("accreditation-registrations") && canDecideRegistrations(identity),
    cancellations: granted.has("finance") && canDecideCancellations,
    renewals: granted.has("sales-network-members") && canOversee,
  };
  const applications = useRegistrationApplications({ enabled: queues.applications });
  const accreditations = useAccreditations({ enabled: queues.renewals });
  const accreditationRecords = accreditations.data;
  const renewalsDue = useMemo(() => {
    const byMember = new Map<string, NonNullable<typeof accreditationRecords>>();
    for (const record of accreditationRecords ?? []) byMember.set(record.memberId, [...(byMember.get(record.memberId) ?? []), record]);
    return (members.data ?? []).filter((member) => renewalReminder(byMember.get(member.id), today) === "renewal_due").length;
  }, [accreditationRecords, members.data, today]);

  const kpiCount = [canSeeCustomers, canSeeMembers, canReview, canSeeSales].filter(Boolean).length;
  const canApproveIgp = canSeeSales && canManageIgp;
  const hasQueues = canReview || canSeePaymentQueue || canSeeActivation || canApproveIgp || isSuperAdmin || granted.has("membership") || Object.values(queues).some(Boolean);
  const chartLoading = overview.isLoading;
  const chartError = overview.error;

  return (
    <>
      <DashboardHeader
        title="Company Overview"
        actions={series.length > 0 ? <DashboardDateFilter range={range} /> : undefined}
      />

      <div className="tw:mt-6 tw:flex tw:flex-col tw:gap-6">
        {kpiCount > 0 ? (
          <DashboardKpiGrid columns={kpiCount}>
            {canSeeMembers ? (
              <DashboardKpiCard
                label="Sales Network Members"
                value={countVisibleMembers(members.data ?? []).toLocaleString()}
                icon={Users}
                tone="brand"
                scope={CURRENT_SCOPE}
                loading={members.isLoading}
                error={members.error}
              />
            ) : null}
            {canSeeCustomers ? (
              <DashboardKpiCard
                label="Customers"
                value={(data?.customers?.total ?? 0).toLocaleString()}
                icon={UserPlus}
                tone="info"
                scope={CURRENT_SCOPE}
                loading={overview.isLoading}
                error={overview.error}
              />
            ) : null}
            {canReview ? (
              <DashboardKpiCard
                label="Contracts Requiring Review"
                value={(data?.contracts.pendingReview ?? 0).toLocaleString()}
                icon={FileText}
                tone="accent"
                scope={CURRENT_SCOPE}
                loading={overview.isLoading}
                error={overview.error}
              />
            ) : null}
            {canSeeSales ? (
              <DashboardKpiCard
                label="Confirmed Sales Value"
                value={range.valid ? <Money value={salesValue} /> : "—"}
                icon={Coins}
                tone="violet"
                scope={periodScope(range)}
                trend={salesTrend}
                loading={overview.isLoading}
                error={overview.error}
              />
            ) : null}
          </DashboardKpiGrid>
        ) : (
          <InfoNote title="No Dashboard Metrics">
            No operational dashboard metrics are available for this role. Authorized modules remain available in the navigation.
          </InfoNote>
        )}

        <TeamPerformance />

        <DashboardSplit
          primary={
            series.length > 0 ? (
              <DashboardTrendChart
                title="Sales Performance"
                description={
                  series.length > 1
                    ? "Confirmed sales value or verified collections over time"
                    : "Confirmed sales value over time, by counted receipt date."
                }
                icon={ChartColumn}
                dates={dates}
                series={series}
                loading={chartLoading}
                error={chartError}
                invalidRange={!range.valid}
                emptyText="No confirmed sales or verified collections in this period."
                note={adjusted > 0 ? `Collections are gross; reversals and refunds of ${compactPeso(adjusted)} are reported separately.` : undefined}
              />
            ) : undefined
          }
          secondary={
            canSeeContracts ? (
              <DashboardDistributionChart
                title="Contracts by VIP Product"
                description=""
                icon={Layers}
                rows={tiers}
                unit={["contract", "contracts"]}
                loading={overview.isLoading}
                error={overview.error}
                emptyText="No contracts are visible for your role."
              />
            ) : undefined
          }
        />

        <DashboardSplit
          at="lg"
          ratio="1-1"
          primary={
            canSeeActivity ? (
              <DashboardActivityList
                items={activity}
                loading={feed.isLoading}
                error={feed.error}
                emptyText="No recent activity is visible for your role."
                viewAllHref={canReadAudit && granted.has("audit-logs") ? "/admin/audit-logs" : undefined}
              />
            ) : undefined
          }
          secondary={
            hasQueues ? (
              <DashboardPendingActions>
                {queues.customers ? (
                  <DashboardPendingItem
                    href="/admin/customers?status=submitted"
                    label="Customers To Approve"
                    count={data?.customers?.submitted ?? 0}
                    icon={UserCheck}
                    tone="brand"
                    loading={overview.isLoading}
                    error={overview.error}
                  />
                ) : null}
                {queues.applications ? (
                  <DashboardPendingItem
                    href="/admin/sales-network?tab=registrations&status=waiting"
                    label="Seller Applications"
                    count={(applications.data ?? []).filter((application) => isAwaitingOffice(application.status)).length}
                    icon={UserRoundPen}
                    tone="brand"
                    loading={applications.isLoading}
                    error={applications.error}
                  />
                ) : null}
                {canReview ? (
                  <DashboardPendingItem
                    href="/admin/sales?tab=contracts&status=needs-review"
                    label="Contract Review"
                    count={data?.contracts.pendingReview ?? 0}
                    icon={ClipboardCheck}
                    tone="accent"
                    loading={overview.isLoading}
                    error={overview.error}
                  />
                ) : null}
                {canReview ? (
                  <DashboardPendingItem
                    href="/admin/sales?tab=contracts&status=changes-to-approve"
                    label="Contract Changes To Approve"
                    count={data?.contracts.changesToApprove ?? 0}
                    icon={FilePenLine}
                    tone="accent"
                    loading={overview.isLoading}
                    error={overview.error}
                  />
                ) : null}
                {canApproveIgp ? (
                  <DashboardPendingItem
                    href="/admin/sales?tab=igp&status=pending"
                    label="Property Sales To Approve"
                    count={igpSales.filter((sale) => sale.status === "pending").length}
                    icon={Building2}
                    tone="accent"
                    loading={igp.isLoading}
                    error={igp.error}
                  />
                ) : null}
                {canReview ? (
                  <DashboardPendingItem
                    href="/admin/sales?tab=contracts&status=awaiting-agreement"
                    label="Awaiting Signed Agreement"
                    count={data?.contracts.awaitingAgreement ?? 0}
                    icon={FileSignature}
                    tone="accent"
                    loading={overview.isLoading}
                    error={overview.error}
                  />
                ) : null}
                {canApproveIgp ? (
                  <DashboardPendingItem
                    href="/admin/sales?tab=igp&status=no-payment"
                    label="Property Sales With No Payment for 90 Days"
                    count={igpSales.filter((sale) => sale.defaultReviewDue).length}
                    icon={CircleAlert}
                    tone="accent"
                    loading={igp.isLoading}
                    error={igp.error}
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
                {isSuperAdmin ? (
                  <DashboardPendingItem
                    href="/admin/organization?tab=staff"
                    label="Role Requests To Approve"
                    count={(roleApprovals.data?.approvals ?? []).filter((item) => item.status === "pending").length}
                    icon={UserCog}
                    tone="brand"
                    loading={roleApprovals.isLoading}
                    error={roleApprovals.error}
                  />
                ) : null}
                {canSeePaymentQueue ? (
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
                {canSeeSales && canVerifyPayments ? (
                  <DashboardPendingItem
                    href="/admin/sales?tab=igp&status=receipts-to-verify"
                    label="Property Receipts To Verify"
                    count={igpSales.filter(hasIgpReceiptToVerify).length}
                    icon={Building2}
                    tone="info"
                    loading={igp.isLoading}
                    error={igp.error}
                  />
                ) : null}
                {canSeeActivation ? (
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
                {queues.renewals ? (
                  <DashboardPendingItem
                    href="/admin/sales-network?tab=members&accreditation=renewal_due"
                    label="Accreditations To Renew"
                    count={renewalsDue}
                    icon={CalendarClock}
                    tone="info"
                    loading={accreditations.isLoading}
                    error={accreditations.error}
                  />
                ) : null}
                {granted.has("membership") ? (
                  <DashboardPendingItem
                    href="/admin/membership?status=ending-soon"
                    label="Cards Ending in 60 Days"
                    count={(memberships.data ?? []).filter((membership) => endsWithin(membership, today, 60)).length}
                    icon={CreditCard}
                    tone="info"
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
