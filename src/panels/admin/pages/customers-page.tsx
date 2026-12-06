"use client";

import { EMPTY } from "@/shared/lib/empty-value";
import { customerRecordName } from "@/modules/customers/rules";
import { preferOpenContract } from "@/modules/contracts/rules";

import { useMemo, useState } from "react";
import Link from "next/link";
import { FileCheck, FileText, Plus, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useApproveCustomer, useContracts, useDeleteRejectedCustomer, useDiscardCustomerDraft, useOperation, useRejectCustomer, useSendBackCustomer } from "@/data/business-queries";
import type { ContractView } from "@/data/contracts/contract-repository";
import { RowActionsMenu } from "@/shared/components/modern/row-actions-menu";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { ReasonDialog } from "@/shared/components/modern/form-dialog";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { PrepareContractDialog } from "../components/prepare-contract-dialog";
import { useContractHref } from "../components/use-contract-href";
import { buildCustomerMenuProps } from "../actions/customer-actions";
import { useCustomers, useMembers } from "@/data/queries";
import type { Customer } from "@/modules/customers/types";
import type { TableOrder } from "@/shared/lib/table-order";
import type { ColumnDef } from "@/shared/components/modern/data-table";
import { buttonVariants } from "@/shared/ui/button";
import { AdminFilterBar, AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { QueryState } from "@/shared/components/modern/query-state";
import { BizBadge } from "@/shared/components/business/biz-badge";
import { DataTable } from "@/shared/components/modern/data-table";
import { useTierDisplayName } from "../components/use-tier-display-name";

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

export function CustomersActions() {
  const canDraft = useOperation("customers.draft");
  return canDraft ? (
    <Link href="/admin/customers/new" className={buttonVariants({ className: "tw:min-h-11 tw:sm:min-h-8" })}>
      <Plus aria-hidden="true" /> New Customer
    </Link>
  ) : null;
}

/** Newest first; sent-back and submitted records rise ahead on the same date (owner ruling 2026-11-20). */
const CUSTOMER_ORDER: TableOrder<Customer> = {
  date: (row) => row.createdAt,
  attention: (row) => (row.status === "sent_back" ? 3 : row.status === "submitted" ? 2 : row.status === "draft" ? 1 : 0),
};

export function CustomersTab() {
  const router = useRouter();
  const contractHref = useContractHref();
  const customers = useCustomers();
  const tierName = useTierDisplayName();
  const members = useMembers();
  const discard = useDiscardCustomerDraft();
  const deleteRejected = useDeleteRejectedCustomer();
  const approve = useApproveCustomer();
  const sendBack = useSendBackCustomer();
  const reject = useRejectCustomer();
  const canManage = useOperation("customers.manage");
  // Sellers start and edit only their own draft (doc 04 section 5).
  const canDraft = useOperation("customers.draft");
  const canApprove = useOperation("customers.approve");
  const canPrepare = useOperation("contracts.prepare");
  const contracts = useContracts();
  const [reviewTarget, setReviewTarget] = useState<{ customer: Customer; action: "approve" | "send_back" | "reject" } | null>(null);
  const [preparingCustomer, setPreparingCustomer] = useState<Customer | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");

  const openContractByCustomer = useMemo(() => {
    const lookup = new Map<string, ContractView | undefined>();
    for (const contract of contracts.data ?? []) {
      lookup.set(contract.customerId, preferOpenContract(lookup.get(contract.customerId), contract));
    }
    return lookup;
  }, [contracts.data]);
  // Any contract, also a cancelled one, stops a rejected application from being deleted.
  const customersWithContract = useMemo(() => new Set((contracts.data ?? []).map((contract) => contract.customerId)), [contracts.data]);
  const memberName = useMemo(() => new Map((members.data ?? []).map((member) => [member.id, member.displayName])), [members.data]);
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (customers.data ?? [])
      .filter((customer) => (status === "all" || customer.status === status) && (term === "" || customerRecordName(customer).toLowerCase().includes(term) || (customer.customerNumber ?? "").toLowerCase().includes(term)))
      .sort((a, b) => customerRecordName(a).localeCompare(customerRecordName(b)));
  }, [customers.data, search, status]);

  const totalCustomers = rows.length;
  const submittedCount = rows.filter((customer) => customer.status === "submitted").length;
  const draftCount = rows.filter((customer) => customer.status === "draft").length;
  // S5: an empty directory reads differently from a filter with no matches.
  const hasCustomers = (customers.data ?? []).length > 0;

  const columns = useMemo<ColumnDef<Customer, unknown>[]>(
    () => [
      {
        id: "name",
        header: "Customer",
        cell: ({ row }) => <span className="tw:font-semibold">{customerRecordName(row.original)}</span>,
      },
      { id: "plan", header: "VIP Plan", cell: ({ row }) => tierName(row.original.vipPlan) },
      { id: "status", header: "Status", cell: ({ row }) => <BizBadge status={row.original.status} /> },
      {
        id: "owner",
        header: "Seller",
        meta: { className: "tw:hidden tw:sm:table-cell" },
        cell: ({ row }) => (row.original.ownerMemberId ? (memberName.get(row.original.ownerMemberId) ?? EMPTY) : "Company"),
      },
    ],
    [memberName, tierName],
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
      <AdminFilterBar search={search} onSearch={setSearch} searchLabel="Search customers" filters={[{ label: "Customer status filter", value: status, onChange: setStatus, options: STATUS_OPTIONS }]} />
      <QueryState isLoading={customers.isLoading} error={customers.error} onRetry={() => void customers.refetch()}>
        <DataTable
          data={rows}
          columns={columns}
          getRowId={(row) => row.id}
          emptyText={hasCustomers ? "No customers match the current search or filter." : "No customers yet."}
          caption="Customers"
          orderBy={CUSTOMER_ORDER}
          onRowOpen={(row) => router.push(`/admin/customers/${row.id}`)}
          getRowLabel={(row) => `Open ${customerRecordName(row)}`}
          rowActions={(row) => {
            const existingContractId = openContractByCustomer.get(row.id)?.id;
            const menu = buildCustomerMenuProps(
              row,
              { canManage, canDraft, canApprove, canPrepare, ownRecord: !row.restricted, hasContract: customersWithContract.has(row.id) },
              {
                onEdit: () => router.push(`/admin/customers/${row.id}/edit`),
                onDiscard: () => discard.mutateAsync(row.id),
                onDeleteRejected: () => deleteRejected.mutateAsync(row.id),
                onApprove: () => setReviewTarget({ customer: row, action: "approve" }),
                onSendBack: () => setReviewTarget({ customer: row, action: "send_back" }),
                onReject: () => setReviewTarget({ customer: row, action: "reject" }),
                onOpenContract: existingContractId ? () => router.push(contractHref(existingContractId)) : undefined,
                onPrepare: contracts.isSuccess ? () => setPreparingCustomer(row) : undefined,
              },
            );
            return <RowActionsMenu {...menu} />;
          }}
        />
      </QueryState>
      <ConfirmDialog
        open={reviewTarget?.action === "approve"}
        title="Approve This Registration?"
        description="The customer registration is approved. This does not activate a VIP membership."
        confirmText="Approve" tone="success"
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
      <ReasonDialog
        open={reviewTarget?.action === "send_back"}
        title="Send Back to the Clerk"
        description="The Clerk sees the reason and can fix and resubmit. Nothing is deleted."
        confirmText="Send Back" tone="warning"
        successText="Sent back to the Clerk."
        onClose={() => setReviewTarget(null)}
        onSubmit={(reason) => (reviewTarget ? sendBack.mutateAsync({ id: reviewTarget.customer.id, reason }) : Promise.reject(new Error("No customer selected.")))}
      />
      <ReasonDialog
        open={reviewTarget?.action === "reject"}
        title="Reject This Registration"
        description="The record and its history are kept. An Administrator can delete a rejected application afterwards."
        confirmText="Reject"
        successText="Registration rejected."
        danger
        onClose={() => setReviewTarget(null)}
        onSubmit={(reason) => (reviewTarget ? reject.mutateAsync({ id: reviewTarget.customer.id, reason }) : Promise.reject(new Error("No customer selected.")))}
      />
      {preparingCustomer ? <PrepareContractDialog customer={preparingCustomer} repeatPurchase={openContractByCustomer.has(preparingCustomer.id)} open onClose={() => setPreparingCustomer(null)} /> : null}
    </>
  );
}
