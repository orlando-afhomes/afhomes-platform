"use client";

import { BadgeCheck, RotateCcw, Wallet } from "lucide-react";
import { usePropertyPayments } from "@/data/business-queries";
import type { PropertyPaymentsReport } from "@/data/contracts/report-repository";
import { AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { Money } from "@/shared/components/modern/money";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import { formatPeso } from "@/shared/lib/money";
import { ReportTable, type ReportColumn } from "./report-shell";

const COLUMNS: ReportColumn<PropertyPaymentsReport["rows"][number]>[] = [
  { header: "Counted Date", value: (row) => formatDate(row.countedDate) },
  { header: "Receipt Date", value: (row) => formatDate(row.paidDate), screen: false },
  { header: "Customer", value: (row) => row.customerName },
  { header: "Property", value: (row) => row.property },
  { header: "Series Number", value: (row) => row.seriesNumber, screen: false },
  { header: "Purpose", value: (row) => humanize(row.purpose), screen: false },
  { header: "Method", value: (row) => row.method, screen: false },
  { header: "Reference", value: (row) => row.referenceNo ?? "", screen: false },
  { header: "Amount", value: (row) => formatPeso(row.amountCentavos) },
  { header: "Undone or Refunded", value: (row) => formatPeso(row.refundedCentavos) },
];

/** Property (IGP) receipts of the same dates. They are never added to the VIP totals above. */
export function PropertyPayments({ range }: { range: { from: string; to: string } }) {
  const report = usePropertyPayments(range, range.from <= range.to);
  const { received = 0, refunded = 0, net = 0, undated = 0, rows = [] } = report.data ?? {};
  const state = { loading: report.isLoading, error: report.error };
  return (
    <section aria-label="Property Payments" className="tw:grid tw:grid-cols-1 tw:gap-4">
      <div>
        <h2 className="tw:m-0 tw:text-lg tw:font-semibold">Property Payments</h2>
        <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">Approved receipts of property sales (IGP). These are separate from the VIP payments above.</p>
      </div>
      <AdminStatGrid columns={3}>
        <AdminStatCard {...state} label="Property Payments Received" value={<Money value={received} />} icon={BadgeCheck} tone="success" />
        <AdminStatCard {...state} label="Property Refunds" value={<Money value={refunded} />} icon={RotateCcw} tone="danger" />
        <AdminStatCard {...state} label="Property Total After Refunds" value={<Money value={net} />} icon={Wallet} tone="info" />
      </AdminStatGrid>
      {undated > 0 ? <InfoNote tone="warning">{`${undated} approved property receipt${undated === 1 ? " has" : "s have"} no accounting date and ${undated === 1 ? "is" : "are"} not counted here. Ask an Administrator to check ${undated === 1 ? "it" : "them"}.`}</InfoNote> : null}
      <ReportTable report="Property Payments" fileName="property-payments" range={range} columns={COLUMNS} rows={rows} getRowId={(row) => row.id} getRowTitle={(row) => row.customerName} {...state} emptyText="No property payments in these dates."
        filters={(exportButton) => <div className="tw:flex tw:justify-end">{exportButton}</div>}
        totals={[{ label: "Property Payments Received", value: formatPeso(received) }, { label: "Property Refunds", value: formatPeso(refunded) }, { label: "Property Total After Refunds", value: formatPeso(net) }]} />
    </section>
  );
}
