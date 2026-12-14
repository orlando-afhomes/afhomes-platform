"use client";

import { useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { ArrowDownAZ, ArrowUpAZ, Ban, Clock, KeyRound, LayoutGrid, Pencil, Power, ShieldCheck, SlidersHorizontal, Trash2, UsersRound, type LucideIcon } from "lucide-react";
import type { Account, AccountStatus } from "@/modules/accounts/types";
import {
  useAccountPolicies,
  useAccounts,
  useAssignAccountRole,
  useDepartments,
  useRevokeAccountRole,
  useRequestPasswordReset,
  useRoleOptions,
  useStaff,
  useStaffPolicies,
  useUpdateAccount,
  useUpdateAccountStatus,
  useUpdateLinkedAccountStatus,
} from "@/data/queries";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { RoleBadge } from "@/shared/components/business/role-badge";
import { DataTable, type ColumnDef, type DataTableColumnMeta } from "@/shared/components/modern/data-table";
import { QueryState } from "@/shared/components/modern/query-state";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { AdminPage } from "@/shared/components/admin";
import { RowActionsMenu, type RowActionItem } from "@/shared/components/modern/row-menu";
import { StatusBadge, ToneBadge } from "@/shared/components/modern/status-badge";
import { AppAlert } from "@/shared/components/modern/app-alert";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { EMPTY } from "@/shared/lib/empty-value";
import type { AccountDialogMode } from "./account-dialogs";
import {
  accessRowAccountStatus,
  buildAccessRows,
  countPendingRows,
  filterAccessRows,
  parseAccessChip,
  type AccessChip,
  type AccessRow,
  type AccessSort,
} from "./staff-rows";
import { LINKED_ACCOUNT_ACTION_LABELS, confirmLinkedAccountStatus, linkedAccountActions } from "./staff-actions";
import { PurgeBulkButton, PurgeDialog, usePurgeSelection } from "../components/purge-button";
import { ReadOpenedRecord, useMarkRecordRead, useUnreadRows } from "../notifications/record-read";

const StaffDialogs = dynamic(() => import("./staff-dialogs").then(({ StaffDialogs }) =>
  function StaffRecordDialogs(props: React.ComponentProps<typeof StaffDialogs>) {
    return <>
      <StaffDialogs {...props} />
      {props.profileStaff ? <ReadOpenedRecord type="staff" id={props.profileStaff.id} /> : null}
      {props.open && props.editStaff ? <ReadOpenedRecord type="staff" id={props.editStaff.id} /> : null}
    </>;
  },
), { loading: () => null });

const AccountDialogs = dynamic(() => import("./account-dialogs").then(({ AccountDialogs }) =>
  function AccountRecordDialogs(props: React.ComponentProps<typeof AccountDialogs>) {
    return <>
      <AccountDialogs {...props} />
      {props.mode && props.selected ? <ReadOpenedRecord type="account" id={props.selected.id} /> : null}
    </>;
  },
), { loading: () => null });

// Narrow screens keep name, account status, and actions. Position, email,
// record type, and system roles stay in the employee profile and account dialogs.
const SHOW_FROM_SM: DataTableColumnMeta = { className: "tw:hidden tw:sm:table-cell" };
const SHOW_FROM_LG: DataTableColumnMeta = { className: "tw:hidden tw:lg:table-cell" };

const STATUS_FILTER_ITEMS = [
  { value: "all", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "suspended", label: "Suspended" },
];

/**
 * Staff & Access: one directory for employees and their account access, plus
 * accounts no staff record links to. Account columns, chips, and actions
 * need the Accounts module (Admin/Super Admin); every action is filtered by
 * the actor's policy and re-checked by the repository. "Add staff" lives in the
 * area page header, which passes `adding` down.
 */
export function StaffPage({
  embedded = false,
  adding = false,
  onAddingChange,
}: { embedded?: boolean; adding?: boolean; onAddingChange?: (adding: boolean) => void } = {}) {
  const { identity } = useDevIdentity();
  const access = useAccessSnapshot();
  const canManageAccounts = access.can("accounts", "view");
  const canEditStaff = access.can("staff", "edit") && access.operations.has("organization.staff.manage");
  const canPurge = access.operations.has("data.purge");
  const canDeleteStaff = canPurge && access.can("staff", "delete");
  const canEditAccount = access.can("accounts", "edit");
  const canDeleteAccount = canPurge && access.can("accounts", "delete");
  const departmentsQuery = useDepartments();
  // Role names for display and filtering; Staff holders see them without Roles management.
  const rolesQuery = useRoleOptions();
  const staffQuery = useStaff();
  const isRowUnread = useUnreadRows<AccessRow>((row) => row.kind === "employee" ? "staff" : "account");
  const markStaffRead = useMarkRecordRead("staff");
  const markAccountRead = useMarkRecordRead("account");
  const markRowRead = (row: AccessRow) => (row.kind === "employee" ? markStaffRead(row.staff.id) : markAccountRead(row.account.id));
  const staffPoliciesQuery = useStaffPolicies();
  const accountsQuery = useAccounts();
  const accountPoliciesQuery = useAccountPolicies();
  const updateLinkedStatus = useUpdateLinkedAccountStatus();
  const updateAccount = useUpdateAccount();
  const assignRole = useAssignAccountRole();
  const revokeRole = useRevokeAccountRole();
  const updateAccountStatus = useUpdateAccountStatus();
  const requestPasswordReset = useRequestPasswordReset();
  const [purging, setPurging] = useState<{ type: "staff" | "account"; id: string } | null>(null);
  const [resetNotice, setResetNotice] = useState<{ name: string; message: string } | null>(null);
  const { confirmRun, dialog: confirmDialog } = useConfirmRun();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const canSelectRows = usePurgeSelection();

  // The directory view is addressable: ?view=account opens the Account-only view
  // (used by the /admin/accounts compatibility route). Unknown values mean "all".
  const view = useSearchParams()?.get("view") ?? null;
  const [chip, setChip] = useState<AccessChip>(() => parseAccessChip(view));
  // The router can keep this page mounted (preserved state) while the URL changes,
  // so follow the URL whenever it changes, not just on first render.
  const [seenView, setSeenView] = useState(view);
  if (seenView !== view) {
    setSeenView(view);
    setChip(parseAccessChip(view));
    setSelected(new Set());
  }
  const selectChip = (value: AccessChip) => {
    setChip(value);
    setSelected(new Set());
    // Keep refresh and history consistent with the visible view without adding history entries.
    const url = new URL(window.location.href);
    if (value === "all") url.searchParams.delete("view");
    else url.searchParams.set("view", value);
    window.history.replaceState(window.history.state, "", url);
  };
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sort, setSort] = useState<AccessSort>("newest");
  const [editDialog, setEditDialog] = useState(false);
  const [editStaffId, setEditStaffId] = useState<string | null>(null);
  // A stale employee from an earlier edit must not leak into the add form.
  if (adding && editStaffId !== null) setEditStaffId(null);
  const [profileStaffId, setProfileStaffId] = useState<string | null>(null);
  const [accountMode, setAccountMode] = useState<AccountDialogMode>(null);
  const [accountId, setAccountId] = useState<string | null>(null);

  const staff = useMemo(() => staffQuery.data ?? [], [staffQuery.data]);
  const departments = useMemo(() => departmentsQuery.data ?? [], [departmentsQuery.data]);
  const roles = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const accounts = useMemo(() => (canManageAccounts ? (accountsQuery.data ?? []) : []), [canManageAccounts, accountsQuery.data]);
  const accountPolicies = canManageAccounts ? accountPoliciesQuery.data : undefined;
  const staffPolicies = staffPoliciesQuery.data;

  const rows = useMemo(
    () => buildAccessRows(staff, accounts, accountPolicies, staffPolicies, canManageAccounts),
    [staff, accounts, accountPolicies, staffPolicies, canManageAccounts],
  );

  const departmentItems = useMemo(
    () => [{ value: "all", label: "All departments" }, ...departments.map((dept) => ({ value: dept.id, label: dept.name }))],
    [departments],
  );
  const roleItems = useMemo(() => {
    const pool = deptFilter === "all" ? roles : roles.filter((role) => role.departmentId === deptFilter);
    return [{ value: "all", label: "All roles" }, ...pool.map((role) => ({ value: role.id, label: role.name }))];
  }, [roles, deptFilter]);

  const openAccount = useCallback((mode: AccountDialogMode, id: string | null) => {
    setProfileStaffId(null);
    setAccountId(id);
    setAccountMode(mode);
  }, []);
  const closeAccount = () => {
    setAccountMode(null);
    setAccountId(null);
  };

  const { mutateAsync: setAccountStatus } = updateAccountStatus;
  const { mutateAsync: setLinkedStatus } = updateLinkedStatus;
  const { mutateAsync: sendPasswordReset } = requestPasswordReset;

  const accountPolicyFor = useCallback((id: string) => accountPolicies?.accounts[id] ?? null, [accountPolicies]);

  const resetPassword = useCallback((account: Account) =>
    confirmRun({
      title: `Send a password reset email to ${account.displayName}?`,
      description: "Firebase sends a reset link to the account's email. The current password keeps working until the link is used.",
      confirmText: "Send Reset Email",
      action: async () => {
        const { message } = await sendPasswordReset(account.id);
        setResetNotice({ name: account.displayName, message });
      },
      successTitle: "Password reset requested.",
      errorTitle: "Password reset failed.",
    }), [confirmRun, sendPasswordReset]);

  const activate = useCallback((account: Account) =>
    confirmRun({
      title: `Activate ${account.displayName}?`,
      description: "The account gains access to its authorized modules immediately.",
      confirmText: "Activate",
      tone: "success",
      action: async () => {
        await setAccountStatus({ id: account.id, status: "active" });
      },
      successTitle: "Account activated.",
      errorTitle: "Activation failed.",
    }), [confirmRun, setAccountStatus]);

  const accountItems = useCallback((account: Account | null) => {
    const policy = account && accountPolicyFor(account.id);
    const items: { activate?: RowActionItem; roles?: RowActionItem; status?: RowActionItem; password?: RowActionItem } = {};
    if (!account || !policy) return items;
    if (canEditAccount && account.status === "pending" && policy.allowedStatuses.includes("active")) items.activate = { key: "activate", label: "Activate", tone: "success", variant: "success", icon: Power, onClick: () => activate(account) };
    if (canEditAccount && policy.canManageRoles) items.roles = { key: "roles", label: "System Roles", icon: ShieldCheck, variant: "indigo", onClick: () => openAccount("role", account.id) };
    if (canEditAccount && policy.allowedStatuses.length > 0) items.status = { key: "status", label: "Change Status", icon: SlidersHorizontal, variant: "warning", onClick: () => openAccount("status", account.id) };
    if (policy.canResetPassword) items.password = { key: "password", label: "Reset Password", icon: KeyRound, onClick: () => resetPassword(account) };
    return items;
  }, [accountPolicyFor, canEditAccount, activate, openAccount, resetPassword]);

  const staffActions = useCallback(({ staff: member, account, linkedAccount }: Extract<AccessRow, { kind: "employee" }>): RowActionItem[] => {
    const { roles, status, activate, password } = accountItems(account);
    const items = [roles, status].filter((item) => item !== undefined);
    if (canEditStaff) items.push({ key: "edit", label: "Edit", icon: Pencil, tone: "warning", variant: "warning", onClick: () => {
      setProfileStaffId(null);
      setEditStaffId(member.id);
      setEditDialog(true);
    } });
    if (activate) items.push(activate);
    if (password) items.push(password);
    // Without the full Accounts status dialog, reuse the Staff status shortcut.
    if (!status && canEditStaff && linkedAccount) {
      for (const next of linkedAccountActions(linkedAccount.allowedStatuses)) {
        items.push({
          key: next,
          label: LINKED_ACCOUNT_ACTION_LABELS[next].replace(" account", " Account"),
          tone: next === "active" ? "success" : "danger",
          variant: next === "active" ? "success" : "destructive",
          icon: next === "active" ? Power : Ban,
          onClick: () => confirmLinkedAccountStatus(confirmRun, member.displayName, next, () => setLinkedStatus({ staffId: member.id, status: next })),
        });
      }
    }
    if (canDeleteStaff && staffPolicies?.[member.id]?.canDelete) items.push({ key: "purge", label: "Delete Permanently", tone: "danger", variant: "destructive", icon: Trash2, onClick: () => setPurging({ type: "staff", id: member.id }) });
    return items;
  }, [accountItems, canEditStaff, canDeleteStaff, staffPolicies, confirmRun, setLinkedStatus]);

  const accountActions = useCallback((account: Account): RowActionItem[] => {
    const policy = accountPolicyFor(account.id);
    if (!policy || policy.linkedToStaff) return [];
    const items: RowActionItem[] = [];
    if (canEditAccount && policy.canEdit) items.push({ key: "edit", label: "Edit Account", icon: Pencil, tone: "warning", variant: "warning", onClick: () => openAccount("edit", account.id) });
    const { activate, roles, status, password } = accountItems(account);
    items.push(...[activate, roles, status, password].filter((item) => item !== undefined));
    if (canDeleteAccount && policy.canDelete) items.push({ key: "purge", label: "Delete Permanently", tone: "danger", variant: "destructive", icon: Trash2, onClick: () => setPurging({ type: "account", id: account.id }) });
    return items;
  }, [accountPolicyFor, accountItems, canEditAccount, canDeleteAccount, openAccount]);

  // Memoized: TanStack renders cell functions as components, so a new columns
  // array on every render would remount every cell (and its open dialogs/menus).
  const columns = useMemo<ColumnDef<AccessRow, unknown>[]>(() => {
    const roleById = (id: string | null) => (id ? (roles.find((role) => role.id === id) ?? null) : null);
    const departmentName = (id: string | null) => departments.find((dept) => dept.id === id)?.name ?? EMPTY;

    const renderActions = (row: AccessRow) => {
      const policy = row.account ? accountPolicyFor(row.account.id) : null;
      return (
        <div className="tw:flex tw:items-center tw:justify-end tw:gap-1">
          {policy?.restriction && !policy.canEdit ? (
            <Badge variant="outline" title={policy.restriction}>
              Protected
            </Badge>
          ) : null}
          <RowActionsMenu
            itemName={row.kind === "employee" ? row.staff.displayName : row.account.displayName}
            onOpen={() => row.kind === "employee" ? markStaffRead(row.staff.id) : markAccountRead(row.account.id)}
            extraItems={row.kind === "employee" ? staffActions(row) : accountActions(row.account)}
          />
        </div>
      );
    };

    const cols: ColumnDef<AccessRow, unknown>[] = [
      {
        id: "name",
        header: "Name",
        cell: ({ row: tableRow }) => {
          const row = tableRow.original;
          const name = row.kind === "employee" ? row.staff.displayName : row.account.displayName;
          const accountPolicy = row.account ? accountPolicyFor(row.account.id) : null;
          const isYou = row.kind === "employee" ? identity.staffId === row.staff.id : Boolean(accountPolicy?.canEdit && accountPolicy.restriction);
          return (
            <span className="tw:font-semibold">
              {name}
              {isYou ? <span className="tw:font-normal tw:text-muted-foreground"> (You)</span> : null}
            </span>
          );
        },
      },
    ];
    cols.push(
      {
        id: "department",
        header: "Department",
        meta: SHOW_FROM_LG,
        cell: ({ row }) => departmentName(row.original.kind === "employee" ? row.original.staff.departmentId : row.original.account.departmentId),
      },
      {
        id: "role",
        header: "Role",
        meta: SHOW_FROM_LG,
        cell: ({ row }) => {
          const record = row.original;
          if (record.kind === "account") return EMPTY;
          const role = roleById(record.staff.departmentRoleId);
          return role ? (
            <RoleBadge roleId={role.id} label={role.name} />
          ) : (
            <ToneBadge tone="warning">Unassigned</ToneBadge>
          );
        },
      },
    );
    cols.push(
      {
        id: "account",
        header: "Account",
        meta: SHOW_FROM_SM,
        cell: ({ row }) => {
          const status: AccountStatus | null = accessRowAccountStatus(row.original);
          return status ? <StatusBadge status={status} /> : EMPTY;
        },
      },
      {
        id: "employment",
        header: "Status",
        meta: SHOW_FROM_LG,
        cell: ({ row }) =>
          row.original.kind === "employee" ? <StatusBadge status={row.original.staff.status} /> : EMPTY,
      },
      {
        id: "actions",
        header: "Actions",
        cell: ({ row }) => renderActions(row.original),
      },
    );
    return cols;
  }, [accountPolicyFor, roles, departments, identity.staffId, staffActions, accountActions, markStaffRead, markAccountRead]);

  const filtered = useMemo(
    () =>
      filterAccessRows(
        rows,
        { chip: canManageAccounts ? chip : "all", search, departmentId: deptFilter, roleId: roleFilter, status: statusFilter },
        sort,
      ),
    [rows, canManageAccounts, chip, search, deptFilter, roleFilter, statusFilter, sort],
  );

  // Dialogs read current records, so they reflect each successful mutation.
  const editStaff = editStaffId ? (staff.find((member) => member.id === editStaffId) ?? null) : null;
  const profileRow = profileStaffId ? rows.find((row) => row.kind === "employee" && row.staff.id === profileStaffId) : null;
  const profile = profileRow?.kind === "employee" ? profileRow : null;
  const selectedAccount = accountId ? (accounts.find((account) => account.id === accountId) ?? null) : null;

  const loading =
    staffQuery.isLoading ||
    departmentsQuery.isLoading ||
    rolesQuery.isLoading ||
    (canManageAccounts && (accountsQuery.isLoading || accountPoliciesQuery.isLoading));
  const chips: Array<{ value: AccessChip; label: string; icon: LucideIcon }> = [
    { value: "all", label: "All", icon: LayoutGrid },
    { value: "employees", label: "Employees", icon: UsersRound },
    { value: "account", label: "Account only", icon: KeyRound },
    // No count until accounts load, so the chip never shows a false zero.
    { value: "pending", label: loading ? "Pending Approvals" : `Pending Approvals (${countPendingRows(rows)})`, icon: Clock },
  ];

  // A failed directory load reads as a retryable error, never as an empty directory.
  const listError =
    staffQuery.error ??
    departmentsQuery.error ??
    rolesQuery.error ??
    staffPoliciesQuery.error ??
    accountsQuery.error ??
    accountPoliciesQuery.error;
  const retryLists = () => {
    void staffQuery.refetch();
    void departmentsQuery.refetch();
    void rolesQuery.refetch();
    void staffPoliciesQuery.refetch();
    if (canManageAccounts) {
      void accountsQuery.refetch();
      void accountPoliciesQuery.refetch();
    }
  };

  const sortLabel = sort === "newest" ? "Sort A-Z" : sort === "asc" ? "Sort Z-A" : "Newest first";

  return (
    <AdminPage
      embedded={embedded}
      anyOf={["staff"]}
      title="Staff & Access"
      crumbs={[{ label: "Organization" }, { label: "Staff & Access" }]}
    >
        <FilterBar
          header={
            canManageAccounts ? (
              <div className="tw:flex tw:flex-wrap tw:gap-2" role="group" aria-label="Directory view">
                {chips.map((item) => (
                  <Button
                    key={item.value}
                    type="button"
                    size="sm"
                    variant={chip === item.value ? "default" : "outline"}
                    aria-pressed={chip === item.value}
                    className="tw:min-h-11 tw:gap-1.5 tw:rounded-full tw:px-3 tw:sm:min-h-8"
                    onClick={() => selectChip(item.value)}
                  >
                    <item.icon aria-hidden="true" className="tw:size-4" />
                    {item.label}
                  </Button>
                ))}
              </div>
            ) : undefined
          }
          search={search}
          onSearch={(value) => { setSearch(value); setSelected(new Set()); }}
          searchLabel={canManageAccounts ? "Search staff and accounts" : "Search staff"}
          filters={[
            {
              label: "Staff department filter",
              value: deptFilter,
              onChange: (next) => {
                setDeptFilter(next);
                setRoleFilter("all");
                setSelected(new Set());
              },
              options: departmentItems,
            },
            { label: "Staff role filter", value: roleFilter, onChange: (value) => { setRoleFilter(value); setSelected(new Set()); }, options: roleItems },
            { label: "Staff status filter", value: statusFilter, onChange: (value) => { setStatusFilter(value); setSelected(new Set()); }, options: STATUS_FILTER_ITEMS },
          ]}
        >
          <Button variant="outline" className="tw:h-11 tw:md:flex-none" onClick={() => setSort(sort === "newest" ? "asc" : sort === "asc" ? "desc" : "newest")} aria-label={sortLabel}>
            {sort === "desc" ? <ArrowUpAZ aria-hidden="true" /> : <ArrowDownAZ aria-hidden="true" />}
            {sortLabel}
          </Button>
        </FilterBar>
      <div className="tw:flex tw:justify-end">
        <PurgeBulkButton type="staff" ids={[...selected]} onDone={() => setSelected(new Set())} />
      </div>
      <QueryState isLoading={loading} error={listError} onRetry={retryLists}>
      <DataTable<AccessRow>
        caption="Staff and Access"
        data={filtered}
        columns={columns}
        isRowUnread={isRowUnread}
        getRowId={(row) => row.id}
        selection={canSelectRows ? { selected, onChange: setSelected, selectable: (row) => row.kind === "employee" } : undefined}
        emptyText={chip === "pending" && canManageAccounts ? "No pending accounts." : "No staff or accounts found."}
        onRowOpen={(row) => { markRowRead(row); if (row.kind === "employee") setProfileStaffId(row.staff.id); else openAccount("view", row.account.id); }}
        getRowLabel={(row) => `Open ${row.kind === "employee" ? row.staff.displayName : row.account.displayName}`}
      />
      </QueryState>
      <StaffDialogs
        open={editDialog || adding}
        editStaff={editStaff}
        profileStaff={profile?.staff ?? null}
        profileActions={profile ? staffActions(profile) : []}
        profileAccount={profile?.account}
        profileAccountPolicy={profile?.account ? accountPolicyFor(profile.account.id) : null}
        onCloseForm={() => {
          setEditDialog(false);
          onAddingChange?.(false);
        }}
        onCloseProfile={() => setProfileStaffId(null)}
      />
      {purging ? (
        <PurgeDialog
          type={purging.type}
          recordId={purging.id}
          open
          onClose={() => setPurging(null)}
          onDone={() => {
            if (purging.type === "staff" && profileStaffId === purging.id) setProfileStaffId(null);
            if (purging.type === "account" && accountId === purging.id) closeAccount();
            setPurging(null);
            void staffQuery.refetch();
          }}
        />
      ) : null}
      {canManageAccounts ? (
        <AccountDialogs
          mode={accountMode}
          selected={selectedAccount}
          viewActions={accountMode === "view" && selectedAccount ? accountActions(selectedAccount) : []}
          policy={selectedAccount ? accountPolicyFor(selectedAccount.id) : null}
          close={closeAccount}
          onUpdate={(id, data) => updateAccount.mutateAsync({ id, ...data })}
          onAssign={(id, role) => assignRole.mutateAsync({ id, role })}
          onRevoke={(id, role) => revokeRole.mutateAsync({ id, role })}
          onUpdateStatus={(id, status) => updateAccountStatus.mutateAsync({ id, status })}
        />
      ) : null}
      {confirmDialog}
      <AppAlert
        open={resetNotice !== null}
        title="Password reset requested"
        description={resetNotice ? `${resetNotice.name}: ${resetNotice.message}` : ""}
        confirmText="Done"
        onConfirm={() => setResetNotice(null)}
        onClose={() => setResetNotice(null)}
      />
    </AdminPage>
  );
}
