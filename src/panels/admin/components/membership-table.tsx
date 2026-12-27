"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CreditCard, FileText, KeyRound, PackageCheck, Power } from "lucide-react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { useActivateMembership, useMemberships, useOperation, useRecordCardClaim } from "@/data/business-queries";
import type { MembershipView } from "@/data/contracts/membership-repository";
import { activeRoles } from "@/modules/identity/active-roles";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import type { TableOrder } from "@/shared/lib/table-order";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { NoticeDialog } from "@/shared/components/modern/confirm-dialog";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { EMPTY } from "@/shared/lib/empty-value";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";
import { RowActionsMenu, type RowActionItem } from "@/shared/components/modern/row-menu";
import { BizBadge } from "@/shared/components/business/biz-badge";
import { formatDate } from "@/shared/lib/format-date";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { matchesSearch, optionsFrom } from "@/shared/lib/search";
import { useContractHref } from "./use-href";
import { AppCodeDialog, appAccessText } from "./app-code";
import { CardServiceDialog } from "./card-dialog";

/** Newest activation first; payment holds and pending activations rise ahead on the same date. */
const MEMBERSHIP_ORDER: TableOrder<MembershipView> = {
  date: (row) => row.activationDate ?? row.createdAt,
  attention: (row) => (row.financialHold ? 3 : row.status === "pending" ? 2 : 0),
};

/** A Financial Hold is shown as the membership's status (one badge, one filter value). */
const statusKey = (item: MembershipView) => (item.financialHold ? "financial_hold" : item.status);
const STATUS_FILTER_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "pending", label: "Pending" },
  { value: "active", label: "Active" },
  { value: "financial_hold", label: "Payment Hold" },
  { value: "expired", label: "Expired" },
  { value: "cancelled", label: "Cancelled" },
  { value: "suspended", label: "Suspended" },
];
function MembershipStatusBadge({ item }: { item: MembershipView }) {
  if (item.status === "cancelled" && item.replacementPlanName) {
    return <BizBadge status="cancelled" label={`Cancelled · Replaced by ${item.replacementPlanName}`} />;
  }
  return item.financialHold ? <BizBadge status="on_hold" label="Payment Hold" /> : <BizBadge status={item.status} />;
}

/** Membership table with its details sheet and the Activate action (gated by membership.activate). */
export function MembershipTable({ data, caption, emptyText, initialStatus = "all" }: { data: MembershipView[]; caption: string; emptyText: string; initialStatus?: string }) {
  const memberships = useMemberships();
  const isRowUnread = useUnreadRows<MembershipView>("membership");
  const activate = useActivateMembership();
  const claim = useRecordCardClaim();
  const canActivate = useOperation("membership.activate");
  const canService = useOperation("contracts.approve");
  const { identity } = useDevIdentity();
  // The operation alone is not enough: it can be ticked on other roles, and the server refuses them.
  const canGiveCode = useOperation("membership.app-code") && activeRoles(identity).some((role) => role === "finance" || role === "admin" || role === "super_admin");
  const { confirmRun, dialog } = useConfirmRun();
  const contractHref = useContractHref();
  const router = useRouter();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [servicing, setServicing] = useState<MembershipView | null>(null);
  const [coding, setCoding] = useState<MembershipView | null>(null);
  const [codeProblem, setCodeProblem] = useState<string | null>(null);
  const all = useMemo(() => memberships.data ?? [], [memberships.data]);
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState(() =>
    STATUS_FILTER_OPTIONS.some((option) => option.value === initialStatus) ? initialStatus : "all",
  );
  const visible = useMemo(
    () => data.filter((item) => (planFilter === "all" || item.productName === planFilter) && (statusFilter === "all" || statusKey(item) === statusFilter) && matchesSearch(search, item.customerName, item.cardId)),
    [data, search, planFilter, statusFilter],
  );
  const planOptions = useMemo(() => optionsFrom("All plans", data.map((item) => item.productName)), [data]);

  const columns = useMemo<ColumnDef<MembershipView, unknown>[]>(
    () => [
      { id: "customer", header: "Customer", cell: ({ row }) => <span className="tw:font-semibold">{row.original.customerName}</span> },
      { id: "card", header: "Card Number", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row }) => <span className="tw:font-mono">{row.original.cardId ?? EMPTY}</span> },
      { id: "plan", header: "Plan", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => row.original.productName },
      { id: "status", header: "Status", cell: ({ row }) => <MembershipStatusBadge item={row.original} /> },
      { id: "activation", header: "Activated", meta: { className: "tw:hidden tw:lg:table-cell" }, cell: ({ row }) => formatDate(row.original.activationDate) },
    ],
    [],
  );

  const itemsFor = (item: MembershipView): RowActionItem[] => {
    const items: RowActionItem[] = [];
    if (canActivate && item.status === "pending" && item.eligible) {
      items.push({
        key: "activate",
        label: "Activate",
        variant: "success",
        icon: Power,
        loading: activate.isPending && activate.variables === item.id,
        disabled: activate.isPending,
        onClick: () => {
          // One request per click, even if the row menu is reopened before the refresh settles.
          if (activate.isPending) return;
          void activate.mutateAsync(item.id).then(() => toast.success("Membership activated."), (error: unknown) => notify.actionError(error, "Could not activate"));
        },
      });
    }
    if (item.status === "active") {
      if (canService && item.cardId) items.push({ key: "service", label: "Manage Card", variant: "default", icon: CreditCard, onClick: () => setServicing(item) });
      if (canActivate && item.fullSettlementDate && !item.cardClaimDate) items.push({ key: "claim", label: "Card Picked Up", variant: "success", icon: PackageCheck, onClick: () => confirmRun({ title: "Did the member pick up their VIP card today?", description: "This saves today as the pickup date. Validity already started at activation.", confirmText: "Record Pickup", tone: "success", action: () => claim.mutateAsync(item.id), successTitle: "Card pickup recorded.", errorTitle: "Could not record card pickup" }) });
      if (canGiveCode && item.cardClaimDate) items.push({ key: "app-code", label: "Give App Code", variant: "violet", icon: KeyRound, onClick: () => (item.appCodeProblem ? setCodeProblem(item.appCodeProblem) : setCoding(item)) });
    }
    items.push({ key: "contract", label: "Open Contract", variant: "indigo", icon: FileText, onClick: () => router.push(contractHref(item.contractId)) });
    return items;
  };
  const detail = detailId && !memberships.isLoading && !memberships.error ? all.find((item) => item.id === detailId) ?? null : null;
  const tableProps = {
    onRowOpen: (row: MembershipView) => setDetailId(row.id),
    getRowLabel: (row: MembershipView) => `Open membership of ${row.customerName}`,
    rowActions: (row: MembershipView) => <RowActionsMenu itemName={`membership of ${row.customerName}`} extraItems={itemsFor(row)} />,
  };


  return (
    <>
      {dialog}
      {servicing ? <CardServiceDialog membership={servicing} onClose={() => setServicing(null)} /> : null}
      {coding ? <AppCodeDialog membership={coding} onClose={() => setCoding(null)} /> : null}
      <NoticeDialog open={codeProblem !== null} title="App code cannot be given" description={codeProblem ?? ""} onClose={() => setCodeProblem(null)} />
      <FilterBar search={search} onSearch={setSearch} searchLabel="Search memberships" filters={[
        { label: "Plan filter", value: planFilter, onChange: setPlanFilter, options: planOptions },
        { label: "Status filter", value: statusFilter, onChange: setStatusFilter, options: STATUS_FILTER_OPTIONS },
      ]} />
      <DataTable data={visible} columns={columns} getRowId={(row) => row.id} isRowUnread={isRowUnread} emptyText={data.length === 0 ? emptyText : "No memberships match the filters."} caption={caption} orderBy={MEMBERSHIP_ORDER} {...tableProps} />
      {detail ? <ReadOpenedRecord type="membership" id={detail.id} /> : null}
      <RecordDetailsSheet
        open={detail !== null}
        onClose={() => { setDetailId(null); }}
        title={detail?.customerName ?? "Membership"}
        subtitle={detail?.productName}
        badge={detail ? <MembershipStatusBadge item={detail} /> : undefined}
        sections={
          detail
            ? [
                {
                  title: "Membership",
                  rows: [
                    ...(detail.financialHold ? [{ label: "Membership status", value: <BizBadge status={detail.status} /> }] : []),
                    { label: "Card number", value: detail.cardId ? <span className="tw:font-mono">{detail.cardId}</span> : null },
                    { label: "Activated", value: detail.activationDate ? formatDate(detail.activationDate) : null },
                    { label: "Card Pickup Date", value: detail.cardClaimDate ? `${formatDate(detail.cardClaimDate)}${detail.cardClaimKind === "deemed" ? " (deemed)" : ""}` : null },
                    { label: "Valid until", value: detail.validityEndDate ? formatDate(detail.validityEndDate) : null },
                    ...(canGiveCode && detail.appAccess ? [{ label: "App access", value: appAccessText(detail.appAccess) }] : []),
                  ],
                },
                ...(detail.status === "pending"
                  ? [{ title: "Activation", rows: [{ label: "Ready", value: detail.eligible ? "Eligible to activate" : "Not yet eligible" }, ...detail.blockers.map((blocker, index) => ({ label: index === 0 ? "Blocked by" : "", value: blocker }))] }]
                  : []),
              ]
            : []
        }
        footer={detail ? <DetailActions actions={itemsFor(detail)} /> : undefined}
      />
    </>
  );
}
