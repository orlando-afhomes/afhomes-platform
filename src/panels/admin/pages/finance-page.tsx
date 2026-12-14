"use client";

import { useUnreadRows } from "../notifications/record-read";

import { useDeferredValue, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BadgeCheck, Hourglass, Scale, Undo2 } from "lucide-react";
import { usePaymentsPage, useReceiptsSummary, useUnmatchedReceipts } from "@/data/business-queries";
import type { PaymentView, UnmatchedReceiptView } from "@/data/contracts/payment-repository";
import { DataTable, TABLE_PAGE_SIZE, type ColumnDef } from "@/shared/components/modern/data-table";
import { AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { BizBadge } from "@/shared/components/business/biz-badge";
import { Money } from "@/shared/components/modern/money";
import { QueryState } from "@/shared/components/modern/query-state";
import { formatDate } from "@/shared/lib/format-date";
import { usePaymentActions, useUnmatchedReceiptActions } from "../components/payment-actions";
import { PurgeBulkButton, usePurgeSelection } from "../components/purge-button";
import { addMonthsToDate, manilaToday } from "@/shared/lib/dates";
import { StandardDateField } from "@/shared/forms/modern";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { Button } from "@/shared/ui/button";
import { matchesSearch } from "@/shared/lib/search";

const SHOW_OPTIONS = [
  { value: "all", label: "All" },
  { value: "waiting", label: "Waiting" },
  { value: "exceptions", label: "Exceptions" },
];

/** Payment columns for the Receipts tab. */
export function usePaymentColumns() {
  return useMemo<ColumnDef<PaymentView, unknown>[]>(
    () => [
      { id: "customer", header: "Customer", cell: ({ row }) => <span className="tw:font-semibold">{row.original.customerName}</span> },
      {
        id: "amount",
        header: "Amount",
        cell: ({ row }) => (
          <span className="tw:flex tw:flex-col">
            <Money value={row.original.amountCentavos} />
            {row.original.purpose === "credit_transfer" ? <span className="tw:text-xs tw:text-muted-foreground">Internal transfer</span> : null}
          </span>
        ),
      },
      { id: "method", header: "Method", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row }) => row.original.method },
      { id: "date", header: "Date", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => formatDate(row.original.paidDate) },
      { id: "status", header: "Status", cell: ({ row }) => <BizBadge status={row.original.status} /> },
    ],
    [],
  );
}

/** Unmatched-receipt columns for the Exceptions tab (F6.5). The reason is the intake note, not a decision. */
function useUnmatchedColumns() {
  return useMemo<ColumnDef<UnmatchedReceiptView, unknown>[]>(
    () => [
      { id: "reference", header: "OR / Reference", cell: ({ row }) => <span className="tw:font-semibold">{row.original.orNumber}</span> },
      { id: "amount", header: "Amount", cell: ({ row }) => <Money value={row.original.amountCentavos} /> },
      { id: "method", header: "Method", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row }) => row.original.method },
      { id: "date", header: "Date", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => formatDate(row.original.paidDate) },
      { id: "reason", header: "Why No Match", cell: ({ row }) => row.original.reason },
    ],
    [],
  );
}

export function FinanceVerificationPanel() {
  const requested = useSearchParams().get("show");
  const initialShow = SHOW_OPTIONS.find((option) => option.value === requested)?.value ?? "all";
  return <ReceiptsPanel key={initialShow} initialShow={initialShow} />;
}

/** Receipts tab of the Finance area (waiting, exceptions, or every receipt). The area page gates it on [finance, sales] + finance.verify. */
function ReceiptsPanel({ initialShow }: { initialShow: string }) {
  const isPaymentUnread = useUnreadRows("payment");
  const isUnmatchedUnread = useUnreadRows("unmatched-receipt");
  const paymentActions = usePaymentActions();
  const unmatched = useUnmatchedReceipts();
  const unmatchedActions = useUnmatchedReceiptActions();
  const columns = usePaymentColumns();
  const unmatchedColumns = useUnmatchedColumns();
  const today = manilaToday();
  const [show, setShow] = useState(initialShow);
  const [from, setFrom] = useState(addMonthsToDate(today, -1) ?? today);
  const [to, setTo] = useState(today);
  const openUnmatched = useMemo(() => (unmatched.data ?? []).filter((item) => item.status === "unmatched"), [unmatched.data]);
  // IR-4B0E: the server searches, filters (all, waiting, exceptions), orders and pages the receipts, and adds up the cards.
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const canSelectRows = usePurgeSelection();
  const term = useDeferredValue(search.trim());
  const payments = usePaymentsPage({ limit: TABLE_PAGE_SIZE, page, q: term || undefined, status: show === "all" ? undefined : show });
  const summary = useReceiptsSummary({ from, to });
  const visible = useMemo(() => payments.data?.items ?? [], [payments.data]);
  const receivedInPeriod = summary.data?.received ?? 0;
  const refundedInPeriod = summary.data?.refunded ?? 0;
  const visibleUnmatched = useMemo(() => openUnmatched.filter((item) => matchesSearch(search, item.orNumber, item.reason, item.submitterName)), [openUnmatched, search]);

  return (
    <>
      {paymentActions.dialogs}
      {unmatchedActions.dialogs}
      <AdminStatGrid>
        {show === "all" ? (
          <>
            <AdminStatCard loading={summary.isLoading} error={summary.error} label="Customer Payments" description="Verified customer receipts in the period" value={<Money value={receivedInPeriod} />} icon={BadgeCheck} tone="success" />
            <AdminStatCard loading={summary.isLoading} error={summary.error} label="Refunds and Reversals" description="Money returned to customers" value={<Money value={refundedInPeriod} />} icon={Undo2} tone="danger" />
            <AdminStatCard loading={summary.isLoading} error={summary.error} label="Net Received" description="Customer cash only; transfers between contracts are excluded" value={<Money value={receivedInPeriod - refundedInPeriod} />} icon={Scale} tone="info" />
          </>
        ) : (
          <AdminStatCard loading={summary.isLoading} error={summary.error} label="Awaiting Verification" value={summary.data?.awaiting ?? 0} icon={Hourglass} tone="warning" />
        )}
      </AdminStatGrid>
      <FilterBar search={search} onSearch={(value) => { setSearch(value); setPage(1); setSelected(new Set()); }} searchLabel="Search receipts" filters={[{ label: "Show", value: show, onChange: (value) => { setShow(value); setPage(1); setSelected(new Set()); }, options: SHOW_OPTIONS }]}>
        {show === "all" ? (
          <>
            <StandardDateField label="Period from" value={from} onChange={setFrom} className="tw:md:w-56" />
            <StandardDateField label="Period to" value={to} onChange={setTo} className="tw:md:w-56" />
          </>
        ) : null}
      </FilterBar>
      <div className="tw:flex tw:justify-end">
        <PurgeBulkButton type="receipt" ids={[...selected]} onDone={() => setSelected(new Set())} />
      </div>
      <QueryState
        isLoading={payments.isLoading || unmatched.isLoading}
        error={payments.error ?? unmatched.error}
        onRetry={() => {
          void payments.refetch();
          void unmatched.refetch();
        }}
      >
        <DataTable isRowUnread={isPaymentUnread} data={visible} columns={columns} getRowId={(row) => row.id} selection={canSelectRows ? { selected, onChange: setSelected } : undefined} emptyText={term !== "" ? "No receipts match the search." : show === "all" ? "No payments yet." : show === "exceptions" ? "No receipt exceptions need review." : "Nothing is waiting for verification."} caption={show === "all" ? "All payments" : show === "exceptions" ? "Receipt exceptions" : "Verification queue"} loading={payments.isPlaceholderData} serverPagination={{ page, pageSize: TABLE_PAGE_SIZE, total: payments.data?.total ?? 0, onPageChange: setPage }} rowActions={paymentActions.rowActions} onRowOpen={paymentActions.open} getRowLabel={(row) => `Open payment from ${row.customerName}`} />
        {show === "exceptions" ? (
          <section aria-label="Unmatched receipts" className="tw:mt-6">
            <div className="tw:mb-3 tw:flex tw:items-center tw:justify-between tw:gap-3">
              <h2 className="tw:text-lg tw:font-semibold">Unmatched Receipts</h2>
              {unmatchedActions.canRecord ? <Button type="button" variant="outline" onClick={unmatchedActions.openIntake}>Add Receipt</Button> : null}
            </div>
            <DataTable isRowUnread={isUnmatchedUnread} onRowOpen={unmatchedActions.open} data={visibleUnmatched} columns={unmatchedColumns} getRowId={(row) => row.id} emptyText={openUnmatched.length > 0 ? "No unmatched receipts match the search." : "No unmatched receipts waiting for Finance review."} caption="Unmatched receipts" rowActions={unmatchedActions.rowActions} getRowLabel={(row) => `Unmatched receipt ${row.orNumber}`} />
          </section>
        ) : null}
      </QueryState>
    </>
  );
}
