"use client";

import { ReadOpenedRecord, useMarkRecordRead, useUnreadRows } from "../notifications/record-read";

import { useDeferredValue, useMemo, useState } from "react";
import { BadgeCheck, CalendarCheck, Clock, Receipt } from "lucide-react";
import { useRouter } from "next/navigation";
import { useApproveDeal, useDuplicateCheck, useCorrectVipCommission, useMarkSaleDefaulted, useOperation, useSalesPage, useSalesSummary } from "@/data/business-queries";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { useTierDisplayName } from "../components/use-name";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { useMembers } from "@/data/queries";
import { parsePesoToCentavos } from "@/shared/lib/money";
import { FormDialog, ReasonDialog } from "@/shared/components/modern/form-dialog";
import { approveDealConfirm, buildSalesMenuProps, detailActionsOf } from "../actions/sales-contract";
import type { SaleView } from "@/data/contracts/sale-repository";
import type { SalesTotals } from "@/modules/sales/rules";
import { activeIdentityRoles } from "@/modules/identity/record-scope";
import { manilaToday } from "@/shared/lib/dates";
import { DataTable, TABLE_PAGE_SIZE, type ColumnDef } from "@/shared/components/modern/data-table";
import { RowActionsMenu } from "@/shared/components/modern/row-menu";
import { SelectField, StandardDateField, TextField } from "@/shared/forms/modern";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { useContractHref } from "../components/use-href";
import { BizBadge } from "@/shared/components/business/biz-badge";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { Money } from "@/shared/components/modern/money";
import { QueryState } from "@/shared/components/modern/query-state";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { formatDate } from "@/shared/lib/format-date";
import { AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { saleExpiryReminderText } from "@/modules/sales/accreditation-standing";
import { PurgeBulkButton, PurgeDialog, usePurgeSelection } from "../components/purge-button";

export function VipCommissionCorrectionDialog({ sale, canApprove, onClose }: { sale: SaleView; canApprove: boolean; onClose: () => void }) {
  const members = useMembers();
  const save = useCorrectVipCommission();
  const [referrer, setReferrer] = useState(sale.referrerMemberId ?? "none");
  const [dsc, setDsc] = useState("");
  const [dri, setDri] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();

  const referrerOptions = [
    { value: "none", label: "No referrer" },
    ...(members.data ?? []).map((member) => ({ value: member.id, label: member.displayName })),
  ];

  return (
    <FormDialog open title="Correct VIP Commission" description={sale.customerName} submitText="Save Correction" pending={save.isPending} error={error} onClose={onClose} onSubmit={() => {
      const dscRateBp = dsc.trim() ? parsePesoToCentavos(dsc) : undefined;
      const driRateBp = referrer !== "none" && dri.trim() ? parsePesoToCentavos(dri) : undefined;
      if (dscRateBp === null || driRateBp === null) {
        setError("Enter a valid rate as a percentage.");
        return;
      }
      void save.mutateAsync({ id: sale.id, referrerMemberId: referrer === "none" ? null : referrer, dscRateBp, driRateBp, reason })
        .then(onClose, (failure: Error) => setError(failure.message));
    }}>
      <SelectField label="Referrer" value={referrer} onChange={(value) => { setReferrer(value); setDri(""); }} options={referrerOptions} />
      {canApprove && sale.commissionRates ? <>
        <TextField label="Closing seller rate (%)" hint="Leave blank to keep the frozen rate." value={dsc} onChange={setDsc} inputMode="decimal" />
        {referrer !== "none" ? <TextField label="Referrer rate (%)" hint="Leave blank to use the applicable approved rate." value={dri} onChange={setDri} inputMode="decimal" /> : null}
      </> : null}
      <TextField placeholder="Why is the referrer or rate changing?" label="Reason" required value={reason} onChange={setReason} />
    </FormDialog>
  );
}

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "confirmed", label: "Confirmed" },
  { value: "pending", label: "Pending" },
  { value: "cancelled", label: "Cancelled" },
  { value: "rejected", label: "Rejected" },
  { value: "defaulted", label: "Stopped Paying" },
  { value: "upgraded", label: "Upgraded" },
  { value: "downgraded", label: "Downgraded" },
];

/** Pending sales show "Awaiting approval" until an approver approves them. */
function saleBadgeStatus(sale: SaleView): string {
  return sale.approval || sale.status !== "pending" ? sale.status : "awaiting_approval";
}

type SalesScope = "mine" | "team" | "referred" | "all";

const NO_TOTALS: SalesTotals = { confirmed: 0, pending: 0, overall: 0, confirmedCount: 0, pendingCount: 0 };

/** Sales tab of the Sales area (the area page checks the `sales` grant). The server searches, scopes, orders (newest first, pending and defaulted ahead) and pages the list, and adds up the cards. */

export function SalesTab() {
  const isRowUnread = useUnreadRows("sale");
  const markRead = useMarkRecordRead("sale");
  const router = useRouter();
  const tierName = useTierDisplayName();
  const approveDeal = useApproveDeal();
  const checkDuplicates = useDuplicateCheck();
  const markDefaulted = useMarkSaleDefaulted();
  const [defaultSale, setDefaultSale] = useState<SaleView | null>(null);
  const { confirmRun, dialog } = useConfirmRun();
  const [correction, setCorrection] = useState<SaleView | null>(null);
  const canPrepare = useOperation("contracts.prepare");
  const canApprove = useOperation("contracts.approve");
  const canApproveCustomer = useOperation("customers.approve");
  const canEditSales = useAccessSnapshot().can("sales", "edit");
  const { identity } = useDevIdentity();
  const viewTeam = useOperation("sales.viewTeam");
  const contractHref = useContractHref();
  const monthStart = `${manilaToday().slice(0, 7)}-01`;
  const [selectedScope, setScope] = useState<SalesScope>();
  const defaultScope = viewTeam && activeIdentityRoles(identity).includes("super_admin") ? "team" : "mine";
  const scope = identity.memberId ? selectedScope ?? defaultScope : "all";
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(manilaToday());
  const [detailId, setDetailId] = useState<string | null>(null);
  const [purgeSale, setPurgeSale] = useState<SaleView | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const canSelectRows = usePurgeSelection();
  const [page, setPage] = useState(1);
  const term = useDeferredValue(search.trim());
  // Without a member record the person sees everything the server lets them see; otherwise one scope at a time.
  const serverScope = identity.memberId ? scope : "all";
  // A referrer may sit outside the sale's team, so the referred list offers no contract link.
  const referredView = scope === "referred";
  const sales = useSalesPage({ limit: TABLE_PAGE_SIZE, page, scope: serverScope, q: term || undefined, status: status === "all" ? undefined : status });
  const summary = useSalesSummary({ from, to, scope: serverScope }, { enabled: !referredView });
  const rows = useMemo(() => sales.data?.items ?? [], [sales.data]);
  const totals = summary.data?.totals ?? NO_TOTALS;
  const inPeriod = summary.data?.inPeriod ?? 0;

  const columns = useMemo<ColumnDef<SaleView, unknown>[]>(
    () => [
      { id: "customer", header: "Customer", cell: ({ row }) => <span className="tw:font-semibold">{row.original.customerName}</span> },
      { id: "value", header: "Sale", cell: ({ row }) => <Money value={row.original.valueCentavos} /> },
      { id: "plan", header: "Plan", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => tierName(row.original.productCode) },
      { id: "seller", header: "Seller", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row }) => row.original.sellerName ?? "Company" },
      { id: "status", header: "Status", cell: ({ row }) => <BizBadge status={saleBadgeStatus(row.original)} /> },
    ],
    [tierName],
  );

  const detail = detailId ? rows.find((row) => row.id === detailId) ?? null : null;
  const scopes = identity.memberId ? [{ value: "mine", label: "My sales" }, { value: "referred", label: "Referred by me" }, ...(viewTeam ? [{ value: "team", label: "Team sales" }] : [])] : [{ value: "all", label: "All sales" }];
  // One list for the row menu and the sheet footer: same labels, same order, same gates.
  const saleItems = (sale: SaleView) => buildSalesMenuProps(sale, { canApprove, canApproveCustomer, canPrepare, canEditSales, canOpenContract: !referredView, canPurge: canSelectRows }, {
    onOpenContract: () => router.push(contractHref(sale.contractId)),
    onApproveDeal: () => void checkDuplicates({ customerId: sale.customerId }).then((warning) => confirmRun(approveDealConfirm(() => approveDeal.mutateAsync({ contractId: sale.contractId }), warning))),
    onMarkDefaulted: () => setDefaultSale(sale),
    onCorrectCommission: () => setCorrection(sale),
    onPurge: () => setPurgeSale(sale),
  }).extraItems;

  return (
    <>
      {dialog}
      {correction ? <VipCommissionCorrectionDialog sale={correction} canApprove={canApprove} onClose={() => setCorrection(null)} /> : null}
      <ReasonDialog placeholder="Last payment date and what the customer said" open={defaultSale !== null} title="Mark Sale as Stopped Paying" description={defaultSale?.customerName ?? ""} confirmText="Stopped Paying" tone="warning" successText="Sale marked as Stopped Paying." onClose={() => setDefaultSale(null)} onSubmit={(reason) => defaultSale ? markDefaulted.mutateAsync({ id: defaultSale.id, reason }) : Promise.resolve()} />
      {referredView ? null : <AdminStatGrid>
        <AdminStatCard loading={summary.isLoading} error={summary.error} label="Confirmed" value={<Money value={totals.confirmed} />} icon={BadgeCheck} tone="brand" description={`${totals.confirmedCount} sale(s)`} />
        <AdminStatCard loading={summary.isLoading} error={summary.error} label="Pending" value={<Money value={totals.pending} />} icon={Clock} tone="warning" description={`${totals.pendingCount} sale(s)`} />
        <AdminStatCard loading={summary.isLoading} error={summary.error} label="Overall Recorded" value={<Money value={totals.overall} />} icon={Receipt} tone="info" />
        <AdminStatCard loading={summary.isLoading} error={summary.error} label="Confirmed This Period" value={<Money value={inPeriod} />} icon={CalendarCheck} tone="violet" description="After refunds and reversals" />
      </AdminStatGrid>}
      <FilterBar search={search} onSearch={(value) => { setSearch(value); setPage(1); setSelected(new Set()); }} searchLabel="Search sales" searchPlaceholder="Customer or seller name" filters={[...(scopes.length > 1 ? [{ label: "Show", value: scope, onChange: (value: string) => { setScope(value as SalesScope); setPage(1); setSelected(new Set()); }, options: scopes }] : []), { label: "Sale status filter", value: status, onChange: (value: string) => { setStatus(value); setPage(1); setSelected(new Set()); }, options: canApprove ? [...STATUS_OPTIONS, { value: "no-payment", label: "No approved receipt for 90 days" }] : STATUS_OPTIONS }]}>
        <StandardDateField label="Period from" value={from} onChange={setFrom} className="tw:md:min-w-0 tw:md:flex-1" />
        <StandardDateField label="Period to" value={to} onChange={setTo} className="tw:md:min-w-0 tw:md:flex-1" />
      </FilterBar>
      <div className="tw:flex tw:justify-end">
        <PurgeBulkButton type="sale" ids={[...selected]} onDone={() => setSelected(new Set())} />
      </div>
      <QueryState isLoading={sales.isLoading} error={sales.error}>
        <DataTable
          data={rows}
          columns={columns}
          isRowUnread={isRowUnread}
          getRowId={(row) => row.id}
          selection={canSelectRows ? { selected, onChange: setSelected } : undefined}
          emptyText="No sales match."
          caption="Sales"
          loading={sales.isPlaceholderData}
          serverPagination={{ page, pageSize: TABLE_PAGE_SIZE, total: sales.data?.total ?? 0, onPageChange: setPage }}
          onRowOpen={(row) => { markRead(row.id); setDetailId(row.id); }}
          getRowLabel={(row) => `Open the sale for ${row.customerName}`}
          rowActions={(row) => <RowActionsMenu itemName={`sale for ${row.customerName}`} onOpen={() => markRead(row.id)} extraItems={saleItems(row)} />}
        />
      </QueryState>
      <ReadOpenedRecord type="sale" id={sales.isSuccess && !sales.isPlaceholderData ? detail?.id : null} />
      <RecordDetailsSheet
        open={detail !== null}
        onClose={() => setDetailId(null)}
        title={detail ? `Sale for ${detail.customerName}` : "Sale"}
        badge={detail ? <BizBadge status={saleBadgeStatus(detail)} /> : undefined}
        sections={detail ? [
          {
            rows: [
              { label: "Customer", value: detail.customerName },
              { label: "Plan", value: tierName(detail.productCode) },
              { label: "Payment plan", value: detail.schemeLabel },
              { label: "Sale value", value: <Money value={detail.valueCentavos} /> },
              { label: "Seller", value: detail.sellerName ?? "Company" },
              { label: "Recorded", value: formatDate(detail.recordedDate) },
              { label: "Confirmed", value: formatDate(detail.confirmedDate) },
            ],
          },
          ...((detail.expiryReminders ?? []).length > 0 ? [{ title: "Reminders", rows: (detail.expiryReminders ?? []).map((reminder) => ({ label: reminder.role === "seller" ? "Seller" : "Referrer", value: saleExpiryReminderText(reminder) })) }] : []),
        ] : []}
        footer={detail ? <DetailActions actions={detailActionsOf(saleItems(detail))} /> : undefined}
      />
      {purgeSale ? <PurgeDialog type="sale" recordId={purgeSale.id} open onClose={() => setPurgeSale(null)} onDone={() => { setPurgeSale(null); setDetailId(null); }} /> : null}
    </>
  );
}
