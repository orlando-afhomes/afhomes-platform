"use client";

import { useMemo, useState } from "react";
import { useCommissions } from "@/data/business-queries";
import { Money } from "@/shared/components/modern/money";
import { AdminPage, AdminStatGrid, AdminStatCard } from "@/shared/components/admin";
import { BadgeCheck, Banknote, Clock } from "lucide-react";
import type { CommissionView } from "@/data/contracts/commission-repository";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { parseManilaDateOnly } from "@/shared/lib/dates";
import { formatDate } from "@/shared/lib/format-date";
import { commissionRoleLabel, commissionStatusLabel } from "@/modules/commissions/types";
import { commissionPaidDate } from "@/modules/reports/commission-movement";
import { formatBasisPoints, formatPeso } from "@/shared/lib/money";
import { matchesSearch, optionsFrom } from "@/shared/lib/search";
import { useCommissionGraphs } from "../components/commission-graphs";
import { useAdminAreaTabAccess } from "../use-navigation";
import { describeFilters, ReportFrame, ReportTable, useReportRange, type ReportColumn, type ReportTotal } from "../components/report-shell";

function formatEffectiveDate(date: string): string {
  if (!parseManilaDateOnly(date)) return date;
  const [year, month, day] = date.split("-");
  return `${month}/${day}/${year}`;
}

/** The schedule period when one applies; otherwise why there is none, with the verified issue date. */
export function ratePeriodText({ rateEffectivePeriod, rateSource, rateAdjusted, rateIssuedOn }: CommissionView): string {
  if (rateEffectivePeriod) {
    const { from, until } = rateEffectivePeriod;
    if (until === undefined) return `From ${formatEffectiveDate(from)}`;
    return `${formatEffectiveDate(from)} to ${until === null ? "No end date" : formatEffectiveDate(until)}`;
  }
  const issued = rateIssuedOn ? `Issued on ${formatEffectiveDate(rateIssuedOn)}` : null;
  const reason = rateSource === "override" ? "Seller override" : rateSource === "adjusted" || rateAdjusted ? "Adjusted rate" : null;
  return [reason, issued].filter(Boolean).join(" · ") || "No date recorded";
}

const COLUMNS: ReportColumn<CommissionView>[] = [
  { header: "Recipient", value: (item) => item.recipientName },
  { header: "Role", value: (item) => (item.role ? commissionRoleLabel(item.role) : ""), screen: false },
  { header: "Rate", value: (item) => `${formatBasisPoints(item.percentBp)}${item.rateSource === "override" ? " (Override)" : ""}`, render: (item) => <span className="tw:flex tw:flex-col"><span>{formatBasisPoints(item.percentBp)}{item.rateSource === "override" ? " (Override)" : ""}</span><span className="tw:text-xs tw:text-muted-foreground">{item.role ?? ""}</span></span> },
  { header: "Rate Effective Period", value: ratePeriodText },
  { header: "Number issued on", value: (item) => (item.rateIssuedOn ? formatDate(item.rateIssuedOn) : ""), screen: false },
  { header: "Customer", value: (item) => item.customerName },
  { header: "Product", value: (item) => item.product ?? "", screen: false },
  { header: "Amount", value: (item) => formatPeso(item.amountCentavos) },
  { header: "Qualified on", value: (item) => formatDate(item.releaseDate), screen: false },
  { header: "Status", value: (item) => `${commissionStatusLabel(item.status)}${item.releaseDate ? ` · ${formatDate(item.releaseDate)}` : ""}`, render: (item) => <span className="tw:flex tw:flex-col"><span>{commissionStatusLabel(item.status)}</span><span className="tw:text-xs tw:text-muted-foreground">{formatDate(item.releaseDate)}</span></span> },
  { header: "Approved", value: (item) => formatDate(item.approvedAt), screen: false },
  { header: "Paid", value: (item) => (item.payout?.confirmedAt ? formatDate(item.payout.countedDate ?? item.payout.payoutDate) : ""), screen: false },
];

/** Commission figures: approvals by approval date and confirmed payouts by disbursement date. Approved is not Paid. */
export function useCommissionFigures(range: { inRange: (date: string | null | undefined) => boolean }) {
  const commissions = useCommissions();
  const commissionList = useMemo(() => commissions.data ?? [], [commissions.data]);
  const approvedInPeriod = commissionList.filter((item) => range.inRange(item.approvedAt)).reduce((sum, item) => sum + item.amountCentavos, 0);
  const paidInPeriod = commissionList.filter((item) => range.inRange(commissionPaidDate(item))).reduce((sum, item) => sum + item.amountCentavos, 0);
  const approvedUnpaid = commissionList.filter((item) => item.status === "approved").reduce((sum, item) => sum + item.amountCentavos, 0);
  return { commissions, commissionList, approvedInPeriod, paidInPeriod, approvedUnpaid };
}

/** Commission report body without page chrome, for the Reports area tab. */
export function CommissionReportPanel() {
  const range = useReportRange();
  // Graphs are for management, the same people who see the Teams tab.
  const showGraphs = useAdminAreaTabAccess("reports").teams;
  const graphs = useCommissionGraphs(showGraphs);
  const { commissions, commissionList, approvedInPeriod, paidInPeriod, approvedUnpaid } = useCommissionFigures(range);
  const inPeriod = useMemo(() => commissionList.filter((item) => range.inRange(item.releaseDate) || range.inRange(item.approvedAt) || range.inRange(commissionPaidDate(item))), [commissionList, range]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [role, setRole] = useState("all");
  const rows = useMemo(() => inPeriod.filter((item) => (status === "all" || item.status === status) && (role === "all" || item.role === role) && matchesSearch(search, item.recipientName, item.customerName)), [inPeriod, status, role, search]);
  const metadata = describeFilters([
    search.trim() ? `Search "${search.trim()}"` : null,
    status !== "all" ? `Status: ${commissionStatusLabel(status)}` : null,
    role !== "all" ? `Role: ${commissionRoleLabel(role)}` : null,
  ]);
  const releasedInPeriod = commissionList.filter((item) => range.inRange(item.releaseDate)).reduce((sum, item) => sum + item.amountCentavos, 0);
  const totals: ReportTotal[] = [
    { label: "Qualified", value: formatPeso(releasedInPeriod), detail: "By qualification date" },
    { label: "Approved", value: formatPeso(approvedInPeriod) },
    { label: "Paid", value: formatPeso(paidInPeriod) },
    { label: "Approved, Unpaid", value: formatPeso(approvedUnpaid) },
  ];
  return (
    <ReportFrame range={range}>
      <AdminStatGrid columns={3}>
        <AdminStatCard loading={commissions.isLoading} error={commissions.error} label="Approved" value={<Money value={approvedInPeriod} />} icon={BadgeCheck} tone="brand" />
        <AdminStatCard loading={commissions.isLoading} error={commissions.error} label="Paid" value={<Money value={paidInPeriod} />} icon={Banknote} tone="success" />
        <AdminStatCard loading={commissions.isLoading} error={commissions.error} label="Approved, Unpaid" value={<Money value={approvedUnpaid} />} icon={Clock} tone="accent" />
      </AdminStatGrid>
      {showGraphs ? graphs.section : null}
      <ReportTable graphs={graphs.printable} report="Commission Report" fileName="commissions" range={range} metadata={metadata} columns={COLUMNS} rows={rows} totals={totals} getRowId={(row) => row.id} unreadRecordType="commission" loading={commissions.isLoading} error={commissions.error} emptyText="No commissions match."
        filters={(exportButton) => <FilterBar search={search} onSearch={setSearch} searchLabel="Search commissions" searchPlaceholder="Seller or customer name" filters={[
          { label: "Commission status filter", value: status, onChange: setStatus, options: optionsFrom("All statuses", inPeriod.map((item) => item.status), commissionStatusLabel) },
          { label: "Commission role filter", value: role, onChange: setRole, options: optionsFrom("All roles", inPeriod.map((item) => item.role), commissionRoleLabel) },
        ]}>{range.dateFields}{exportButton}</FilterBar>} />
    </ReportFrame>
  );
}

export function CommissionReportPage() {
  return (
    <AdminPage anyOf={["reports"]} title="Commission Report" crumbs={[{ label: "Reports" }, { label: "Commission Report" }]}>
      <CommissionReportPanel />
    </AdminPage>
  );
}
