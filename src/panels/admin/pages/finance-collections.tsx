"use client";

import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";

import { useDeferredValue, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, FileText, PhoneCall, Wallet } from "lucide-react";
import { RowActionsMenu, type RowActionItem } from "@/shared/components/modern/row-menu";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { useCollectionsFile, useCollectionsPage, useFollowUps, useOperation } from "@/data/business-queries";
import { useTierDisplayName } from "../components/use-name";
import type { CollectionRow } from "@/data/contracts/summary-repository";
import { termsWaitForFinance } from "@/modules/contracts/rules";
import { followUpLabel } from "@/modules/finance/follow-up";
import type { CollectionState } from "@/modules/finance/rules";
import { DataTable, TABLE_PAGE_SIZE, type ColumnDef } from "@/shared/components/modern/data-table";
import { AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { BizBadge } from "@/shared/components/business/biz-badge";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { Money } from "@/shared/components/modern/money";
import { QueryState } from "@/shared/components/modern/query-state";
import { formatDate } from "@/shared/lib/format-date";
import { useContractHref } from "../components/use-href";
import { humanize } from "@/shared/lib/humanize";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { notify } from "@/shared/components/modern/app-toaster";
import { formatPeso } from "@/shared/lib/money";
import { Button } from "@/shared/ui/button";
import { FollowDialog } from "../components/follow-dialog";
import { describeFilters, ReportExport, type ReportColumn } from "../components/report-shell";

const COLLECTION_FILTERS = [
  { value: "all", label: "All" },
  { value: "overdue", label: "Overdue" },
  { value: "due-soon", label: "Due in the next 7 days" },
  { value: "call-due", label: "Follow-up call due" },
  { value: "outstanding", label: "Outstanding" },
  { value: "settled", label: "Fully Settled" },
  { value: "on-hold", label: "On payment hold" },
  // Doc 05 §10.2 and §13, doc 06 §9.3: terms and card level changes the Administrator approved, waiting for Finance to confirm.
  { value: "nonstandard", label: "Terms to confirm" },
];

const stateLabel = (state: CollectionState["state"]) => (state === "settled" ? "Fully Settled" : humanize(state));
/** No phone number, email or note text goes into the file. */
const FILE_COLUMNS = (tierName: (code: string) => string | null): ReportColumn<CollectionRow>[] => [
  { header: "Customer", value: (row) => row.contract.customerName },
  { header: "VIP Number", value: (row) => row.contract.vipNumber ?? "" },
  { header: "Plan", value: (row) => tierName(row.contract.productCode) ?? row.contract.productCode },
  { header: "Payment Plan", value: (row) => row.contract.schemeLabel },
  { header: "Verified", value: (row) => formatPeso(row.verified) },
  { header: "Balance", value: (row) => formatPeso(row.balance) },
  { header: "Overdue", value: (row) => formatPeso(row.overdue) },
  { header: "Days Past Due", value: (row) => String(row.daysPastDue) },
  { header: "Due in 7 Days", value: (row) => formatPeso(row.dueSoon?.amountCentavos ?? 0) },
  { header: "Next Due", value: (row) => formatDate(row.nextDue) },
  { header: "Status", value: (row) => stateLabel(row.state) },
  { header: "Last Follow-Up", value: (row) => (row.followUp ? formatDate(row.followUp.contactDate) : "") },
  { header: "Result", value: (row) => (row.followUp ? followUpLabel(row.followUp.result) : "") },
  { header: "Next Call", value: (row) => (row.followUp?.nextCallDate ? formatDate(row.followUp.nextCallDate) : "") },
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
  const status = collectionState === "all" ? undefined : collectionState;
  const dueSoonOnly = collectionState === "due-soon";
  const sort = dueSoonOnly ? { sort: "due", dir: "asc" as const } : collectionState === "call-due" ? { sort: "call", dir: "asc" as const } : {};
  const query = useCollectionsPage({ limit: TABLE_PAGE_SIZE, page, q: term || undefined, status, ...sort });
  const canFollowUp = useOperation("finance.verify");
  const access = useAccessSnapshot();
  const canDownload = access.operations.has("finance.reports.view") && access.can("reports", "view");
  const [following, setFollowing] = useState<CollectionRow | null>(null);
  const followUps = useFollowUps(detailId);
  // The table holds one page, so the file reads every row first. The rows belong to one filter and search; a change asks for them again.
  const file = useCollectionsFile();
  const fileKey = `${collectionState}|${term}`;
  const [ready, setReady] = useState<{ key: string; rows: CollectionRow[] } | null>(null);
  const prepare = () => file.mutateAsync({ q: term || undefined, status }).then((rows) => setReady({ key: fileKey, rows }), (error: unknown) => notify.actionError(error, "The download could not be prepared."));
  const fileColumns = useMemo(() => FILE_COLUMNS(tierName), [tierName]);
  const collections = useMemo<CollectionRow[]>(() => query.data?.items ?? [], [query.data]);
  const receivables = query.data?.receivablesCentavos ?? 0;
  const columns = useMemo<ColumnDef<CollectionRow, unknown>[]>(
    () => [
      { id: "customer", header: "Customer", cell: ({ row }) => <span className="tw:font-semibold">{row.original.contract.customerName}</span> },
      { id: "plan", header: "Plan", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row }) => tierName(row.original.contract.productCode) },
      { id: "balance", header: "Balance", cell: ({ row }) => <Money value={row.original.balance} /> },
      dueSoonOnly
        ? { id: "due", header: "Due", cell: ({ row }) => (row.original.dueSoon ? <span className="tw:flex tw:flex-col"><Money value={row.original.dueSoon.amountCentavos} /><span className="tw:text-xs tw:text-muted-foreground">{formatDate(row.original.dueSoon.date)}</span></span> : "—") }
        : { id: "overdue", header: "Overdue", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => (row.original.overdue > 0 ? <Money value={row.original.overdue} /> : "—") },
      { id: "state", header: "Status", cell: ({ row }) => <span className="tw:flex tw:flex-wrap tw:gap-1"><CollectionBadge state={row.original.state} />{termsWaitForFinance(row.original.contract) ? <BizBadge status="pending" label="Terms to Confirm" /> : null}</span> },
    ],
    [tierName, dueSoonOnly],
  );
  const detail = detailId ? collections.find((row) => row.contract.id === detailId) ?? null : null;
  const itemsFor = (row: CollectionRow): RowActionItem[] => [{
    key: "contract", label: "Open Contract", variant: "indigo", icon: FileText,
    onClick: () => router.push(contractHref(row.contract.id)),
  }, ...(canFollowUp && row.contract.status === "finalized" ? [{
    key: "follow-up", label: "Add Follow-Up", variant: "info" as const, icon: PhoneCall, onClick: () => setFollowing(row),
  }] : [])];

  return (
    <>
      <AdminStatGrid>
        <AdminStatCard loading={query.isLoading} error={query.error} label="Receivables" value={<Money value={receivables} />} description="Still owed by customers" icon={Wallet} tone="accent" />
      </AdminStatGrid>
      <FilterBar search={search} onSearch={(value) => { setSearch(value); setPage(1); }} searchLabel="Search customers" searchPlaceholder="Customer name" filters={[{ label: "Status filter", value: collectionState, onChange: (value) => { setCollectionState(value); setPage(1); }, options: COLLECTION_FILTERS }]}>
        {!canDownload ? null : ready?.key === fileKey
          ? <ReportExport report="Payment Status" fileName="payment-status" columns={fileColumns} rows={ready.rows} range={null} label="Download List"
              metadata={describeFilters([term ? `Search "${term}"` : null, status ? `Status: ${COLLECTION_FILTERS.find((item) => item.value === status)?.label}` : null])} />
          : <Button type="button" variant="outline" className="tw:h-11 tw:md:flex-none" loading={file.isPending} onClick={() => void prepare()}><Download aria-hidden="true" />Prepare Download</Button>}
      </FilterBar>
      <QueryState isLoading={query.isLoading} error={query.error}>
        <DataTable isRowUnread={isRowUnread} data={collections} columns={columns} getRowId={(row) => row.contract.id} emptyText="No contracts match." caption="Payment Status" loading={query.isPlaceholderData} serverPagination={{ page, pageSize: TABLE_PAGE_SIZE, total: query.data?.total ?? 0, onPageChange: setPage }} onRowOpen={(row) => setDetailId(row.contract.id)} getRowLabel={(row) => `View collection for ${row.contract.customerName}`} rowActions={(row) => <RowActionsMenu itemName={`collection for ${row.contract.customerName}`} extraItems={itemsFor(row)} />} />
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
                    { label: "Due in 7 days", value: detail.dueSoon ? <><Money value={detail.dueSoon.amountCentavos} /> from {formatDate(detail.dueSoon.date)}</> : null },
                  ],
                },
                ...(detail.followUp ? [{
                  title: "Last Follow-Up",
                  rows: [
                    { label: "Date", value: formatDate(detail.followUp.contactDate) },
                    { label: "Result", value: followUpLabel(detail.followUp.result) },
                    { label: "Next call", value: detail.followUp.nextCallDate ? formatDate(detail.followUp.nextCallDate) : null },
                    { label: "Recorded by", value: detail.followUp.recordedByName },
                  ],
                }] : []),
              ]
            : []
        }
        history={detail?.followUp ? (followUps.data ?? []).map((item) => ({ key: item.id, when: formatDate(item.contactDate), text: `${followUpLabel(item.result)}${item.note ? `: ${item.note}` : ""} (${item.recordedByName})` })) : undefined}
        footer={detail ? <DetailActions actions={itemsFor(detail)} /> : undefined}
      />
      {following ? <FollowDialog contractId={following.contract.id} customerName={following.contract.customerName} onClose={() => setFollowing(null)} /> : null}
    </>
  );
}

function CollectionBadge({ state }: { state: CollectionState["state"] }) {
  return <BizBadge status={state === "settled" ? "paid" : state === "overdue" ? "overdue" : "due"} label={stateLabel(state)} />;
}
