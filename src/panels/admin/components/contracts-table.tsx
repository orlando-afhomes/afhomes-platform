"use client";

import { useMarkRecordRead, useUnreadRows } from "../notifications/record-read";

import { useDeferredValue, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Hourglass } from "lucide-react";
import { useApproveDeal, useContractsPage, useOperation } from "@/data/business-queries";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { BizBadge } from "@/shared/components/business/biz-badge";
import { StatusPill } from "@/shared/components/admin";
import { RowActionsMenu } from "@/shared/components/modern/row-menu";
import type { ContractView } from "@/data/contracts/contract-repository";
import { DataTable, TABLE_PAGE_SIZE, type ColumnDef } from "@/shared/components/modern/data-table";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { Money } from "@/shared/components/modern/money";
import { QueryState } from "@/shared/components/modern/query-state";
import { recordLabel } from "@/shared/lib/record-label";
import { approveDealConfirm, buildContractMenuProps, needsNonStandardApproval } from "../actions/sales-contract";
import { ApproveArrangementDialog, ApproveNonStandardDealDialog, CancelContractDialog, RequestCancellationDialog, ResolvePaymentCodeDialog, ReturnContractDialog } from "./contract-dialogs";
import { useContractHref } from "./use-href";
import { useTierDisplayName } from "./use-name";

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "needs-review", label: "Needs review" },
  { value: "waiting-finance", label: "Non-Standard, waiting for Finance" },
  { value: "draft", label: "Draft" },
  { value: "submitted", label: "Submitted" },
  { value: "under_review", label: "Under Review" },
  { value: "returned", label: "Returned" },
  { value: "finalized", label: "Finalized" },
  { value: "cancelled", label: "Cancelled" },
];

/** Contract list with search and status filter, scoped by the repository to what the viewer may see. */
export function ContractsTable({ initialStatus = "all" }: { initialStatus?: string }) {
  const router = useRouter();
  const isRowUnread = useUnreadRows("contract");
  const markRead = useMarkRecordRead("contract");
  // IR-4B0E: the server searches, filters, orders (newest first) and pages the list, and sends each row's menu flags.
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(() => STATUS_OPTIONS.find((option) => option.value === initialStatus)?.value ?? "all");
  const [page, setPage] = useState(1);
  const term = useDeferredValue(search.trim());
  const contracts = useContractsPage({ limit: TABLE_PAGE_SIZE, page, q: term || undefined, status: status === "all" ? undefined : status });
  const tierName = useTierDisplayName();
  const canPrepare = useOperation("contracts.prepare");
  const canApprove = useOperation("contracts.approve");
  const canApproveCustomer = useOperation("customers.approve");
  const approveDeal = useApproveDeal();
  const { confirmRun, dialog: confirmDialog } = useConfirmRun();
  const { identity } = useDevIdentity();
  // Owner decision 2026-11-09: only Super Admin approves a Move arrangement (the repository enforces it too).
  const isSuperAdmin = identity.status === "active" && identity.roles.includes("super_admin");
  const [target, setTarget] = useState<{ contract: ContractView; kind: "return" | "cancel" | "requestCancel" | "approveArrangement" | "resolvePaymentCode" | "approveNonStandard" } | null>(null);
  const closeTarget = () => setTarget(null);
  const contractHref = useContractHref();
  const rows = useMemo(() => contracts.data?.items ?? [], [contracts.data]);

  const columns = useMemo<ColumnDef<ContractView, unknown>[]>(
    () => [
      { id: "customer", header: "Customer", cell: ({ row }) => <span className="tw:font-semibold">{row.original.customerName}</span> },
      { id: "plan", header: "Plan", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row }) => tierName(row.original.productCode) },
      { id: "price", header: "Price", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => <Money value={row.original.priceCentavos} /> },
      { id: "status", header: "Status", cell: ({ row }) => row.original.replacedByContractId ? <BizBadge status="replaced" label="Replaced" /> : <BizBadge status={row.original.status} /> },
      { id: "holds", header: "Holds", meta: { className: "tw:hidden tw:lg:table-cell" }, cell: ({ row }) => (["submitted", "under_review"].includes(row.original.status) && row.original.holds.length > 0 ? <StatusPill tone="warning" icon={Hourglass}>{`${row.original.holds.length} hold${row.original.holds.length > 1 ? "s" : ""}`}</StatusPill> : "—") },
    ],
    [tierName],
  );

  return (
    <div className="contracts-table__wrap tw:flex tw:flex-col tw:gap-3">
      <FilterBar search={search} onSearch={(value) => { setSearch(value); setPage(1); }} searchLabel="Search contracts" filters={[{ label: "Contract status filter", value: status, onChange: (value) => { setStatus(value); setPage(1); }, options: STATUS_OPTIONS }]} />
      <QueryState isLoading={contracts.isLoading} error={contracts.error}>
        <DataTable
          data={rows}
          columns={columns}
          isRowUnread={isRowUnread}
          getRowId={(row) => row.id}
          emptyText="No contracts match."
          caption="Contracts"
          loading={contracts.isPlaceholderData}
          serverPagination={{ page, pageSize: TABLE_PAGE_SIZE, total: contracts.data?.total ?? 0, onPageChange: setPage }}
          onRowOpen={(row) => { markRead(row.id); router.push(contractHref(row.id)); }}
          getRowLabel={(row) => recordLabel("Open contract", row.customerName, tierName(row.productCode))}
          rowActions={(row) => {
            const flags = contracts.data?.rowFlags?.[row.id];
            const menu = buildContractMenuProps(row, {
              canPrepare,
              canApprove,
              canApproveCustomer,
              canSubmitPayment: false,
              isSuperAdmin,
              hasVerifiedMoney: flags?.hasVerifiedMoney ?? row.sale?.status === "confirmed",
              hasActiveMembership: flags?.membershipActive ?? false,
              hasCard: flags?.hasCard ?? false,
            }, {
              onEdit: canPrepare && ["draft", "returned"].includes(row.status) ? () => router.push(contractHref(row.id)) : undefined,
              onApproveDeal: () => needsNonStandardApproval(row) ? setTarget({ contract: row, kind: "approveNonStandard" }) : confirmRun(approveDealConfirm(() => approveDeal.mutateAsync({ contractId: row.id }))),
              onReturn: () => setTarget({ contract: row, kind: "return" }),
              onRecordPaymentCode: () => setTarget({ contract: row, kind: "resolvePaymentCode" }),
              onApproveArrangement: () => setTarget({ contract: row, kind: "approveArrangement" }),
              onCancel: () => setTarget({ contract: row, kind: "cancel" }),
              onRequestCancellation: () => setTarget({ contract: row, kind: "requestCancel" }),
            });
            return <RowActionsMenu {...menu} itemName={recordLabel("contract", row.customerName, tierName(row.productCode))} onOpen={() => markRead(row.id)} />;
          }}
        />
      </QueryState>
      {confirmDialog}
      {target?.kind === "requestCancel" ? <RequestCancellationDialog contract={target.contract} onClose={closeTarget} /> : null}
      {target?.kind === "approveNonStandard" ? <ApproveNonStandardDealDialog contract={target.contract} onClose={closeTarget} /> : null}
      {target ? (
        <>
          <ReturnContractDialog contract={target.contract} open={target.kind === "return"} onClose={closeTarget} />
          <CancelContractDialog contract={target.contract} open={target.kind === "cancel"} onClose={closeTarget} />
          <ApproveArrangementDialog contract={target.contract} open={target.kind === "approveArrangement"} onClose={closeTarget} />
          <ResolvePaymentCodeDialog contract={target.contract} open={target.kind === "resolvePaymentCode"} onClose={closeTarget} />
        </>
      ) : null}
    </div>
  );
}
