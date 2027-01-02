"use client";

import { useMarkRecordRead, useUnreadRows } from "../notifications/record-read";

import { useDeferredValue, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Hourglass } from "lucide-react";
import { useApproveDeal, useDuplicateCheck, useContractAction, useContractsPage, useMarkSaleDefaulted, useOperation } from "@/data/business-queries";
import { useAccessSnapshot } from "@/data/access-snapshot";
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
import { ReasonDialog } from "@/shared/components/modern/form-dialog";
import { diffCalendarDays, manilaToday, parseManilaDateOnly } from "@/shared/lib/dates";
import { recordLabel } from "@/shared/lib/record-label";
import { approveDealConfirm, approveTierChangeConfirm, buildContractMenuProps, confirmNonStandardConfirm, confirmTierChangeConfirm, contractMenuInputs, finalizeContractConfirm, needsNonStandardApproval, orderActionItems } from "../actions/sales-contract";
import { ApproveArrangementDialog, ApproveLevelChangeDialog, ApproveNonStandardDealDialog, CancelContractDialog, EditContractDialog, ProposeTermsAmendmentDialog, RequestCancellationDialog, ResolvePaymentCodeDialog, ReturnContractDialog, SendBackNonStandardDialog, TierChangeDialogForContract } from "./contract-dialogs";
import { SignedAgreementDialog } from "./signed-agreement";
import { PaymentSubmitDialog } from "./payment-actions";
import { useContractHref } from "./use-href";
import { useTierDisplayName } from "./use-name";

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "needs-review", label: "Needs review" },
  { value: "waiting-finance", label: "Terms waiting for Finance" },
  { value: "changes-to-approve", label: "Changes to approve" },
  { value: "awaiting-agreement", label: "Awaiting signed agreement" },
  { value: "returned-receipts", label: "My returned receipts" },
  { value: "open", label: "Draft or returned" },
  { value: "draft", label: "Draft" },
  { value: "submitted", label: "Submitted" },
  { value: "under_review", label: "Under Review" },
  { value: "returned", label: "Returned" },
  { value: "finalized", label: "Finalized" },
  { value: "cancelled", label: "Cancelled" },
];

function waitingText(since: string) {
  const days = diffCalendarDays(parseManilaDateOnly(since)!, parseManilaDateOnly(manilaToday())!);
  return days < 1 ? "Since today" : `Waiting ${days} day${days === 1 ? "" : "s"}`;
}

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
  const contracts = useContractsPage({ limit: TABLE_PAGE_SIZE, page, q: term || undefined, status: status === "all" ? undefined : status, ...(status === "awaiting-agreement" ? { sort: "agreement", dir: "asc" as const } : {}) });
  const tierName = useTierDisplayName();
  const canPrepare = useOperation("contracts.prepare");
  const canApprove = useOperation("contracts.approve");
  const canApproveCustomer = useOperation("customers.approve");
  const canSubmitPayment = useOperation("payments.submit");
  const canVerify = useOperation("finance.verify");
  const access = useAccessSnapshot();
  const approveDeal = useApproveDeal();
  const checkDuplicates = useDuplicateCheck();
  const contractsAction = useContractAction();
  const markDefaulted = useMarkSaleDefaulted();
  const { confirmRun, dialog: confirmDialog } = useConfirmRun();
  const { identity } = useDevIdentity();
  // Owner decision 2026-11-09: only Super Admin approves a Move arrangement (the repository enforces it too).
  const isSuperAdmin = identity.status === "active" && identity.roles.includes("super_admin");
  const [target, setTarget] = useState<{ contract: ContractView; kind: "return" | "cancel" | "requestCancel" | "approveArrangement" | "resolvePaymentCode" | "approveNonStandard" | "edit" | "amend" | "payment" | "tierChange" | "approveLevelChange" | "sendBack" | "recordAgreement" } | null>(null);
  const [defaultTarget, setDefaultTarget] = useState<ContractView | null>(null);
  const closeTarget = () => setTarget(null);
  const contractHref = useContractHref();
  const rows = useMemo(() => contracts.data?.items ?? [], [contracts.data]);

  const columns = useMemo<ColumnDef<ContractView, unknown>[]>(
    () => [
      { id: "customer", header: "Customer", cell: ({ row }) => <span className="tw:font-semibold">{row.original.customerName}</span> },
      { id: "plan", header: "Plan", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row }) => tierName(row.original.productCode) },
      { id: "price", header: "Price", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => <Money value={row.original.priceCentavos} /> },
      { id: "status", header: "Status", cell: ({ row }) => row.original.replacedByContractId ? <BizBadge status="replaced" label="Replaced" /> : <span className="tw:grid tw:justify-items-start tw:gap-1"><BizBadge status={row.original.status} />{status === "awaiting-agreement" && row.original.agreementWaitingSince ? <span className="tw:text-xs tw:text-muted-foreground">{waitingText(row.original.agreementWaitingSince)}</span> : null}</span> },
      { id: "holds", header: "Holds", meta: { className: "tw:hidden tw:lg:table-cell" }, cell: ({ row }) => (["submitted", "under_review"].includes(row.original.status) && row.original.holds.length > 0 ? <StatusPill tone="warning" icon={Hourglass}>{`${row.original.holds.length} hold${row.original.holds.length > 1 ? "s" : ""}`}</StatusPill> : "—") },
    ],
    [tierName, status],
  );

  return (
    <div className="contracts-table__wrap tw:flex tw:flex-col tw:gap-3">
      <FilterBar search={search} onSearch={(value) => { setSearch(value); setPage(1); }} searchLabel="Search contracts" searchPlaceholder="Customer name or card level" filters={[{ label: "Contract status filter", value: status, onChange: (value) => { setStatus(value); setPage(1); }, options: STATUS_OPTIONS }]} />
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
            const { perms } = contractMenuInputs(row, {
              canPrepare,
              canEditSales: access.can("sales", "edit"),
              canApprove,
              canApproveCustomer,
              canSubmitPayment,
              canCancel: access.can("sales", "delete"),
              canVerify,
              isSuperAdmin,
            }, identity, contracts.data?.rowFlags?.[row.id]);
            const menu = buildContractMenuProps(row, perms, {
              onEdit: () => setTarget({ contract: row, kind: "edit" }),
              onAmendTerms: () => setTarget({ contract: row, kind: "amend" }),
              onSubmitPayment: () => setTarget({ contract: row, kind: "payment" }),
              onSubmitContract: () => confirmRun({ title: "Submit This Contract?", description: "It will be sent to Admin review and a Pending sale will be recorded.", confirmText: "Submit This Contract", action: () => contractsAction.mutateAsync({ id: row.id, action: "submit" }), successTitle: "Contract submitted.", errorTitle: "Action failed" }),
              onApproveDeal: () => needsNonStandardApproval(row) ? setTarget({ contract: row, kind: "approveNonStandard" }) : void checkDuplicates({ customerId: row.customerId }).then((warning) => confirmRun(approveDealConfirm(() => approveDeal.mutateAsync({ contractId: row.id }), warning))),
              onRecordSignedAgreement: () => setTarget({ contract: row, kind: "recordAgreement" }),
              onFinalize: () => confirmRun(finalizeContractConfirm(() => contractsAction.mutateAsync({ id: row.id, action: "finalize" }))),
              onConfirmNonStandard: () => confirmRun(confirmNonStandardConfirm(() => contractsAction.mutateAsync({ id: row.id, action: "confirmNonStandard" }))),
              onSendBackNonStandard: () => setTarget({ contract: row, kind: "sendBack" }),
              onReturn: () => setTarget({ contract: row, kind: "return" }),
              onRecordPaymentCode: () => setTarget({ contract: row, kind: "resolvePaymentCode" }),
              onApproveArrangement: () => setTarget({ contract: row, kind: "approveArrangement" }),
              onCancel: () => setTarget({ contract: row, kind: "cancel" }),
              onRequestCancellation: () => setTarget({ contract: row, kind: "requestCancel" }),
              onMarkDefaulted: () => setDefaultTarget(row),
              onChangeCardLevel: () => setTarget({ contract: row, kind: "tierChange" }),
              onApproveTierChange: row.classification === "N" && !isSuperAdmin ? undefined : () => row.classification === "N" ? setTarget({ contract: row, kind: "approveLevelChange" }) : confirmRun(approveTierChangeConfirm(() => contractsAction.mutateAsync({ id: row.id, action: "approveTierChange" }))),
              onConfirmTierChange: () => confirmRun(confirmTierChangeConfirm(() => contractsAction.mutateAsync({ id: row.id, action: "confirmTierChange" }))),
            });
            return <RowActionsMenu {...menu} extraItems={orderActionItems(menu.extraItems)} itemName={recordLabel("contract", row.customerName, tierName(row.productCode))} onOpen={() => markRead(row.id)} />;
          }}
        />
      </QueryState>
      {confirmDialog}
      <ReasonDialog placeholder="Last payment date and what the customer said" open={defaultTarget !== null} title="Mark Sale as Stopped Paying" description={defaultTarget?.customerName ?? ""} confirmText="Stopped Paying" tone="warning" successText="Sale marked as Stopped Paying." onClose={() => setDefaultTarget(null)} onSubmit={(reason) => defaultTarget?.sale ? markDefaulted.mutateAsync({ id: defaultTarget.sale.id, reason }) : Promise.resolve()} />
      {target?.kind === "requestCancel" ? <RequestCancellationDialog contract={target.contract} onClose={closeTarget} /> : null}
      {target?.kind === "approveNonStandard" ? <ApproveNonStandardDealDialog contract={target.contract} onClose={closeTarget} /> : null}
      {target?.kind === "recordAgreement" ? <SignedAgreementDialog contract={target.contract} mode="record" onClose={closeTarget} /> : null}
      {target ? (
        <>
          <ReturnContractDialog contract={target.contract} open={target.kind === "return"} onClose={closeTarget} />
          <CancelContractDialog contract={target.contract} open={target.kind === "cancel"} onClose={closeTarget} />
          <ApproveArrangementDialog contract={target.contract} open={target.kind === "approveArrangement"} onClose={closeTarget} />
          <ResolvePaymentCodeDialog contract={target.contract} open={target.kind === "resolvePaymentCode"} onClose={closeTarget} />
          <SendBackNonStandardDialog contract={target.contract} open={target.kind === "sendBack"} onClose={closeTarget} />
          <PaymentSubmitDialog contractId={target.contract.id} open={target.kind === "payment"} onClose={closeTarget} />
          {target.kind === "edit" ? <EditContractDialog contract={target.contract} onClose={closeTarget} /> : null}
          {target.kind === "amend" ? <ProposeTermsAmendmentDialog contract={target.contract} onClose={closeTarget} /> : null}
          {target.kind === "tierChange" ? <TierChangeDialogForContract contract={target.contract} onClose={closeTarget} /> : null}
          {target.kind === "approveLevelChange" ? <ApproveLevelChangeDialog contract={target.contract} onClose={closeTarget} /> : null}
        </>
      ) : null}
    </div>
  );
}
