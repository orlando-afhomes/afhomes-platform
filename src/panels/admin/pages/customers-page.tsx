"use client";

import { useMarkRecordRead, useUnreadRows } from "../notifications/record-read";

import { EMPTY } from "@/shared/lib/empty-value";
import { customerRecordName } from "@/modules/customers/rules";

import { useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import { FileCheck, FileText, Plus, Users } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useApproveCustomer, useDeleteRejectedCustomer, useDiscardCustomerDraft, useDuplicateCheck, useOperation, useRejectCustomer, useSendBackCustomer } from "@/data/business-queries";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { RowActionsMenu } from "@/shared/components/modern/row-menu";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { ReasonDialog } from "@/shared/components/modern/form-dialog";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { PrepareContractDialog } from "../components/prepare-dialog";
import { PurgeCustomerDialog } from "../components/purge-customer";
import { useContractHref } from "../components/use-href";
import { buildCustomerMenuProps } from "../actions/customer-actions";
import { useCustomersPage, useMembers } from "@/data/queries";
import type { Customer } from "@/modules/customers/types";
import type { ColumnDef } from "@/shared/components/modern/data-table";
import { buttonVariants } from "@/shared/ui/button";
import { AdminFilterBar, AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { QueryState } from "@/shared/components/modern/query-state";
import { BizBadge } from "@/shared/components/business/biz-badge";
import { DataTable, TABLE_PAGE_SIZE } from "@/shared/components/modern/data-table";
import { useTierDisplayName } from "../components/use-name";
import { PurgeBulkButton, usePurgeSelection } from "../components/purge-button";

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "draft", label: "Draft" },
  { value: "submitted", label: "Submitted" },
  { value: "approved", label: "Approved" },
  { value: "sent_back", label: "Sent back" },
  { value: "rejected", label: "Rejected" },
  { value: "active_member", label: "Active Member" },
  { value: "inactive", label: "Inactive" },
];
/** Not a stored status: customers whose payment slip still waits for a receipt. Only for people who enter receipts for everyone. */
const SLIPS_OPTION = { value: "payment-slips", label: "Payment slip to enter" };

const SORT_OPTIONS = [
  { value: "newest", label: "Newest first" },
  { value: "asc", label: "Name A-Z" },
  { value: "desc", label: "Name Z-A" },
];

export function CustomersActions() {
  const canDraft = useAccessSnapshot().can("customers", "create");
  return canDraft ? (
    <Link href="/admin/customers/new" className={buttonVariants({ className: "tw:min-h-11 tw:sm:min-h-8" })}>
      <Plus aria-hidden="true" /> New Customer
    </Link>
  ) : null;
}

export function CustomersTab() {
  const isRowUnread = useUnreadRows("customer");
  const markRead = useMarkRecordRead("customer");
  const router = useRouter();
  const contractHref = useContractHref();
  // IR-4B0E: the server searches, filters, orders (newest first, sent-back and submitted ahead) and pages the directory.
  const [search, setSearch] = useState("");
  const access = useAccessSnapshot();
  const seesSlips = access.operations.has("customers.viewAll") && access.operations.has("payments.submit");
  const statusOptions = seesSlips ? [...STATUS_OPTIONS, SLIPS_OPTION] : STATUS_OPTIONS;
  const requested = useSearchParams()?.get("status");
  const [status, setStatus] = useState(() => [...STATUS_OPTIONS, SLIPS_OPTION].find((option) => option.value === requested)?.value ?? "all");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const term = useDeferredValue(search.trim());
  // "Newest first" sends no sort, so the server keeps its default order.
  const order = sort === "newest" ? {} : { sort: "name", dir: sort as "asc" | "desc" };
  const customers = useCustomersPage({ limit: TABLE_PAGE_SIZE, page, q: term || undefined, status: status === "all" ? undefined : status, ...order });
  const tierName = useTierDisplayName();
  const members = useMembers();
  const discard = useDiscardCustomerDraft();
  const deleteRejected = useDeleteRejectedCustomer();
  const approve = useApproveCustomer();
  const sendBack = useSendBackCustomer();
  const reject = useRejectCustomer();
  const canManage = access.can("customers", "edit");
  // Sellers start and edit only their own draft (doc 04 section 5).
  const canDraft = access.can("customers", "edit");
  const canDelete = access.can("customers", "delete");
  const canApprove = useOperation("customers.approve");
  const canPrepare = useOperation("contracts.prepare");
  const contractLinks = customers.data?.contractLinks;
  const [reviewTarget, setReviewTarget] = useState<{ customer: Customer; action: "approve" | "send_back" | "reject"; warning?: string } | null>(null);
  const checkDuplicates = useDuplicateCheck();
  const [preparingCustomer, setPreparingCustomer] = useState<Customer | null>(null);
  const [purgingCustomer, setPurgingCustomer] = useState<Customer | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const canSelectRows = usePurgeSelection();

  const memberName = useMemo(() => new Map((members.data ?? []).map((member) => [member.id, member.displayName])), [members.data]);
  const rows = useMemo(() => customers.data?.items ?? [], [customers.data]);
  const totalCustomers = customers.data?.total ?? 0;
  const submittedCount = customers.data?.counts?.submitted ?? 0;
  const draftCount = customers.data?.counts?.draft ?? 0;
  // S5: an empty directory reads differently from a filter with no matches.
  const isFiltered = term !== "" || status !== "all";

  const columns = useMemo<ColumnDef<Customer, unknown>[]>(
    () => [
      {
        id: "name",
        header: "Customer",
        cell: ({ row }) => <span className="tw:font-semibold">{customerRecordName(row.original)}</span>,
      },
      { id: "plan", header: "VIP Plan", cell: ({ row }) => tierName(contractLinks?.[row.id]?.currentPlanCode ?? row.original.vipPlan) },
      { id: "status", header: "Status", cell: ({ row }) => <BizBadge status={row.original.status} /> },
      {
        id: "owner",
        header: "Seller",
        meta: { className: "tw:hidden tw:sm:table-cell" },
        cell: ({ row }) => (row.original.ownerMemberId ? (memberName.get(row.original.ownerMemberId) ?? EMPTY) : "Company"),
      },
    ],
    [contractLinks, memberName, tierName],
  );

  return (
    <>
      <AdminStatGrid columns={3}>
        <AdminStatCard label="Total Customers" value={totalCustomers.toLocaleString()} icon={Users} tone="brand" loading={customers.isLoading} error={customers.error} />
        <AdminStatCard
          label="Submitted Applications"
          value={submittedCount.toLocaleString()}
          icon={FileCheck}
          tone="info"
          loading={customers.isLoading}
          error={customers.error}
        />
        <AdminStatCard label="Draft Records" value={draftCount.toLocaleString()} icon={FileText} tone="accent" loading={customers.isLoading} error={customers.error} />
      </AdminStatGrid>
      <AdminFilterBar search={search} onSearch={(value) => { setSearch(value); setPage(1); setSelected(new Set()); }} searchLabel="Search customers" searchPlaceholder="Customer name or ID" filters={[{ label: "Customer status filter", value: status, onChange: (value) => { setStatus(value); setPage(1); setSelected(new Set()); }, options: statusOptions }, { label: "Sort customers", value: sort, onChange: (value) => { setSort(value); setPage(1); setSelected(new Set()); }, options: SORT_OPTIONS }]} />
      <div className="tw:flex tw:justify-end">
        <PurgeBulkButton type="customer" ids={[...selected]} onDone={() => setSelected(new Set())} />
      </div>
      <QueryState isLoading={customers.isLoading} error={customers.error} onRetry={() => void customers.refetch()}>
        <DataTable
          data={rows}
          isRowUnread={isRowUnread}
          columns={columns}
          getRowId={(row) => row.id}
          selection={canSelectRows ? { selected, onChange: setSelected } : undefined}
          emptyText={isFiltered ? "No customers match the current search or filter." : "No customers yet."}
          caption="Customers"
          loading={customers.isPlaceholderData}
          serverPagination={{ page, pageSize: TABLE_PAGE_SIZE, total: totalCustomers, onPageChange: setPage }}
          onRowOpen={(row) => { markRead(row.id); router.push(`/admin/customers/${row.id}`); }}
          getRowLabel={(row) => `Open ${customerRecordName(row)}`}
          rowActions={(row) => {
            const link = contractLinks?.[row.id];
            const existingContractId = link?.openContractId;
            const openContract = existingContractId ? () => router.push(contractHref(existingContractId)) : undefined;
            const menu = buildCustomerMenuProps(
              row,
              { canManage, canDraft, canDelete, canApprove, canPrepare, canPurge: canSelectRows, ownRecord: !row.restricted, hasContract: link?.hasContract ?? false },
              {
                onEdit: () => router.push(`/admin/customers/${row.id}/edit`),
                onDiscard: () => discard.mutateAsync(row.id),
                onDeleteRejected: () => deleteRejected.mutateAsync(row.id),
                onApprove: () => void checkDuplicates({ customerId: row.id }).then((warning) => setReviewTarget({ customer: row, action: "approve", warning })),
                onSendBack: () => setReviewTarget({ customer: row, action: "send_back" }),
                onReject: () => setReviewTarget({ customer: row, action: "reject" }),
                onContinueContract: link?.openContractEditable ? openContract : undefined,
                onOpenContract: openContract,
                onPrepare: contractLinks ? () => setPreparingCustomer(row) : undefined,
                onNewPurchase: contractLinks ? () => setPreparingCustomer(row) : undefined,
                onPurge: () => setPurgingCustomer(row),
              },
            );
            // The labelled Edit is already in extraItems; the menu's own generic "Edit" slot stays empty.
            return <RowActionsMenu {...menu} onEdit={undefined} onOpen={() => markRead(row.id)} />;
          }}
        />
      </QueryState>
      <ConfirmDialog
        open={reviewTarget?.action === "approve"}
        title="Approve This Registration?"
        description={`The customer registration is approved. This does not activate a VIP membership.${reviewTarget?.warning ? ` ${reviewTarget.warning}` : ""}`}
        confirmText={reviewTarget?.warning ? "Approve Anyway" : "Approve"} tone="success"
        pending={approve.isPending}
        onClose={() => setReviewTarget(null)}
        onConfirm={() => {
          if (!reviewTarget) return;
          const targetId = reviewTarget.customer.id;
          approve.mutateAsync(targetId).then(
            () => {
              toast.success("Registration approved.");
              setReviewTarget(null);
            },
            (failure) => {
              // The resolver lists every field message (closing seller, referral reference) so the Clerk can fix them.
              notify.actionError(failure, "Approval failed.");
              setReviewTarget(null);
            },
          );
        }}
      />
      <ReasonDialog placeholder="What must the Clerk fix?"
        open={reviewTarget?.action === "send_back"}
        title="Send Back to the Clerk"
        description="The Clerk sees the reason and can fix and resubmit. Nothing is deleted."
        confirmText="Send Back" tone="warning"
        successText="Sent back to the Clerk."
        onClose={() => setReviewTarget(null)}
        onSubmit={(reason) => (reviewTarget ? sendBack.mutateAsync({ id: reviewTarget.customer.id, reason }) : Promise.reject(new Error("No customer selected.")))}
      />
      <ReasonDialog placeholder="Why is this registration rejected?"
        open={reviewTarget?.action === "reject"}
        title="Reject This Registration"
        description="The record and its history are kept. An Administrator can delete a rejected application afterwards."
        confirmText="Reject"
        successText="Registration rejected."
        danger
        onClose={() => setReviewTarget(null)}
        onSubmit={(reason) => (reviewTarget ? reject.mutateAsync({ id: reviewTarget.customer.id, reason }) : Promise.reject(new Error("No customer selected.")))}
      />
      {purgingCustomer ? (
        <PurgeCustomerDialog
          customerId={purgingCustomer.id}
          customerName={customerRecordName(purgingCustomer)}
          open
          onClose={() => setPurgingCustomer(null)}
          onDone={() => setPurgingCustomer(null)}
        />
      ) : null}
      {preparingCustomer ? <PrepareContractDialog customer={preparingCustomer} repeatPurchase={contractLinks?.[preparingCustomer.id]?.hasContract ?? false} open onClose={() => setPreparingCustomer(null)} /> : null}
    </>
  );
}
