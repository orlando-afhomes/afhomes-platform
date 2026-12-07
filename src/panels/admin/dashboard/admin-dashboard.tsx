"use client";

import { useMemo } from "react";
import { ChartColumn, ClipboardCheck, Coins, FileText, Layers, ListChecks, UserPlus, Users, Wallet } from "lucide-react";
import { useEffectiveModuleIds, useMembers } from "@/data/queries";
import { useDashboardOverview, useMemberships, useOperation, useVipProducts } from "@/data/business-queries";
import { useIgpRegister } from "@/data/igp-queries";
import { confirmedValueInPeriod } from "@/modules/sales/rules";
import { Money } from "@/shared/components/modern/money";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { DashboardActivityList } from "@/shared/components/dashboard/dashboard-activity-list";
import { compactPeso } from "@/shared/components/dashboard/dashboard-chart-model";
import { DashboardDateFilter, useDashboardRange } from "@/shared/components/dashboard/dashboard-date-filter";
import { DashboardDistributionChart } from "@/shared/components/dashboard/dashboard-distribution-chart";
import { DashboardKpiCard, DashboardKpiGrid } from "@/shared/components/dashboard/dashboard-kpi";
import { DashboardHeader, DashboardSplit } from "@/shared/components/dashboard/dashboard-layout";
import { DashboardPendingActions, DashboardPendingItem } from "@/shared/components/dashboard/dashboard-pending-actions";
import { DashboardTrendChart, type TrendSeries } from "@/shared/components/dashboard/dashboard-trend-chart";
import { getRoleDisplayLabel } from "../role-label";
import {
  buildActivityFeed,
  countPendingMembershipActivations,
  countVisibleMembers,
  dailyConfirmedSales,
  dateSpan,
  mergeActivity,
  tierDistributionFromCounts,
} from "../dashboard-metrics";
import { CURRENT_SCOPE, SERIES_COLORS, periodScope, periodTrend, tierRows, toActivityEntries } from "./dashboard-presentation";

/** Super Administrator and Administrator overview. Each widget checks its own grant. */
export function AdminDashboard({ roles }: { roles: string[] }) {
  const granted = useEffectiveModuleIds();
  const range = useDashboardRange();
  const canReadAudit = useOperation("audit.read");
  const canApproveContracts = useOperation("contracts.approve");
  const canViewCollections = useOperation("finance.reports.view");
  const canActivate = useOperation("membership.activate");
  const canVerifyPayments = useOperation("finance.verify");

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
  const activity = useMemo(
    () =>
      toActivityEntries(
        mergeActivity([canSeeCustomers ? data?.customers?.activity ?? [] : [], data?.contracts.activity ?? [], data?.payments.activity ?? [], buildActivityFeed({ memberships: memberships.data }, 3)], 3),
        products.data,
      ),
    [canSeeCustomers, data, memberships.data, products.data],
  );

  const kpiCount = [canSeeCustomers, canSeeMembers, canReview, canSeeSales].filter(Boolean).length;
  const hasQueues = canReview || canSeePaymentQueue || canSeeActivation;
  const chartLoading = overview.isLoading;
  const chartError = overview.error;

  return (
    <>
      <DashboardHeader
        title={`Welcome Back, ${getRoleDisplayLabel(roles)}`}
        actions={series.length > 0 ? <DashboardDateFilter range={range} /> : undefined}
      />

      <div className="tw:mt-6 tw:flex tw:flex-col tw:gap-6">
        {kpiCount > 0 ? (
          <DashboardKpiGrid columns={kpiCount}>
            {canSeeMembers ? (
              <DashboardKpiCard
                label="Sales network members"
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
                label="Contracts requiring review"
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
                label="Confirmed sales value"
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
                loading={overview.isLoading || memberships.isLoading}
                error={overview.error ?? memberships.error}
                emptyText="No recent activity is visible for your role."
                viewAllHref={canReadAudit && granted.has("audit-logs") ? "/admin/audit-logs" : undefined}
              />
            ) : undefined
          }
          secondary={
            hasQueues ? (
              <DashboardPendingActions>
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
                {canSeeActivation ? (
                  <DashboardPendingItem
                    href="/admin/membership?tab=activation"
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
