"use client";

import { EMPTY } from "@/shared/lib/empty-value";
import { useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowDownAZ, ArrowUpAZ, Pencil, Trash2 } from "lucide-react";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { PurgeDialog, usePurgeSelection } from "../components/purge-button";
import type { DepartmentRole } from "@/modules/organization/types";
import type { BuiltInRoleAccess } from "@/data/contracts/role-access";
import { useBuiltInRoleAccess, useDepartments, useDepartmentRoles, useRoleOptions, useStaff } from "@/data/queries";
import { DataTable, type ColumnDef, type DataTableColumnMeta } from "@/shared/components/modern/data-table";
import { QueryState } from "@/shared/components/modern/query-state";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { AdminPage } from "@/shared/components/admin";
import { RowActionsMenu, type RowActionItem } from "@/shared/components/modern/row-menu";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { ReadOpenedRecord, unreadRowProps, useMarkRecordRead, useUnreadRows } from "../notifications/record-read";

const STATUS_FILTER_ITEMS = [
  { value: "all", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "deactivated", label: "Deactivated" },
];

// The narrow table keeps name, status, and row actions on screen; department,
// modules, and staff counts stay available in the role details dialog.
const HIDE_BELOW_SM: DataTableColumnMeta = { className: "tw:hidden tw:sm:table-cell" };
const HIDE_BELOW_LG: DataTableColumnMeta = { className: "tw:hidden tw:lg:table-cell" };

const RoleDialogs = dynamic(() => import("./role-dialogs").then(({ RoleDialogs }) =>
  function DepartmentRoleRecordDialogs(props: React.ComponentProps<typeof RoleDialogs>) {
    return <>
      <RoleDialogs {...props} />
      {props.viewRole ? <ReadOpenedRecord type="department-role" id={props.viewRole.id} /> : null}
      {props.open && props.editRole ? <ReadOpenedRecord type="department-role" id={props.editRole.id} /> : null}
    </>;
  },
), { loading: () => null });
const BuiltInRoleAccessDialog = dynamic(() => import("./role-dialogs").then(({ BuiltInRoleAccessDialog }) =>
  function BuiltInRoleRecordDialog(props: React.ComponentProps<typeof BuiltInRoleAccessDialog>) {
    return <>
      <BuiltInRoleAccessDialog {...props} />
      {props.role ? <ReadOpenedRecord type="system-role" id={props.role.role} /> : null}
    </>;
  },
), { loading: () => null });

/** The area page owns "Create role" in the page header and passes `creating` down. */
export function RolesPage({
  embedded = false,
  creating = false,
  onCreatingChange,
}: { embedded?: boolean; creating?: boolean; onCreatingChange?: (creating: boolean) => void } = {}) {
  const rolesQuery = useDepartmentRoles();
  const roleOptionsQuery = useRoleOptions();
  const departmentsQuery = useDepartments();
  const staffQuery = useStaff();
  const builtInQuery = useBuiltInRoleAccess();
  const [purging, setPurging] = useState<DepartmentRole | null>(null);
  const isRowUnread = useUnreadRows("department-role");
  const markRead = useMarkRecordRead("department-role");
  const isBuiltInUnread = useUnreadRows<BuiltInRoleAccess>("system-role", (role) => role.role);

  const [search, setSearch] = useState("");
  const [accessRole, setAccessRole] = useState<BuiltInRoleAccess | null>(null);
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortAsc, setSortAsc] = useState(true);
  const [editDialog, setEditDialog] = useState(false);
  const [editRole, setEditRole] = useState<DepartmentRole | null>(null);
  const [viewRole, setViewRole] = useState<DepartmentRole | null>(null);
  // A stale role from an earlier edit must not leak into the create form.
  if (creating && editRole !== null) setEditRole(null);

  const roles = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const departments = useMemo(() => departmentsQuery.data ?? [], [departmentsQuery.data]);
  const staff = useMemo(() => staffQuery.data ?? [], [staffQuery.data]);
  const manageable = useMemo(
    () => new Set((roleOptionsQuery.data ?? []).filter((role) => role.manageable).map((role) => role.id)),
    [roleOptionsQuery.data],
  );

  const departmentItems = useMemo(
    () => [{ value: "all", label: "All departments" }, ...departments.map((dept) => ({ value: dept.id, label: dept.name }))],
    [departments],
  );

  // Memoized so the table does not reset its page on unrelated renders.
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return roles
      .filter((role) => {
        if (departmentFilter !== "all" && role.departmentId !== departmentFilter) return false;
        if (statusFilter !== "all" && role.status !== statusFilter) return false;
        return term === "" || role.name.toLowerCase().includes(term);
      })
      .sort((a, b) => (sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)));
  }, [roles, departmentFilter, statusFilter, search, sortAsc]);

  const access = useAccessSnapshot();
  const canEdit = access.can("roles", "edit") && access.operations.has("organization.roles.manage");
  const canPurge = usePurgeSelection();
  const roleActions = useCallback((record: DepartmentRole): RowActionItem[] => {
    if (!manageable.has(record.id)) return [];
    const items: RowActionItem[] = [];
    if (canEdit) items.push({ key: "edit", label: "Edit Role", icon: Pencil, tone: "warning", variant: "warning", onClick: () => {
      setViewRole(null);
      setEditRole(record);
      setEditDialog(true);
    } });
    if (canPurge) items.push({ key: "purge", label: "Delete Permanently", icon: Trash2, tone: "danger", variant: "destructive", onClick: () => setPurging(record) });
    return items;
  }, [manageable, canEdit, canPurge]);

  // Memoized: TanStack renders cell functions as components, so a new columns
  // array on every render would remount every cell (and its open dialogs).
  const columns = useMemo<ColumnDef<DepartmentRole, unknown>[]>(() => {
    const departmentName = (departmentId: string) =>
      departments.find((item) => item.id === departmentId)?.name ?? EMPTY;
    return [
      {
        id: "name",
        header: "Name",
        cell: ({ row }) => (
          <span className="tw:font-semibold">{row.original.name}</span>
        ),
      },
      { id: "department", header: "Department", meta: HIDE_BELOW_SM, cell: ({ row }) => departmentName(row.original.departmentId) },
      {
        id: "modules",
        header: "Modules",
        meta: HIDE_BELOW_LG,
        cell: ({ row }) => row.original.moduleIds.filter((id) => !id.startsWith("op:")).length,
      },
      {
        id: "assigned",
        header: "Staff",
        meta: HIDE_BELOW_LG,
        cell: ({ row }) => staff.filter((member) => member.departmentRoleId === row.original.id).length,
      },
      { id: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      {
        id: "actions",
        header: "Actions",
        cell: ({ row }) => {
          const record = row.original;
          // Protected or out-of-scope roles show no actions; the repository rejects them too.
          if (!manageable.has(record.id)) {
            return (
              <div className="tw:flex tw:justify-end">
                <Badge variant="outline" title="Your access does not cover this role.">
                  {record.isProtected ? "Protected" : "Restricted"}
                </Badge>
              </div>
            );
          }
          return (
            <RowActionsMenu
              itemName={record.name}
              onOpen={() => markRead(record.id)}
              extraItems={roleActions(record)}
            />
          );
        },
      },
    ];
  }, [departments, staff, manageable, roleActions, markRead]);

  const sortLabel = sortAsc ? "Sort A-Z" : "Sort Z-A";

  // A failed directory load reads as a retryable error, never as an empty table.
  const listError = rolesQuery.error ?? roleOptionsQuery.error ?? departmentsQuery.error ?? staffQuery.error;
  const retryLists = () => {
    void rolesQuery.refetch();
    void roleOptionsQuery.refetch();
    void departmentsQuery.refetch();
    void staffQuery.refetch();
  };

  return (
    <AdminPage
      embedded={embedded}
      anyOf={["roles"]}
      title="Roles & Permissions"
      crumbs={[{ label: "Organization" }, { label: "Roles & Permissions" }]}
    >
      <FilterBar
        search={search}
        onSearch={setSearch}
        searchLabel="Search roles"
        filters={[
          { label: "Role department filter", value: departmentFilter, onChange: setDepartmentFilter, options: departmentItems },
          { label: "Role status filter", value: statusFilter, onChange: setStatusFilter, options: STATUS_FILTER_ITEMS },
        ]}
      >
        <Button variant="outline" className="tw:h-11 tw:md:flex-none" onClick={() => setSortAsc((value) => !value)} aria-label={sortLabel}>
          {sortAsc ? <ArrowDownAZ aria-hidden="true" /> : <ArrowUpAZ aria-hidden="true" />}
          {sortLabel}
        </Button>
      </FilterBar>
      {builtInQuery.isError ? (
        <p className="tw:text-sm tw:text-muted-foreground">Built-in role access could not be loaded.</p>
      ) : builtInQuery.data ? (
        <section aria-label="Built-in roles" className="tw:flex tw:flex-col tw:gap-2">
          <div className="tw:flex tw:flex-col tw:gap-0.5">
            <h2 className="tw:text-sm tw:font-semibold">Built-in roles</h2>
            <p className="tw:text-xs tw:text-muted-foreground">View, Create, Edit and Delete per module. The Super Administrator is locked.</p>
          </div>
          <div className="tw:grid tw:grid-cols-1 tw:gap-2 tw:sm:grid-cols-2 tw:xl:grid-cols-3">
            {builtInQuery.data.roles.map((role) => {
              const unread = isBuiltInUnread(role);
              return (
                <div key={role.role} className="tw:flex tw:items-center tw:justify-between tw:gap-2 tw:rounded-xl tw:border tw:border-border tw:bg-card tw:p-3 tw:data-[unread]:bg-(--color-brand-soft)/70" data-unread={unread || undefined}>
                  <div className="tw:flex tw:flex-col">
                    <span className="tw:text-sm tw:font-medium">
                      {unread ? <span aria-hidden="true" className="tw:mr-2 tw:inline-block tw:size-2 tw:rounded-full tw:bg-destructive tw:align-middle" /> : null}
                      {role.label}
                    </span>
                    <span className="tw:text-xs tw:text-muted-foreground">
                      {role.locked ? "Full access, locked" : role.saved ? "Saved access" : "Day-one defaults"}
                    </span>
                  </div>
                  <Button type="button" variant="outline" size="sm" className="tw:min-h-11 tw:sm:min-h-8" {...unreadRowProps(unread)} onClick={() => setAccessRole(role)}>
                    {role.locked || !role.editable ? "View access" : "Edit access"}
                  </Button>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
      <QueryState
        isLoading={rolesQuery.isLoading || departmentsQuery.isLoading || staffQuery.isLoading}
        error={listError}
        onRetry={retryLists}
      >
      <DataTable<DepartmentRole>
        caption="Roles"
        data={filtered}
        columns={columns}
        isRowUnread={isRowUnread}
        getRowId={(role) => role.id}
        emptyText="No roles found."
        onRowOpen={(role) => { markRead(role.id); setViewRole(role); }}
      />
      </QueryState>
      <RoleDialogs
        open={editDialog || creating}
        editRole={editRole}
        viewRole={viewRole}
        viewActions={viewRole ? roleActions(viewRole) : []}
        onCloseForm={() => {
          setEditDialog(false);
          onCreatingChange?.(false);
          setEditRole(null);
        }}
        onCloseView={() => setViewRole(null)}
      />
      <BuiltInRoleAccessDialog role={accessRole} onClose={() => setAccessRole(null)} />
      {purging ? (
        <PurgeDialog
          type="role"
          recordId={purging.id}
          open
          onClose={() => setPurging(null)}
          onDone={() => {
            if (viewRole?.id === purging.id) setViewRole(null);
            setPurging(null);
            void rolesQuery.refetch();
            void roleOptionsQuery.refetch();
          }}
        />
      ) : null}
    </AdminPage>
  );
}
