"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpCircle, CalendarPlus, Contact, CreditCard, FileText, KeyRound, PackageCheck, Power, QrCode, UserX, Users } from "lucide-react";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { useActivateMembership, useMemberships, useOperation } from "@/data/business-queries";
import type { MembershipView } from "@/data/contracts/membership-repository";
import { activeRoles } from "@/modules/identity/active-roles";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import type { TableOrder } from "@/shared/lib/table-order";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { NoticeDialog } from "@/shared/components/modern/confirm-dialog";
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
import { CardClaimDialog } from "./claim-dialog";
import { CardQrSheet } from "./card-qr";
import { FamilyStopDialog } from "./family-stop";
import { ContactDialog, ExtraYearsDialog, UpgradeDialog } from "./vip-changes";
import { endsWithin, validUntilText } from "@/modules/membership/rules";
import { manilaToday } from "@/shared/lib/dates";

/** Newest activation first; payment holds and pending activations rise ahead on the same date. */
const MEMBERSHIP_ORDER: TableOrder<MembershipView> = {
  date: (row) => row.createdAt,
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
  { value: "ending-soon", label: "Ending in 60 days" },
];
const matchesStatus = (item: MembershipView, status: string) => status === "all" || (status === "ending-soon" ? endsWithin(item, manilaToday(), 60) : statusKey(item) === status);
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
  const canActivate = useOperation("membership.activate");
  const canService = useOperation("contracts.approve");
  const { identity } = useDevIdentity();
  // The operation alone is not enough: it can be ticked on other roles, and the server refuses them.
  const canGiveCode = useOperation("membership.app-code") && activeRoles(identity).some((role) => role === "finance" || role === "admin" || role === "super_admin");
  const canRequestCard = useOperation("vip.card.request");
  const canApproveCard = useOperation("vip.card.approve");
  const canChange = useOperation("vip.change.request");
  const contractHref = useContractHref();
  const router = useRouter();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [servicing, setServicing] = useState<MembershipView | null>(null);
  const [coding, setCoding] = useState<MembershipView | null>(null);
  const [familyCoding, setFamilyCoding] = useState<MembershipView | null>(null);
  const [familyStop, setFamilyStop] = useState<MembershipView | null>(null);
  const [codeProblem, setCodeProblem] = useState<string | null>(null);
  const [claiming, setClaiming] = useState<MembershipView | null>(null);
  const [cardFor, setCardFor] = useState<MembershipView | null>(null);
  const [yearsFor, setYearsFor] = useState<MembershipView | null>(null);
  const [contactFor, setContactFor] = useState<MembershipView | null>(null);
  const [upgradeFor, setUpgradeFor] = useState<MembershipView | null>(null);
  const all = useMemo(() => memberships.data ?? [], [memberships.data]);
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState(() =>
    STATUS_FILTER_OPTIONS.some((option) => option.value === initialStatus) ? initialStatus : "all",
  );
  const visible = useMemo(
    () => data.filter((item) => (planFilter === "all" || item.productName === planFilter) && matchesStatus(item, statusFilter) && matchesSearch(search, item.customerName, item.cardId)),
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
      if (canActivate && item.fullSettlementDate && !item.cardClaimDate) items.push({ key: "claim", label: "Picked Up", variant: "success", icon: PackageCheck, onClick: () => setClaiming(item) });
      if (canGiveCode && item.cardClaimDate) items.push({ key: "app-code", label: "App Code", variant: "violet", icon: KeyRound, onClick: () => (item.appCodeProblem ? setCodeProblem(item.appCodeProblem) : setCoding(item)) });
      if (canGiveCode && item.cardClaimDate && item.familyName) items.push({ key: "family-code", label: "Second Holder Code", variant: "cyan", icon: Users, onClick: () => (item.appCodeProblem ? setCodeProblem(item.appCodeProblem) : setFamilyCoding(item)) });
      if ((canRequestCard || canApproveCard) && item.cardId) items.push({ key: "qr", label: "Card QR", icon: QrCode, onClick: () => { setDetailId(null); setCardFor(item); } });
      if (canService && item.cardId) items.push({ key: "service", label: "Transfer Card", variant: "default", icon: CreditCard, onClick: () => setServicing(item) });
      if (canChange && item.cardId) {
        items.push({ key: "years", label: "Add Years", icon: CalendarPlus, onClick: () => { setDetailId(null); setYearsFor(item); } });
        items.push({ key: "contact", label: "Change Contact", icon: Contact, onClick: () => { setDetailId(null); setContactFor(item); } });
        items.push({ key: "upgrade", label: "Upgrade Points", icon: ArrowUpCircle, onClick: () => { setDetailId(null); setUpgradeFor(item); } });
      }
    }
    // Also for a card that is suspended or expired, because its second cardholder can still look.
    if (canGiveCode && item.familyAccess && item.familyAccess.state !== "none") items.push({ key: "family-stop", label: "Stop Second Holder App", icon: UserX, danger: true, onClick: () => { setDetailId(null); setFamilyStop(item); } });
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
      {yearsFor ? <ExtraYearsDialog membership={yearsFor} onClose={() => setYearsFor(null)} /> : null}
      {upgradeFor ? <UpgradeDialog membership={upgradeFor} onClose={() => setUpgradeFor(null)} /> : null}
      {contactFor ? <ContactDialog membership={contactFor} onClose={() => setContactFor(null)} /> : null}
      {claiming ? <CardClaimDialog membership={claiming} onClose={() => setClaiming(null)} /> : null}
      {cardFor ? <CardQrSheet membership={cardFor} onClose={() => setCardFor(null)} /> : null}
      {servicing ? <CardServiceDialog membership={servicing} onClose={() => setServicing(null)} /> : null}
      {coding ? <AppCodeDialog membership={coding} onClose={() => setCoding(null)} /> : null}
      {familyCoding?.familyName ? <AppCodeDialog membership={familyCoding} second={familyCoding.familyName} onClose={() => setFamilyCoding(null)} /> : null}
      {familyStop ? <FamilyStopDialog membership={familyStop} onClose={() => setFamilyStop(null)} /> : null}
      <NoticeDialog open={codeProblem !== null} title="App code cannot be given" description={codeProblem ?? ""} onClose={() => setCodeProblem(null)} />
      <FilterBar search={search} onSearch={setSearch} searchLabel="Search memberships" searchPlaceholder="Customer name or card ID" filters={[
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
                    ...(detail.cardState ? [{ label: "Card issue", value: `${detail.cardState.issueNumber}${detail.cardState.stopped ? " (stopped, waiting for replacement)" : ""}` }] : []),
                    { label: "Activated", value: detail.activationDate ? formatDate(detail.activationDate) : null },
                    { label: "Card Pickup Date", value: detail.cardClaimDate ? `${formatDate(detail.cardClaimDate)}${detail.cardClaimKind === "deemed" ? " (deemed)" : ""}` : null },
                    { label: "Valid until", value: validUntilText(detail) },
                    ...(detail.termsVersion ? [{ label: "Terms of Use version", value: detail.termsVersion }] : []),
                    ...(detail.signatureReference ? [{ label: "Signature kept at", value: detail.signatureReference }] : []),
                    ...(canGiveCode && detail.appAccess ? [{ label: "App access", value: appAccessText(detail.appAccess) }] : []),
                    ...(canGiveCode && detail.familyName && detail.familyAccess ? [{ label: "Second cardholder app", value: `${detail.familyName}: ${appAccessText(detail.familyAccess)}` }] : []),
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
