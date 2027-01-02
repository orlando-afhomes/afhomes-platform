"use client";

import { useMemo, useState } from "react";
import { BadgeCheck, Clock, TrendingUp } from "lucide-react";
import { useOperation, usePeriodSales, useSalesSummary } from "@/data/business-queries";
import { useIgpRegister } from "@/data/igp-queries";
import { igpSalesReportRows } from "@/modules/igp/rules";
import { confirmedCountInPeriod, confirmedValueInPeriod, mySales, teamSales } from "@/modules/sales/rules";
import type { Sale } from "@/modules/sales/types";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { Money } from "@/shared/components/modern/money";
import { AdminPage, AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import { formatPeso } from "@/shared/lib/money";
import { matchesSearch, optionsFrom } from "@/shared/lib/search";
import { describeFilters, ReportFrame, ReportTable, useReportRange, type ReportColumn, type ReportTotal } from "../components/report-shell";
import { useTierDisplayName } from "../components/use-name";

type SalesRow = { id: string; kind: "VIP" | "IGP"; customer: string; product: string; seller: string; recorded: string; status: string; valueCentavos: number; periodCentavos: number };

const COLUMNS: ReportColumn<SalesRow>[] = [
  { header: "Type", value: (row) => row.kind, screen: false },
  { header: "Customer", value: (row) => row.customer },
  { header: "Product", value: (row) => row.product, screen: false },
  { header: "Seller", value: (row) => row.seller },
  { header: "Recorded", value: (row) => formatDate(row.recorded) },
  { header: "Status", value: (row) => humanize(row.status) },
  { header: "Value", value: (row) => formatPeso(row.valueCentavos) },
  { header: "Period Confirmed", value: (row) => formatPeso(row.periodCentavos), screen: false },
];

/** A seller's report counts their own sales, a team manager's their team. Sales they only referred are listed apart (docs 11, 13). The office counts everything. */
function useReportScope() {
  const { identity } = useDevIdentity();
  const viewAll = useOperation("sales.viewAll");
  const viewTeam = useOperation("sales.viewTeam");
  const memberId = viewAll ? null : identity.memberId;
  const scope = !memberId ? undefined : viewTeam ? "team" as const : "mine" as const;
  return useMemo(() => ({
    scope,
    ownVip: <T extends Sale>(sales: readonly T[]) => !scope ? [...sales] : scope === "team" ? teamSales(sales, memberId) : mySales(sales, memberId),
    ownIgp: (sale: { sellerMemberId: string; genealogy: readonly { memberId: string }[] }) => !scope || sale.sellerMemberId === memberId || (scope === "team" && sale.genealogy.some((entry) => entry.memberId === memberId)),
  }), [scope, memberId]);
}

/**
 * VIP and IGP sales figures. VIP sales count at 25% approved collection; IGP sales use the threshold set
 * when their series number was issued (docs 07, 13, 14). The period figure nets adjustments in the range.
 */
export function useSalesFigures(range: { from: string; to: string }) {
  // IR-4B0E: the VIP sales are added up on the server; the IGP register is read here and added on top.
  const { scope, ownIgp } = useReportScope();
  const sales = useSalesSummary({ from: range.from, to: range.to, ...(scope ? { scope } : {}) }, { enabled: range.from <= range.to });
  const igp = useIgpRegister(true);
  const visibleIgp = useMemo(() => igp.data?.sales ?? [], [igp.data]);
  const igpSales = useMemo(() => visibleIgp.filter(ownIgp), [visibleIgp, ownIgp]);
  const totals = sales.data?.totals ?? { confirmed: 0, pending: 0, overall: 0, confirmedCount: 0, pendingCount: 0 };
  const confirmedInPeriod = (sales.data?.inPeriod ?? 0) + confirmedValueInPeriod(igpSales, range.from, range.to);
  const confirmedIgp = igpSales.filter((item) => item.status === "approved" && item.closedDealDate);
  const pendingIgp = igpSales.filter((item) => item.status === "pending" || (item.status === "approved" && !item.closedDealDate));
  return {
    visibleIgp,
    confirmedInPeriod,
    periodCount: (sales.data?.periodCount ?? 0) + confirmedCountInPeriod(igpSalesReportRows(igpSales), range.from, range.to),
    confirmedValue: totals.confirmed + confirmedIgp.reduce((sum, item) => sum + item.priceCentavos, 0),
    confirmedCount: totals.confirmedCount + confirmedIgp.length,
    pendingValue: totals.pending + pendingIgp.reduce((sum, item) => sum + item.priceCentavos, 0),
    pendingCount: totals.pendingCount + pendingIgp.length,
    loading: sales.isLoading || igp.isLoading,
    error: sales.error ?? igp.error,
  };
}

/** Sales Performance report body without page chrome, for the Reports area tab. */
export function SalesReportPanel() {
  const range = useReportRange();
  const tierName = useTierDisplayName();
  const figures = useSalesFigures(range);
  const periodSales = usePeriodSales(range, { enabled: range.from <= range.to });
  const saleList = useMemo(() => periodSales.data ?? [], [periodSales.data]);
  const { visibleIgp } = figures;
  const { ownVip, ownIgp } = useReportScope();
  const loading = figures.loading || periodSales.isLoading;
  const error = figures.error ?? periodSales.error;
  const allRows = useMemo<(SalesRow & { referred: boolean })[]>(
    () => {
      const own = new Set(ownVip(saleList).map((sale) => sale.id));
      const periodNet = (adjustments: { date: string; amountCentavos: number }[]) => adjustments.filter((item) => item.date >= range.from && item.date <= range.to).reduce((sum, item) => sum + item.amountCentavos, 0);
      return [
      ...saleList.map((sale) => ({ id: sale.id, kind: "VIP" as const, customer: sale.customerName, product: tierName(sale.productCode) ?? "", seller: sale.sellerName ?? "Company", recorded: sale.recordedDate, status: sale.status, valueCentavos: sale.valueCentavos, periodCentavos: periodNet(sale.adjustments), referred: !own.has(sale.id) })),
      ...visibleIgp.map((sale) => ({ id: sale.id, kind: "IGP" as const, customer: sale.buyerName, product: sale.seriesNumber, seller: sale.genealogy[0]?.displayName ?? "", recorded: sale.date, status: sale.status, valueCentavos: sale.priceCentavos, periodCentavos: periodNet(sale.adjustments), referred: !ownIgp(sale) })),
      ];
    },
    [saleList, visibleIgp, ownVip, ownIgp, range.from, range.to, tierName],
  );
  const periodRows = useMemo(() => allRows.filter((row) => row.periodCentavos !== 0 || (row.recorded >= range.from && row.recorded <= range.to)), [allRows, range.from, range.to]);
  const inPeriod = useMemo(() => periodRows.filter((row) => !row.referred), [periodRows]);
  const referred = useMemo(() => periodRows.filter((row) => row.referred), [periodRows]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [kind, setKind] = useState("all");
  const [seller, setSeller] = useState("all");
  const rows = useMemo(() => inPeriod.filter((row) => (status === "all" || row.status === status) && (kind === "all" || row.kind === kind) && (seller === "all" || row.seller === seller) && matchesSearch(search, row.customer, row.product, row.seller)), [inPeriod, status, kind, seller, search]);
  const metadata = describeFilters([
    search.trim() ? `Search "${search.trim()}"` : null,
    kind !== "all" ? `Sale type: ${kind}` : null,
    status !== "all" ? `Status: ${humanize(status)}` : null,
    seller !== "all" ? `Seller: ${seller}` : null,
  ]);
  const totals: ReportTotal[] = [
    { label: "Period Sales", value: formatPeso(figures.confirmedInPeriod), detail: `${figures.periodCount} closed deal(s) in period` },
    { label: "All-Time Confirmed", value: formatPeso(figures.confirmedValue), detail: `${figures.confirmedCount} sale(s)` },
    { label: "Pending", value: formatPeso(figures.pendingValue), detail: `${figures.pendingCount} sale(s)` },
  ];
  return (
    <ReportFrame range={range}>
      <AdminStatGrid columns={3}>
        <AdminStatCard loading={loading} error={error} label="Period Sales" value={<Money value={figures.confirmedInPeriod} />} icon={TrendingUp} tone="brand" description={`${figures.periodCount} closed deal(s) in period`} />
        <AdminStatCard loading={loading} error={error} label="All-Time Confirmed" value={<Money value={figures.confirmedValue} />} icon={BadgeCheck} tone="brand" description={`${figures.confirmedCount} sale(s)`} />
        <AdminStatCard loading={loading} error={error} label="Pending" value={<Money value={figures.pendingValue} />} icon={Clock} tone="warning" description={`${figures.pendingCount} sale(s)`} />
      </AdminStatGrid>
      <ReportTable report="Sales Performance" fileName="sales-performance" range={range} metadata={metadata} columns={COLUMNS} rows={rows} totals={totals} getRowId={(row) => `${row.kind}-${row.id}`} unreadRecordType="sale" getUnreadRecordId={(row) => row.id} getRowTitle={(row) => row.customer} loading={loading} error={error} emptyText="No sales match."
        filters={(exportButton) => <FilterBar search={search} onSearch={setSearch} searchLabel="Search sales" searchPlaceholder="Customer or seller name" filters={[
          { label: "Sale type filter", value: kind, onChange: setKind, options: optionsFrom("All sale types", inPeriod.map((row) => row.kind)) },
          { label: "Sale status filter", value: status, onChange: setStatus, options: optionsFrom("All statuses", inPeriod.map((row) => row.status), humanize) },
          { label: "Seller filter", value: seller, onChange: setSeller, options: optionsFrom("All sellers", inPeriod.map((row) => row.seller)) },
        ]}>{range.dateFields}{exportButton}</FilterBar>} />
      {referred.length > 0 ? <>
        <InfoNote title="Referred by Me">Another seller closed these sales. They are not added to your totals.</InfoNote>
        <ReportTable report="Referred by Me" fileName="referred-sales" range={range} columns={COLUMNS} rows={referred} getRowId={(row) => `${row.kind}-${row.id}`} getRowTitle={(row) => row.customer} loading={loading} error={error} emptyText="No sales match." />
      </> : null}
    </ReportFrame>
  );
}

export function SalesPerformanceReportPage() {
  return (
    <AdminPage anyOf={["reports"]} title="Sales Performance" crumbs={[{ label: "Reports" }, { label: "Sales Performance" }]}>
      <SalesReportPanel />
    </AdminPage>
  );
}
