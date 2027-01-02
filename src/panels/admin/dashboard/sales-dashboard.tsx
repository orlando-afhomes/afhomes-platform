"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, ChartColumn, Coins, FilePenLine, Hourglass, Layers, UserPen, UserPlus, UsersRound } from "lucide-react";
import { useEffectiveModuleIds, useMemberAccreditations, useMembers, useRepositories } from "@/data/queries";
import { useDashboardOverview, useOperation, useVipProducts } from "@/data/business-queries";
import { useIgpRegister } from "@/data/igp-queries";
import { getCurrentAccreditationRecord, renewalReminder } from "@/modules/accreditation/eligibility";
import { manilaToday } from "@/shared/lib/dates";
import { igpSalesReportRows } from "@/modules/igp/rules";
import type { DevIdentity } from "@/modules/identity/types";
import { confirmedCountInPeriod, confirmedValueInPeriod } from "@/modules/sales/rules";
import { previousPeriod } from "@/modules/reports/kpi-comparison";
import type { SalesFigures } from "@/data/contracts/summary-repository";
import { Money } from "@/shared/components/modern/money";
import { DashboardActivityList } from "@/shared/components/dashboard/activity-list";
import { DashboardDateFilter, useDashboardRange } from "@/shared/components/dashboard/date-filter";
import { DashboardDistributionChart } from "@/shared/components/dashboard/distribution-chart";
import { DashboardKpiCard, DashboardKpiGrid } from "@/shared/components/dashboard/dashboard-kpi";
import { DashboardHeader, DashboardSplit } from "@/shared/components/dashboard/dashboard-layout";
import { DashboardPendingActions, DashboardPendingItem } from "@/shared/components/dashboard/pending-actions";
import { DashboardTrendChart, type TrendSeries } from "@/shared/components/dashboard/trend-chart";
import { InfoNote } from "@/shared/components/modern/detail-list";
import {
  dailyConfirmedSales,
  dateSpan,
  tierDistributionFromCounts,
  type DashboardActivityItem,
} from "../dashboard-metrics";
import { CURRENT_SCOPE, SERIES_COLORS, periodScope, periodTrend, tierRows, toActivityEntries } from "./dashboard-presentation";
import { SalesTeamOverview } from "./sales-overview";
import { useDashboardActivity } from "./activity-feed";

const isSalesActivity = (item: DashboardActivityItem) => item.kind === "customer" || item.kind === "contract" || item.kind === "sale";

type IgpReportRow = ReturnType<typeof igpSalesReportRows>[number];

const ZERO_FIGURES = { daily: [] as number[], value: { current: 0, previous: 0 }, count: { current: 0, previous: 0 }, snapshot: { confirmed: 0, pending: 0, overall: 0 } };

/**
 * The server's figures for one set of sales plus the same figures over the IGP sales this page reads itself. Every figure adds up
 * (sales and IGP sales are distinct records), so the sum equals the figure over both lists together.
 */
function combineSales(server: SalesFigures | undefined, igp: ReadonlyArray<IgpReportRow>, dates: readonly string[], from: string, to: string) {
  const base = server ?? { ...ZERO_FIGURES, daily: dates.map(() => 0) };
  const igpDaily = dailyConfirmedSales(igp, dates);
  const previous = previousPeriod(from, to);
  const igpSnapshot = { confirmed: igp.filter((item) => item.status === "confirmed").length, pending: igp.filter((item) => item.status === "pending").length };
  return {
    daily: base.daily.map((value, index) => value + (igpDaily[index] ?? 0)),
    value: { current: base.value.current + confirmedValueInPeriod(igp, from, to), previous: base.value.previous + (previous ? confirmedValueInPeriod(igp, previous.from, previous.to) : 0) },
    count: { current: base.count.current + confirmedCountInPeriod(igp, from, to), previous: base.count.previous + (previous ? confirmedCountInPeriod(igp, previous.from, previous.to) : 0) },
    snapshot: {
      confirmed: base.snapshot.confirmed + igpSnapshot.confirmed,
      pending: base.snapshot.pending + igpSnapshot.pending,
      overall: base.snapshot.overall + igpSnapshot.confirmed + igpSnapshot.pending,
    },
  };
}

/**
 * Sales Network overview for SVD, SSM, SM and OST. Repositories already scope
 * every list to the member's recording-time team; managers additionally get
 * team figures, while an OST sees only their own sales.
 */
export function SalesDashboard({ identity }: { identity: DevIdentity }) {
  const granted = useEffectiveModuleIds();
  const range = useDashboardRange();
  const isManager = useOperation("sales.viewTeam");
  const canPrepareContracts = useOperation("contracts.prepare");
  const canManageCustomers = useOperation("customers.draft");

  const canSeeSales = granted.has("sales");
  const canSeeCustomers = granted.has("customers");
  const canSeeNetwork = granted.has("sales-network");

  // IR-4B0E: customers, contracts and sales are added up on the server; IGP sales, members and uplines are read here.
  const overview = useDashboardOverview(range);
  const data = overview.data;
  const igp = useIgpRegister(canSeeSales);
  const products = useVipProducts();
  const members = useMembers();
  const repositories = useRepositories();
  const uplines = useQuery({
    queryKey: ["uplines", identity.id],
    queryFn: () => repositories.members.listUplineSummaries(),
  });

  const memberId = identity.memberId;
  const ownAccreditations = useMemberAccreditations(memberId ?? "");
  const igpRows = useMemo(() => igpSalesReportRows(igp.data?.sales ?? []), [igp.data]);
  const igpMine = useMemo(() => igpRows.filter((item) => item.sellerMemberId === memberId), [igpRows, memberId]);
  const igpTeam = useMemo(() => (isManager ? igpRows.filter((item) => item.team.some((entry) => entry.memberId === memberId)) : igpMine), [isManager, igpRows, memberId, igpMine]);
  const { from, to, valid } = range;
  const dates = useMemo(() => (valid ? dateSpan(from, to) : []), [valid, from, to]);
  const mine = useMemo(() => combineSales(data?.sales.mine, igpMine, dates, from, to), [data, igpMine, dates, from, to]);
  const team = useMemo(() => combineSales(data?.sales.team, igpTeam, dates, from, to), [data, igpTeam, dates, from, to]);
  const counts = team.snapshot;
  const series = useMemo(() => {
    const list: TrendSeries[] = [
      { key: "mine", label: "My Sales", color: SERIES_COLORS.primary, values: mine.daily, emptyText: "You have no confirmed sales in this period." },
    ];
    if (isManager) {
      list.push({ key: "team", label: "Team Sales", color: SERIES_COLORS.secondary, values: team.daily, emptyText: "Your team has no confirmed sales in this period." });
    }
    return list;
  }, [mine, team, isManager]);
  const trends = useMemo(() => {
    const period = { from, to, valid };
    const pick = (figures: { current: number; previous: number }) => (start: string, end: string) => (start === from && end === to ? figures.current : figures.previous);
    return {
      mine: periodTrend(period, pick(mine.value)),
      team: periodTrend(period, pick(team.value)),
      count: periodTrend(period, pick(team.count)),
    };
  }, [from, to, valid, mine, team]);
  const tiers = useMemo(() => tierRows(tierDistributionFromCounts(data?.sales.team.confirmedTierCounts ?? {}, products.data).rows), [data, products.data]);
  const feed = useDashboardActivity(isSalesActivity);
  const activity = useMemo(() => toActivityEntries(feed.items), [feed.items]);
  const contributions = useMemo(() => (isManager && valid ? data?.sales.contributions ?? [] : []), [isManager, valid, data]);
  const currentMember = (members.data ?? []).find((member) => member.id === memberId) ?? null;
  // Only the member's own records wait on them; downline records are visible but not theirs to correct.
  const ownReturned = data?.contracts.ownReturned ?? 0;
  const ownDrafts = data?.customers?.ownDrafts ?? 0;

  const scopeNoun = isManager ? "team" : "own";
  const showReturned = canSeeSales && canPrepareContracts;
  const showDrafts = canSeeCustomers && canManageCustomers;

  return (
    <>
      <DashboardHeader
        title="Sales Overview"
        actions={canSeeSales ? <DashboardDateFilter range={range} /> : undefined}
      />

      <div className="tw:mt-6 tw:flex tw:flex-col tw:gap-6">
        {canSeeSales ? (
          <DashboardKpiGrid columns={4}>
            <DashboardKpiCard
              label="My Confirmed Sales Value"
              value={valid ? <Money value={mine.value.current} /> : "—"}
              icon={Coins}
              tone="brand"
              scope={periodScope(range)}
              trend={trends.mine}
              loading={overview.isLoading}
              error={overview.error}
            />
            {isManager ? (
              <DashboardKpiCard
                label="Team Confirmed Sales Value"
                value={valid ? <Money value={team.value.current} /> : "—"}
                icon={UsersRound}
                tone="info"
                scope={periodScope(range)}
                trend={trends.team}
                description="Your own plus authorized downline, each sale once"
                loading={overview.isLoading}
                error={overview.error}
              />
            ) : (
              <DashboardKpiCard
                label="My Customers"
                value={canSeeCustomers ? (data?.customers?.total ?? 0).toLocaleString() : "—"}
                icon={UserPlus}
                tone="info"
                scope={CURRENT_SCOPE}
                loading={overview.isLoading}
                error={overview.error}
              />
            )}
            <DashboardKpiCard
              label="Confirmed Sales"
              value={valid ? team.count.current.toLocaleString() : "—"}
              icon={BadgeCheck}
              tone="violet"
              scope={periodScope(range)}
              trend={trends.count}
              description={`Distinct ${scopeNoun} sales`}
              loading={overview.isLoading}
              error={overview.error}
            />
            <DashboardKpiCard
              label="Pending Sales"
              value={counts.pending.toLocaleString()}
              icon={Hourglass}
              tone="accent"
              scope={CURRENT_SCOPE}
              description={`Awaiting confirmation; ${counts.overall.toLocaleString()} recorded in total`}
              loading={overview.isLoading}
              error={overview.error}
            />
          </DashboardKpiGrid>
        ) : (
          <InfoNote title="No Sales Metrics">Sales figures are not available for this account.</InfoNote>
        )}

        {canSeeSales ? (
          <DashboardSplit
            primary={
              <DashboardTrendChart
                title="Sales Performance"
                description={
                  isManager
                    ? "Confirmed sales value by counted receipt date. Team sales include your own."
                    : "Your confirmed sales value by Finance confirmation date."
                }
                icon={ChartColumn}
                dates={dates}
                series={series}
                loading={overview.isLoading}
                error={overview.error}
                invalidRange={!valid}
                emptyText="No confirmed sales in this period."
              />
            }
            secondary={
              <DashboardDistributionChart
                title="Sales by VIP Product"
                description={`Currently confirmed ${scopeNoun} sales (current).`}
                icon={Layers}
                rows={tiers}
                unit={["sale", "sales"]}
                loading={overview.isLoading}
                error={overview.error}
                emptyText="No confirmed sales yet."
              />
            }
          />
        ) : null}

        <DashboardSplit
          at="lg"
          ratio="1-1"
          primary={
            <DashboardActivityList
              description="Latest customer, contract, and sale updates in your scope"
              items={activity}
              loading={feed.isLoading}
              error={feed.error}
              emptyText="No recent sales activity."
              viewAllHref={canSeeSales ? "/admin/sales" : undefined}
            />
          }
          secondary={
            showReturned || showDrafts ? (
              <DashboardPendingActions title="Needs Your Attention">
                {showReturned ? (
                  <DashboardPendingItem
                    href="/admin/sales?tab=contracts"
                    label="My Returned Contracts"
                    count={ownReturned}
                    icon={FilePenLine}
                    tone="accent"
                    loading={overview.isLoading}
                    error={overview.error}
                  />
                ) : null}
                {showDrafts ? (
                  <DashboardPendingItem
                    href="/admin/customers"
                    label="My Customer Drafts"
                    count={ownDrafts}
                    icon={UserPen}
                    tone="info"
                    loading={overview.isLoading}
                    error={overview.error}
                  />
                ) : null}
              </DashboardPendingActions>
            ) : undefined
          }
        />

        {canSeeNetwork ? (
          <SalesTeamOverview
            currentMember={currentMember}
            members={members.data ?? []}
            uplines={uplines.data ?? []}
            contributions={contributions}
            showTeam={isManager}
            periodLabel={periodScope(range).toLowerCase()}
            loading={members.isLoading || uplines.isLoading}
            error={members.error ?? uplines.error}
            accreditation={{ validUntil: getCurrentAccreditationRecord(ownAccreditations.data ?? [])?.expiryDate ?? null, reminder: renewalReminder(ownAccreditations.data, manilaToday()) }}
            links={{ members: granted.has("sales-network-members"), genealogy: granted.has("sales-network-genealogy") }}
          />
        ) : null}
      </div>
    </>
  );
}
