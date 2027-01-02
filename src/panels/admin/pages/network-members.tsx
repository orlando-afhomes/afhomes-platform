"use client";

import { useUnreadRows } from "../notifications/record-read";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDownAZ, ArrowUpAZ, CalendarClock, CircleX, Hourglass } from "lucide-react";
import type { OrgMember } from "@/modules/organization/types";
import type { TableOrder } from "@/shared/lib/table-order";
import type { AccreditationRecord } from "@/modules/accreditation/types";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { useAccreditations, useChangeSalesNetworkMemberStatus, useDeleteSalesNetworkMember, useIssuePendingAccreditation, useMembers } from "@/data/queries";
import { designationLabel, resolveAccreditationDisplay, teamDisplayName } from "@/modules/sales-network/display";
import { resolveRenewTarget, buildMemberMenuProps, memberDeleteBlock, memberDeleteConfirmation } from "../actions/sales-network";
import { ConfirmDialog, NoticeDialog } from "@/shared/components/modern/confirm-dialog";
import { formatDate } from "@/shared/lib/format-date";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { PageContainer } from "@/shared/components/modern/page-container";
import { PageHeader } from "@/shared/components/modern/page-header";
import { QueryState } from "@/shared/components/modern/query-state";
import { DataTable, type ColumnDef, type DataTableColumnMeta } from "@/shared/components/modern/data-table";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { AdminPage, AdminStatCard, AdminStatGrid } from "@/shared/components/admin";
import { getCurrentAccreditationRecord, renewalReminder } from "@/modules/accreditation/eligibility";
import { ACCREDITATION_REMINDER_LABELS, manilaToday, type AccreditationReminder } from "@/modules/accreditation/dates";
import { ReportExport, type ReportColumn } from "../components/report-shell";
import { RenewDialog } from "../components/renew-dialog";
import { humanize } from "@/shared/lib/humanize";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { Button } from "@/shared/ui/button";
import { RowActionsMenu } from "@/shared/components/modern/row-menu";
import { AccreditationBadge, AccreditationChangeHost, type AccreditationChangeTarget } from "../components/status-action";
import { DesignationBadge } from "@/shared/components/business/designation-badge";
import { AccreditedSellerDialog } from "./seller-dialog";
import { useSellerReset } from "../components/seller-reset";
import { PurgeBulkButton, PurgeDialog, usePurgeSelection } from "../components/purge-button";

const SalesNetworkMemberDialogs = dynamic(() => import("./member-dialogs").then((mod) => mod.SalesNetworkMemberDialogs), {
  loading: () => null,
});

// Narrow screens keep name, accreditation, and actions so the accreditation
// control stays reachable; the other columns appear as the screen widens.
const FROM_SM: DataTableColumnMeta = { className: "tw:hidden tw:sm:table-cell" };
const FROM_MD: DataTableColumnMeta = { className: "tw:hidden tw:md:table-cell" };
const FROM_LG: DataTableColumnMeta = { className: "tw:hidden tw:lg:table-cell" };

const withAll = (label: string, items: Array<{ value: string; label: string }>) => [{ value: "all", label }, ...items];
const DESIGNATION_ITEMS = withAll("All positions", ["SVD", "SSM", "SM", "OST"].map((value) => ({ value, label: designationLabel(value) })));
const STATUS_ITEMS = withAll("All statuses", [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "suspended", label: "Suspended" },
]);
const ACCREDITATION_ITEMS = withAll("All accreditation", [
  { value: "pending", label: "Pending" },
  { value: "accredited", label: "Accredited" },
  { value: "expired", label: "Expired" },
  { value: "suspended", label: "Suspended" },
  { value: "ended", label: "Ended" },
  { value: "cancelled", label: "Cancelled" },
  { value: "none", label: "No record" },
  { value: "renewal_due", label: "Renewal due" },
  { value: "expired_grace", label: "Expired, in grace" },
  { value: "closed_not_renewed", label: "Closed, not renewed" },
]);
const isReminder = (value: string): value is AccreditationReminder => value in ACCREDITATION_REMINDER_LABELS;
type MemberFileRow = { member: OrgMember; team: string; record: AccreditationRecord | null; accreditation: string; reminder: AccreditationReminder | null };
/** Work details only: no phone number, email address, birth date or home address. */
const FILE_COLUMNS: ReportColumn<MemberFileRow>[] = [
  { header: "Name", value: (row) => row.member.displayName },
  { header: "Accreditation Number", value: (row) => row.member.aaNumber ?? "" },
  { header: "Position", value: (row) => designationLabel(row.member.designation) },
  { header: "Seller Type", value: (row) => (row.record ? designationLabel(row.record.classification) : "") },
  { header: "Team", value: (row) => row.team },
  { header: "Member Status", value: (row) => humanize(row.member.status) },
  { header: "Accreditation", value: (row) => row.accreditation },
  { header: "Valid Until", value: (row) => (row.record?.expiryDate ? formatDate(row.record.expiryDate) : "") },
  { header: "Renewal", value: (row) => (row.reminder ? ACCREDITATION_REMINDER_LABELS[row.reminder] : "") },
];

/** Newest membership event first; suspended and inactive members rise ahead on the same date. */
const MEMBER_ORDER: TableOrder<OrgMember> = {
  date: (row) => row.parentHistory?.at(-1)?.changedAt ?? null,
  attention: (row) => (row.status === "suspended" ? 2 : row.status === "inactive" ? 1 : 0),
};

/** The area page owns "Add IST" and "Add OST" in the page header and passes the open dialog down. */
export function SalesNetworkMembersPage({
  embedded = false,
  accreditedMode = null,
  onAccreditedModeChange,
}: {
  embedded?: boolean;
  accreditedMode?: "IST" | "OST" | null;
  onAccreditedModeChange?: (mode: "IST" | "OST" | null) => void;
} = {}) {
  const router = useRouter();
  const { identity } = useDevIdentity();
  const access = useAccessSnapshot();
  const membersQuery = useMembers();
  const isRowUnread = useUnreadRows("member");
  const accreditationsQuery = useAccreditations();
  const { confirmRun, dialog: confirmDialog } = useConfirmRun();
  const { canReset, resetPassword, resetNotice } = useSellerReset(confirmRun);

  const requested = useSearchParams()?.get("accreditation");
  const [search, setSearch] = useState("");
  const [designationFilter, setDesignationFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [teamFilter, setTeamFilter] = useState("all");
  const [accreditationFilter, setAccreditationFilter] = useState(() => ACCREDITATION_ITEMS.find((item) => item.value === requested)?.value ?? "all");
  const [sort, setSort] = useState<"newest" | "asc" | "desc">("newest");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const canSelectRows = usePurgeSelection();

  const [editMember, setEditMember] = useState<OrgMember | null>(null);
  const [transferMember, setTransferMember] = useState<OrgMember | null>(null);
  const [accreditMember, setAccreditMember] = useState<OrgMember | null>(null);
  const [accreditationChange, setAccreditationChange] = useState<AccreditationChangeTarget | null>(null);
  const [purgingMember, setPurgingMember] = useState<OrgMember | null>(null);
  const [purgeBlock, setPurgeBlock] = useState<string | null>(null);
  const [renewTarget, setRenewTarget] = useState<{ record: AccreditationRecord; memberName: string } | null>(null);
  const { mutateAsync: changeStatus } = useChangeSalesNetworkMemberStatus();
  const { mutateAsync: deleteMember } = useDeleteSalesNetworkMember();
  const issuePending = useIssuePendingAccreditation();

  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data]);

  const canManage = access.can("sales-network-members", "edit");
  const canTransfer = access.can("sales-network-members", "edit");
  const canChangeStatus = access.can("sales-network-members", "delete");
  const canEditAccreditation = identity.status === "active" && identity.roles.some((role) => role === "super_admin" || role === "admin");
  const canRenew = identity.status === "active" && identity.roles.some((role) => role === "super_admin" || role === "admin");
  const isAdmin = identity.roles.some((role) => role === "super_admin" || role === "admin");
  const canPurge = usePurgeSelection();
  const canDelete = isAdmin && identity.status === "active";

  const accreditationRecordsByMember = useMemo(() => {
    const map = new Map<string, AccreditationRecord[]>();
    const records = accreditationsQuery.data ?? [];
    for (const member of members) {
      map.set(
        member.id,
        records.filter((record) => record.memberId === member.id),
      );
    }
    return map;
  }, [accreditationsQuery.data, members]);

  const today = manilaToday();
  const reminders = useMemo(() => new Map(members.map((member) => [member.id, renewalReminder(accreditationRecordsByMember.get(member.id), today)])), [members, accreditationRecordsByMember, today]);
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return members
      .filter((member) => {
        if (designationFilter !== "all" && member.designation !== designationFilter) return false;
        if (statusFilter !== "all" && member.status !== statusFilter) return false;
        if (teamFilter !== "all" && teamDisplayName(member, members) !== teamFilter) return false;
        if (accreditationFilter !== "all") {
          const state = resolveAccreditationDisplay(accreditationRecordsByMember.get(member.id));
          if (isReminder(accreditationFilter) && reminders.get(member.id) !== accreditationFilter) return false;
          if (accreditationFilter === "none" && state.kind !== "none") return false;
          if (accreditationFilter === "pending" && !(state.kind === "action" && state.value === "pending")) return false;
          if (accreditationFilter === "accredited" && !(state.kind === "action" && state.value === "active")) return false;
          if (accreditationFilter === "expired" && !(state.kind === "static" && state.label === "Expired")) return false;
          if (accreditationFilter === "suspended" && !(state.kind === "static" && state.label === "Suspended")) return false;
          if (accreditationFilter === "ended" && !(state.kind === "static" && (state.label === "Ended" || state.label.startsWith("Ending on ")))) return false;
          if (accreditationFilter === "cancelled" && !(state.kind === "static" && state.label === "Cancelled")) return false;
        }
        // An old AA number from the AA Number History finds the member under the current number (doc 03 section 5.2.1).
        const oldNumberMatches = (accreditationRecordsByMember.get(member.id) ?? []).some((record) => record.aaNumberHistory?.some((entry) => entry.aaNumber.toLowerCase().includes(term)));
        return term === "" || member.displayName.toLowerCase().includes(term) || (member.aaNumber ?? "").toLowerCase().includes(term) || oldNumberMatches;
      })
      .sort((a, b) => (sort === "asc" ? 1 : sort === "desc" ? -1 : 0) * a.displayName.localeCompare(b.displayName));
  }, [members, search, designationFilter, statusFilter, teamFilter, accreditationFilter, accreditationRecordsByMember, reminders, sort]);

  const canOversee = access.operations.has("sales-network.oversight");
  const reminderCount = (reminder: AccreditationReminder) => [...reminders.values()].filter((value) => value === reminder).length;
  const fileRows = useMemo<MemberFileRow[]>(() => filtered.map((member) => {
    const records = accreditationRecordsByMember.get(member.id) ?? [];
    const state = resolveAccreditationDisplay(records);
    const accreditation = state.kind === "static" ? state.label : state.kind === "none" ? "No record" : state.kind === "ambiguous" ? "Review records" : state.value === "active" ? "Accredited" : humanize(state.value);
    return { member, team: teamDisplayName(member, members), record: getCurrentAccreditationRecord(records), accreditation, reminder: reminders.get(member.id) ?? null };
  }), [filtered, members, accreditationRecordsByMember, reminders]);

  const teamItems = useMemo(
    () => withAll("All teams", Array.from(new Set(members.map((member) => teamDisplayName(member, members)))).sort().map((team) => ({ value: team, label: team }))),
    [members],
  );

  // Memoized: TanStack renders cell functions as components, so a new columns
  // array on every render would remount every cell (and its open menus).
  const columns = useMemo<ColumnDef<OrgMember, unknown>[]>(() => {
    const toggleStatus = (record: OrgMember) => {
      const reactivate = record.status !== "active";
      confirmRun({
        title: reactivate ? `Reactivate ${record.displayName}?` : `Deactivate ${record.displayName}?`,
        description: reactivate
          ? "The member and the seller sign-in will be restored. An account deactivated for another reason is not turned on by this action."
          : isAdmin
            ? "The member will stop selling, and the seller sign-in will be turned off unless the login also has another active role. Office access stays."
            : "The member will stop selling. Their sign-in stays on so they can view their records.",
        confirmText: reactivate ? "Reactivate" : "Deactivate",
        danger: !reactivate, tone: reactivate ? "success" : "destructive",
        action: () => changeStatus({ id: record.id, status: reactivate ? "active" : "inactive" }),
        successTitle: reactivate ? "Member reactivated." : "Member deactivated.",
        successDescription: `${record.displayName} is now ${reactivate ? "Active" : "Inactive"}.`,
        errorTitle: "Status update failed.",
      });
    };
    const accreditation = (record: OrgMember) => <AccreditationBadge records={accreditationRecordsByMember.get(record.id)} />;
    return [
      {
        id: "displayName",
        header: "Name",
        cell: ({ row }) => (
          <span className="tw:font-semibold">{row.original.displayName}</span>
        ),
      },
      {
        id: "designation",
        header: "Position",
        meta: FROM_MD,
        cell: ({ row }) => <DesignationBadge designation={row.original.designation} full />,
      },
      { id: "team", header: "Team", meta: FROM_LG, cell: ({ row }) => teamDisplayName(row.original, members) },
      { id: "accreditationStatus", header: "Accreditation", cell: ({ row }) => accreditation(row.original) },
      { id: "status", header: "Status", meta: FROM_SM, cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      {
        id: "actions",
        header: "Actions",
        cell: ({ row }) => {
          const record = row.original;
          const records = accreditationRecordsByMember.get(record.id);
          const renew = resolveRenewTarget(records);
          const display = resolveAccreditationDisplay(records);
          const menu = buildMemberMenuProps(
            record,
            {
              canManage,
              canTransfer,
              canChangeStatus: canChangeStatus && (record.id !== identity.memberId || isAdmin),
              canResetPassword: canReset(record),
              canReactivate: isAdmin,
              canEditAccreditation,
              canRenew,
              accreditationNone: display.kind === "none",
              renewalAllowed: renew.open,
              canDelete,
              canPurge,
              accreditationEditable: display.kind === "action" ? display.value : null,
            },
            {
              onEdit: () => setEditMember(record),
              onTransfer: () => setTransferMember(record),
              onChangeStatus: () => toggleStatus(record),
              onResetPassword: () => resetPassword(record),
              onDelete: canDelete
                ? () => {
                    const block = memberDeleteBlock(record, members, identity.memberId);
                    if (block) setPurgeBlock(block);
                    else confirmRun(memberDeleteConfirmation(record, () => deleteMember(record.id)));
                  }
                : undefined,
              onDeletePermanently: canPurge ? () => setPurgingMember(record) : undefined,
              onSetAccreditation: () => setAccreditMember(record),
              onAccreditationChange: display.kind === "action"
                ? (requested) => setAccreditationChange({ recordId: display.recordId, current: display.value, requested, memberName: record.displayName, aaNumber: record.aaNumber ?? null })
                : undefined,
              onRenew: renew.record ? () => setRenewTarget({ record: renew.record as AccreditationRecord, memberName: record.displayName }) : undefined,
            },
          );
          return <RowActionsMenu {...menu} />;
        },
      },
    ];
  }, [members, accreditationRecordsByMember, canEditAccreditation, canDelete, canPurge, canRenew, canManage, canTransfer, canChangeStatus, isAdmin, identity, changeStatus, deleteMember, confirmRun, canReset, resetPassword, setEditMember, setTransferMember, setAccreditMember, setRenewTarget, setAccreditationChange]);

  if (!access.can("sales-network-members", "view")) {
    return (
      <PageContainer>
        <PageHeader title="Access Restricted" description="This account does not have access to Sales Network." />
      </PageContainer>
    );
  }

  const sortLabel = sort === "newest" ? "Sort A-Z" : sort === "asc" ? "Sort Z-A" : "Newest first";

  return (
    <AdminPage
      embedded={embedded}
      anyOf={["sales-network-members"]}
      title="Sales Network Members"
      crumbs={[{ label: "Sales Network" }, { label: "Members" }]}
    >
      {canOversee ? (
        <AdminStatGrid columns={3}>
          <AdminStatCard label="Renewal Due" value={reminderCount("renewal_due").toLocaleString()} icon={CalendarClock} tone="warning" loading={accreditationsQuery.isLoading} error={accreditationsQuery.error} />
          <AdminStatCard label="Expired, In Grace" value={reminderCount("expired_grace").toLocaleString()} icon={Hourglass} tone="accent" loading={accreditationsQuery.isLoading} error={accreditationsQuery.error} />
          <AdminStatCard label="Closed, Not Renewed" value={reminderCount("closed_not_renewed").toLocaleString()} icon={CircleX} tone="danger" loading={accreditationsQuery.isLoading} error={accreditationsQuery.error} />
        </AdminStatGrid>
      ) : null}
      <FilterBar
        search={search}
        onSearch={(value) => { setSearch(value); setSelected(new Set()); }}
        searchLabel="Search members" searchPlaceholder="Member name"
        filters={[
          { label: "Position filter", value: designationFilter, onChange: (value) => { setDesignationFilter(value); setSelected(new Set()); }, options: DESIGNATION_ITEMS },
          { label: "Status filter", value: statusFilter, onChange: (value) => { setStatusFilter(value); setSelected(new Set()); }, options: STATUS_ITEMS },
          { label: "Team filter", value: teamFilter, onChange: (value) => { setTeamFilter(value); setSelected(new Set()); }, options: teamItems },
          { label: "Accreditation status filter", value: accreditationFilter, onChange: (value) => { setAccreditationFilter(value); setSelected(new Set()); }, options: ACCREDITATION_ITEMS },
        ]}
      >
        <Button variant="outline" className="tw:h-11 tw:md:flex-none" onClick={() => setSort(sort === "newest" ? "asc" : sort === "asc" ? "desc" : "newest")} aria-label={sortLabel}>
          {sort === "desc" ? <ArrowUpAZ aria-hidden="true" /> : <ArrowDownAZ aria-hidden="true" />}
          {sortLabel}
        </Button>
        {canOversee && access.can("reports", "view") ? <ReportExport report="Sales Network Members" fileName="sales-network-members" label="Download List" columns={FILE_COLUMNS} rows={fileRows} range={null} disabled={membersQuery.isLoading || accreditationsQuery.isLoading} /> : null}
      </FilterBar>
      <div className="tw:flex tw:justify-end">
        <PurgeBulkButton type="member" ids={[...selected]} onDone={() => setSelected(new Set())} />
      </div>
      <QueryState
        isLoading={membersQuery.isLoading || accreditationsQuery.isLoading}
        error={membersQuery.error ?? accreditationsQuery.error}
        onRetry={() => void Promise.all([membersQuery.refetch(), accreditationsQuery.refetch()])}
      >
        <DataTable<OrgMember>
          isRowUnread={isRowUnread}
          caption="Sales Network Members"
          orderBy={sort === "newest" ? MEMBER_ORDER : undefined}
          data={filtered}
          columns={columns}
          getRowId={(member) => member.id}
          selection={canSelectRows ? { selected, onChange: setSelected } : undefined}
          emptyText="No members found."
          onRowOpen={(record) => router.push(`/admin/sales-network/members/${record.aaNumber ?? record.id}`)}
        />
      </QueryState>
      <SalesNetworkMemberDialogs
        editMember={editMember}
        transferMember={transferMember}
        onCloseEdit={() => setEditMember(null)}
        onCloseTransfer={() => setTransferMember(null)}
        canChangeDesignation={access.can("accounts", "edit")}
      />
      {accreditedMode ? (
        <AccreditedSellerDialog
          mode={accreditedMode}
          open
          onClose={() => onAccreditedModeChange?.(null)}
          onCreated={() => onAccreditedModeChange?.(null)}
        />
      ) : null}
      {confirmDialog}
      {resetNotice}
      <NoticeDialog open={purgeBlock !== null} title="Deletion unavailable" description={purgeBlock ?? ""} onClose={() => setPurgeBlock(null)} />
      {purgingMember ? <PurgeDialog type="member" recordId={purgingMember.id} open onClose={() => setPurgingMember(null)} onDone={() => setPurgingMember(null)} /> : null}
      <AccreditationChangeHost target={accreditationChange} onClose={() => setAccreditationChange(null)} />
      <ConfirmDialog
        open={accreditMember !== null}
        title="Create Pending Accreditation"
        description={`Create a pending accreditation with automatic accreditation number issuance for seller ${accreditMember?.displayName ?? ""}?`}
        confirmText="Create"
        pending={issuePending.isPending}
        onConfirm={() => {
          const target = accreditMember;
          if (!target) return;
          void issuePending.mutateAsync(target.id).then(
            (created) => {
              setAccreditMember(null);
              toast.success("Pending accreditation created.", {
                description: `Issued ${created.aaNumber ?? "accreditation number"}. Accreditation stays Pending until approval.`,
              });
            },
            (err: unknown) => {
              setAccreditMember(null);
              notify.actionError(err, "Creation failed.");
            },
          );
        }}
        onClose={() => setAccreditMember(null)}
      />
      {renewTarget ? <RenewDialog record={renewTarget.record} memberName={renewTarget.memberName} onClose={() => setRenewTarget(null)} /> : null}
    </AdminPage>
  );
}
