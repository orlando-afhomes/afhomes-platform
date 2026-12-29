"use client";

import { useCallback, useMemo, useState } from "react";
import { FileSpreadsheet, FileText, UserPlus, Users } from "lucide-react";
import { useOperation } from "@/data/business-queries";
import { useCustomersPage, usePeriodCustomers, useRepositories } from "@/data/queries";
import { AdminPage, AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { DropdownMenuItem } from "@/shared/ui/dropdown-menu";
import type { Customer } from "@/modules/customers/types";
import { customerRecordName } from "@/modules/customers/rules";
import { formatDate } from "@/shared/lib/format-date";
import { humanize } from "@/shared/lib/humanize";
import { matchesSearch, optionsFrom } from "@/shared/lib/search";
import { describeFilters, ReportFrame, ReportTable, useReportRange, type ReportColumn, type ReportTotal } from "../components/report-shell";
import { useFullCustomerExport } from "./customer-export";

const COLUMNS: ReportColumn<Customer>[] = [
  { header: "Customer", value: (customer) => customerRecordName(customer) },
  { header: "Customer Number", value: (customer) => customer.customerNumber ?? "" },
  { header: "Status", value: (customer) => humanize(customer.status) },
  { header: "VIP Plan", value: (customer) => customer.vipPlan ?? "" },
  { header: "Created", value: (customer) => formatDate(customer.createdAt) },
];

/** Customers created in the range (by creation date) and the count of every customer this role can see, both counted by the server (IR-4B0E). */
export function useCustomerGrowthFigures(range: { from: string; to: string }) {
  const valid = range.from <= range.to;
  const customers = useCustomersPage({ limit: 1, page: 1, from: range.from, to: range.to }, { enabled: valid });
  const everyone = useCustomersPage({ limit: 1, page: 1 });
  return { customers, everyone, newCustomers: customers.data?.total ?? 0, allCustomers: everyone.data?.total ?? 0 };
}

/** Customer Growth report body without page chrome, for the Reports area tab. */
export function CustomerGrowthReportPanel() {
  const range = useReportRange();
  const { customers, everyone, newCustomers, allCustomers } = useCustomerGrowthFigures(range);
  // The report's rows are only the customers created in the period.
  const periodRows = usePeriodCustomers(range);
  const inPeriod = useMemo(() => periodRows.data ?? [], [periodRows.data]);
  const repositories = useRepositories();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [plan, setPlan] = useState("all");
  const matchesFilters = useCallback(
    (item: Customer) => (status === "all" || item.status === status) && (plan === "all" || item.vipPlan === plan) && matchesSearch(search, item.displayName, item.customerNumber),
    [status, plan, search],
  );
  const rows = useMemo(() => inPeriod.filter(matchesFilters), [inPeriod, matchesFilters]);
  // The full data export ignores the date range: it is a copy of every customer that matches the other filters,
  // read from the server only when the export is asked for.
  const fullExport = async (format: "xlsx" | "csv") => runFullExport((await repositories.customers.list()).filter(matchesFilters), format);
  const metadata = describeFilters([
    search.trim() ? `Search "${search.trim()}"` : null,
    status !== "all" ? `Status: ${humanize(status)}` : null,
    plan !== "all" ? `VIP plan: ${plan}` : null,
  ]);
  const canFullExport = useOperation("customers.export");
  const { runFullExport, isExporting } = useFullCustomerExport();
  const totals: ReportTotal[] = [
    { label: "New Customers", value: newCustomers.toLocaleString("en-PH") },
    { label: "All Customers", value: allCustomers.toLocaleString("en-PH") },
  ];
  const fullExportItems = canFullExport ? (
    <>
      <p className="tw:px-2 tw:py-1.5 tw:text-xs tw:text-muted-foreground">All fields, import format, up to 5,000 rows. Ignores the date range.</p>
      <DropdownMenuItem className="tw:min-h-11 tw:sm:min-h-8" disabled={isExporting} onClick={() => void fullExport("xlsx")}>
        <FileSpreadsheet aria-hidden /> Full customer data — Excel
      </DropdownMenuItem>
      <DropdownMenuItem className="tw:min-h-11 tw:sm:min-h-8" disabled={isExporting} onClick={() => void fullExport("csv")}>
        <FileText aria-hidden /> Full customer data — CSV
      </DropdownMenuItem>
    </>
  ) : undefined;
  return (
    <ReportFrame range={range}>
      <AdminStatGrid columns={2}>
        <AdminStatCard loading={customers.isLoading} error={customers.error} label="New Customers" value={newCustomers} icon={UserPlus} tone="success" />
        <AdminStatCard loading={everyone.isLoading} error={everyone.error} label="All Customers" value={allCustomers} icon={Users} tone="info" />
      </AdminStatGrid>
      <ReportTable report="Customer Growth" fileName="customer-growth" range={range} metadata={metadata} columns={COLUMNS} rows={rows} totals={totals} getRowId={(row) => row.id} unreadRecordType="customer" loading={periodRows.isLoading} error={periodRows.error} emptyText="No customers match." exportExtraItems={fullExportItems}
        filters={(exportButton) => <FilterBar search={search} onSearch={setSearch} searchLabel="Search customers" searchPlaceholder="Customer name or ID" filters={[
          { label: "Status filter", value: status, onChange: setStatus, options: optionsFrom("All statuses", inPeriod.map((item) => item.status), humanize) },
          { label: "VIP plan filter", value: plan, onChange: setPlan, options: optionsFrom("All VIP plans", inPeriod.map((item) => item.vipPlan)) },
        ]}>{range.dateFields}{exportButton}</FilterBar>} />
    </ReportFrame>
  );
}

export function CustomerGrowthReportPage() {
  return (
    <AdminPage anyOf={["reports"]} title="Customer Growth" crumbs={[{ label: "Reports" }, { label: "Customer Growth" }]}>
      <CustomerGrowthReportPanel />
    </AdminPage>
  );
}
