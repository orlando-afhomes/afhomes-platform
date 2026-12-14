"use client";

import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";

import { useDeferredValue, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FileText, Wallet } from "lucide-react";
import { RowActionsMenu } from "@/shared/components/modern/row-menu";
import { useCollectionsPage } from "@/data/business-queries";
import { useTierDisplayName } from "../components/use-name";
import type { CollectionRow } from "@/data/contracts/summary-repository";
import type { CollectionState } from "@/modules/finance/rules";
import { DataTable, TABLE_PAGE_SIZE, type ColumnDef } from "@/shared/components/modern/data-table";
import { AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { BizBadge } from "@/shared/components/business/biz-badge";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { Money } from "@/shared/components/modern/money";
import { QueryState } from "@/shared/components/modern/query-state";
import { EMPTY } from "@/shared/lib/empty-value";
import { formatDate } from "@/shared/lib/format-date";
import { useContractHref } from "../components/use-href";
import { humanize } from "@/shared/lib/humanize";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { Button } from "@/shared/ui/button";

const COLLECTION_FILTERS = [
  { value: "all", label: "All" },
  { value: "overdue", label: "Overdue" },
  { value: "outstanding", label: "Outstanding" },
  { value: "settled", label: "Fully Settled" },
  { value: "on-hold", label: "On payment hold" },
  // Doc 05 §10.2: Non-Standard contracts the Administrator approved, waiting for Finance to confirm.
  { value: "nonstandard", label: "Non-Standard terms to confirm" },
];

/** Collections tab of the Finance area ([finance]). */
export function FinanceCollectionsPanel() {
  const isRowUnread = useUnreadRows<CollectionRow>("contract", (row) => row.contract.id);
  const router = useRouter();
  const tierName = useTierDisplayName();
  const contractHref = useContractHref();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const requestedState = useSearchParams()?.get("state");
  const [collectionState, setCollectionState] = useState(() => COLLECTION_FILTERS.find((option) => option.value === requestedState)?.value ?? "all");
  const [detailId, setDetailId] = useState<string | null>(null);

  // IR-4B0E: the server works out each contract's collection state, filters (state, on hold, Non-Standard), searches and pages the rows.
  const term = useDeferredValue(search.trim());
  const query = useCollectionsPage({ limit: TABLE_PAGE_SIZE, page, q: term || undefined, status: collectionState === "all" ? undefined : collectionState });
  const collections = useMemo<CollectionRow[]>(() => query.data?.items ?? [], [query.data]);
  const receivables = query.data?.receivablesCentavos ?? 0;
  const columns = useMemo<ColumnDef<CollectionRow, unknown>[]>(
    () => [
      { id: "customer", header: "Customer", cell: ({ row }) => <span className="tw:font-semibold">{row.original.contract.customerName}</span> },
      { id: "plan", header: "Plan", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row }) => tierName(row.original.contract.productCode) },
      { id: "vip", header: "VIP Number", meta: { className: "tw:hidden tw:lg:table-cell" }, cell: ({ row }) => <span className="tw:font-mono">{row.original.contract.vipNumber ?? EMPTY}</span> },
      { id: "balance", header: "Balance", cell: ({ row }) => <Money value={row.original.balance} /> },
      { id: "overdue", header: "Overdue", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => (row.original.overdue > 0 ? <Money value={row.original.overdue} /> : "—") },
      { id: "state", header: "Status", cell: ({ row }) => <CollectionBadge state={row.original.state} /> },
      { id: "next", header: "Next Due", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row }) => formatDate(row.original.nextDue) },
    ],
    [tierName],
  );
  const detail = detailId ? collections.find((row) => row.contract.id === detailId) ?? null : null;
  const openContract = (row: CollectionRow) => router.push(contractHref(row.contract.id));

  return (
    <>
      <AdminStatGrid>
        <AdminStatCard loading={query.isLoading} error={query.error} label="Receivables" value={<Money value={receivables} />} description="What customers still owe; excludes refunds Finance owes them." icon={Wallet} tone="accent" />
      </AdminStatGrid>
      <FilterBar search={search} onSearch={(value) => { setSearch(value); setPage(1); }} searchLabel="Search customers" filters={[{ label: "Status filter", value: collectionState, onChange: (value) => { setCollectionState(value); setPage(1); }, options: COLLECTION_FILTERS }]} />
      <QueryState isLoading={query.isLoading} error={query.error}>
        <DataTable isRowUnread={isRowUnread} data={collections} columns={columns} getRowId={(row) => row.contract.id} emptyText="No contracts match." caption="Payment Status" loading={query.isPlaceholderData} serverPagination={{ page, pageSize: TABLE_PAGE_SIZE, total: query.data?.total ?? 0, onPageChange: setPage }} onRowOpen={(row) => setDetailId(row.contract.id)} getRowLabel={(row) => `View collection for ${row.contract.customerName}`} rowActions={(row) => <RowActionsMenu itemName={`collection for ${row.contract.customerName}`} extraItems={[{ key: "contract", label: "Open Contract", variant: "indigo", icon: FileText, onClick: () => openContract(row) }]} />} />
      </QueryState>
      <ReadOpenedRecord type="contract" id={query.isSuccess && !query.isPlaceholderData ? detail?.contract.id : null} />
      <RecordDetailsSheet
        open={detail !== null}
        onClose={() => setDetailId(null)}
        title={detail?.contract.customerName ?? "Collection"}
        badge={detail ? <CollectionBadge state={detail.state} /> : undefined}
        sections={
          detail
            ? [
                { title: "Plan", rows: [{ label: "VIP Number", value: detail.contract.vipNumber }, { label: "Product", value: tierName(detail.contract.productCode) }, { label: "Payment plan", value: detail.contract.schemeLabel }] },
                {
                  title: "Collection",
                  rows: [
                    { label: "Verified", value: <Money value={detail.verified} /> },
                    { label: "Balance", value: <Money value={detail.balance} /> },
                    { label: "Collected", value: `${detail.percent}%` },
                    { label: "Overdue", value: detail.overdue > 0 ? <Money value={detail.overdue} /> : null },
                    { label: "Days past due", value: detail.daysPastDue > 0 ? `${detail.daysPastDue} ${detail.daysPastDue === 1 ? "day" : "days"}` : null },
                    { label: "Next due", value: formatDate(detail.nextDue) },
                  ],
                },
              ]
            : []
        }
        footer={detail ? <Button type="button" variant="indigo" onClick={() => openContract(detail)}>Open Contract</Button> : undefined}
      />
    </>
  );
}

function CollectionBadge({ state }: { state: CollectionState["state"] }) {
  return <BizBadge status={state === "settled" ? "paid" : state === "overdue" ? "overdue" : "due"} label={state === "settled" ? "Fully Settled" : humanize(state)} />;
}
