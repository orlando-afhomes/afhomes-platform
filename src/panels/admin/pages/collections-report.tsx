"use client";

import { useMemo, useState } from "react";
import { BadgeCheck, RotateCcw, Wallet } from "lucide-react";
import { useOperation, usePeriodPayments, useReceiptsSummary } from "@/data/business-queries";
import type { PaymentView } from "@/data/contracts/payment-repository";
import { adjustmentTotalCentavos, paymentCountedDate } from "@/modules/finance/rules";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import { formatPeso } from "@/shared/lib/money";
import { matchesSearch, optionsFrom } from "@/shared/lib/search";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { Money } from "@/shared/components/modern/money";
import { AdminPage, AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { PropertyPayments } from "../components/property-payments";
import { describeFilters, ReportFrame, ReportTable, useReportRange, type ReportColumn, type ReportTotal } from "../components/report-shell";

const collectionColumns = (from: string, to: string): ReportColumn<PaymentView>[] => [
  { header: "Counted Date", value: (payment) => formatDate(paymentCountedDate(payment)) },
  { header: "Receipt Date", value: (payment) => formatDate(payment.paidDate), screen: false },
  { header: "Customer", value: (payment) => payment.customerName },
  { header: "Contract", value: (payment) => payment.contractLabel },
  { header: "Purpose", value: (payment) => humanize(payment.purpose), screen: false },
  { header: "Method", value: (payment) => payment.method },
  { header: "Reference", value: (payment) => payment.referenceNo ?? "", screen: false },
  { header: "Amount", value: (payment) => formatPeso(paymentCountedDate(payment) ? payment.amountCentavos : 0) },
  { header: "Undone or Refunded", value: (payment) => formatPeso(adjustmentTotalCentavos(payment.adjustments.filter((item) => item.date >= from && item.date <= to))), screen: false },
];

/**
 * Verified collections in the range. Collections use the receipt date; receipts from closed months count in
 * the first open month (doc 07). Only roles with `finance.reports.view` may see these figures (`allowed`).
 */
export function useCollectionsFigures(range: { from: string; to: string }) {
  const allowed = useOperation("finance.reports.view");
  // IR-4B0E: the server adds up the period; the report's rows below are only the period's payments.
  const payments = useReceiptsSummary(range, { enabled: allowed && range.from <= range.to });
  const collected = payments.data?.received ?? 0;
  const adjusted = payments.data?.refunded ?? 0;
  return { payments, allowed, collected, adjusted, net: collected - adjusted };
}

/** Collections report body without page chrome, for the Reports area tab. Needs `finance.reports.view`. */
export function CollectionsReportPanel() {
  const range = useReportRange();
  const { payments, allowed, collected, adjusted, net } = useCollectionsFigures(range);
  const periodRows = usePeriodPayments(range, { enabled: allowed && range.from <= range.to });
  const inPeriod = useMemo(() => periodRows.data ?? [], [periodRows.data]);
  const columns = useMemo(() => collectionColumns(range.from, range.to), [range.from, range.to]);
  const [search, setSearch] = useState("");
  const [method, setMethod] = useState("all");
  const [purpose, setPurpose] = useState("all");
  const rows = useMemo(() => inPeriod.filter((payment) => (method === "all" || payment.method === method) && (purpose === "all" || payment.purpose === purpose) && matchesSearch(search, payment.customerName, payment.contractLabel, payment.referenceNo)), [inPeriod, method, purpose, search]);
  const metadata = describeFilters([
    search.trim() ? `Search "${search.trim()}"` : null,
    method !== "all" ? `Payment method: ${method}` : null,
    purpose !== "all" ? `Payment purpose: ${humanize(purpose)}` : null,
  ]);
  const totals: ReportTotal[] = [
    { label: "Confirmed Payments", value: formatPeso(collected) },
    { label: "Refunds and Reversals", value: formatPeso(adjusted) },
    { label: "Total After Refunds", value: formatPeso(net) },
  ];
  if (!allowed) return <InfoNote>Access restricted. Your role may not view Finance collections reports.</InfoNote>;
  return (
    <ReportFrame range={range}>
      <AdminStatGrid columns={3}>
        <AdminStatCard loading={payments.isLoading} error={payments.error} label="Confirmed Payments" value={<Money value={collected} />} icon={BadgeCheck} tone="success" />
        <AdminStatCard loading={payments.isLoading} error={payments.error} label="Refunds and Reversals" value={<Money value={adjusted} />} icon={RotateCcw} tone="danger" />
        <AdminStatCard loading={payments.isLoading} error={payments.error} label="Total After Refunds" value={<Money value={net} />} icon={Wallet} tone="info" />
      </AdminStatGrid>
      <ReportTable report="Collections Report" fileName="collections" range={range} metadata={metadata} columns={columns} rows={rows} totals={totals} getRowId={(row) => row.id} unreadRecordType="payment" getRowTitle={(row) => row.customerName} loading={periodRows.isLoading} error={periodRows.error} emptyText="No collections match."
        filters={(exportButton) => <FilterBar search={search} onSearch={setSearch} searchLabel="Search collections" searchPlaceholder="Customer name or receipt number" filters={[
          { label: "Payment method filter", value: method, onChange: setMethod, options: optionsFrom("All methods", inPeriod.map((payment) => payment.method)) },
          { label: "Payment purpose filter", value: purpose, onChange: setPurpose, options: optionsFrom("All purposes", inPeriod.map((payment) => payment.purpose), humanize) },
        ]}>{range.dateFields}{exportButton}</FilterBar>} />
      <PropertyPayments range={range} />
    </ReportFrame>
  );
}

export function CollectionsReportPage() {
  return (
    <AdminPage anyOf={["reports"]} title="Collections Report" crumbs={[{ label: "Reports" }, { label: "Collections Report" }]}>
      <CollectionsReportPanel />
    </AdminPage>
  );
}
