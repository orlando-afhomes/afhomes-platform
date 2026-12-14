"use client";

import { useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowDownAZ, ArrowUpAZ, Pencil, Trash2 } from "lucide-react";
import { useDepartments, useDepartmentRoles, useStaff } from "@/data/queries";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { DataTable, type ColumnDef, type DataTableColumnMeta } from "@/shared/components/modern/data-table";
import { QueryState } from "@/shared/components/modern/query-state";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { AdminPage } from "@/shared/components/admin";
import { RowActionsMenu, type RowActionItem } from "@/shared/components/modern/row-menu";
import { PurgeDialog, usePurgeSelection } from "../components/purge-button";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { Button } from "@/shared/ui/button";
import type { Department } from "@/modules/organization/types";
import { ReadOpenedRecord, useMarkRecordRead, useUnreadRows } from "../notifications/record-read";

const STATUS_FILTER_ITEMS = [
  { value: "all", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "deactivated", label: "Deactivated" },
];

// Counts stay available in the department details dialog; the narrow table keeps
// the name, status, and row actions on screen without horizontal scrolling.
const HIDE_ON_MOBILE: DataTableColumnMeta = { className: "tw:hidden tw:sm:table-cell" };

const DepartmentDialogs = dynamic(() => import("./department-dialogs").then(({ DepartmentDialogs }) =>
  function DepartmentRecordDialogs(props: React.ComponentProps<typeof DepartmentDialogs>) {
    return <>
      <DepartmentDialogs {...props} />
      {props.viewDept ? <ReadOpenedRecord type="department" id={props.viewDept.id} /> : null}
      {props.open && props.editDept ? <ReadOpenedRecord type="department" id={props.editDept.id} /> : null}
    </>;
  },
), { loading: () => null });

/** The area page owns "Create department" in the page header and passes `creating` down. */
export function DepartmentsPage({
  embedded = false,
  creating = false,
  onCreatingChange,
}: { embedded?: boolean; creating?: boolean; onCreatingChange?: (creating: boolean) => void } = {}) {
  const departmentsQuery = useDepartments();
  const isRowUnread = useUnreadRows("department");
  const markRead = useMarkRecordRead("department");
  const rolesQuery = useDepartmentRoles();
  const staffQuery = useStaff();
  const access = useAccessSnapshot();
  const canEdit = access.can("departments", "edit");
  const canPurge = usePurgeSelection();
  const canDelete = access.can("departments", "delete") && canPurge;
  const [purging, setPurging] = useState<Department | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortAsc, setSortAsc] = useState(true);
  const [editDialog, setEditDialog] = useState(false);
  const [editDept, setEditDept] = useState<Department | null>(null);
  const [viewDept, setViewDept] = useState<Department | null>(null);
  // A stale department from an earlier edit must not leak into the create form.
  if (creating && editDept !== null) setEditDept(null);

  const departments = useMemo(() => departmentsQuery.data ?? [], [departmentsQuery.data]);
  const roles = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const staff = useMemo(() => staffQuery.data ?? [], [staffQuery.data]);

  // Memoized so the table does not reset its page on unrelated renders.
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return departments
      .filter((dept) => {
        if (statusFilter !== "all" && dept.status !== statusFilter) return false;
        return term === "" || dept.name.toLowerCase().includes(term);
      })
      .sort((a, b) => (sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)));
  }, [departments, search, statusFilter, sortAsc]);

  const roleCountByDept = useCallback((departmentId: string) => roles.filter((role) => role.departmentId === departmentId).length, [roles]);
  const staffCountByDept = useCallback((departmentId: string) => staff.filter((member) => member.departmentId === departmentId).length, [staff]);

  const departmentActions = useCallback((dept: Department): RowActionItem[] => {
    const items: RowActionItem[] = [];
    if (canEdit) items.push({ key: "edit", label: "Edit Department", icon: Pencil, tone: "warning", variant: "warning", onClick: () => {
      setViewDept(null);
      setEditDept(dept);
      setEditDialog(true);
    } });
    if (canDelete) items.push({ key: "purge", label: "Delete Permanently", icon: Trash2, tone: "danger", variant: "destructive", onClick: () => setPurging(dept) });
    return items;
  }, [canEdit, canDelete]);

  // Memoized: TanStack renders cell functions as components, so a new columns
  // array on every render would remount every cell (and its open dialogs).
  const columns = useMemo<ColumnDef<Department, unknown>[]>(
    () => [
    {
      id: "name",
      header: "Name",
      cell: ({ row }) => (
        <span className="tw:font-semibold">{row.original.name}</span>
      ),
    },
    { id: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { id: "roles", header: "Roles", meta: HIDE_ON_MOBILE, cell: ({ row }) => roleCountByDept(row.original.id) },
    { id: "staff", header: "Staff", meta: HIDE_ON_MOBILE, cell: ({ row }) => staffCountByDept(row.original.id) },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <RowActionsMenu
          itemName={row.original.name}
          onOpen={() => markRead(row.original.id)}
          extraItems={departmentActions(row.original)}
        />
      ),
    },
    ],
    [roleCountByDept, staffCountByDept, departmentActions, markRead],
  );

  const sortLabel = sortAsc ? "Sort A-Z" : "Sort Z-A";

  // A failed directory load reads as a retryable error, never as an empty table.
  const listError = departmentsQuery.error ?? rolesQuery.error ?? staffQuery.error;
  const retryLists = () => {
    void departmentsQuery.refetch();
    void rolesQuery.refetch();
    void staffQuery.refetch();
  };

  return (
    <AdminPage
      embedded={embedded}
      anyOf={["departments"]}
      title="Departments"
      crumbs={[{ label: "Organization" }, { label: "Departments" }]}
    >
      <FilterBar
        search={search}
        onSearch={setSearch}
        searchLabel="Search departments"
        filters={[{ label: "Department status filter", value: statusFilter, onChange: setStatusFilter, options: STATUS_FILTER_ITEMS }]}
      >
        <Button variant="outline" className="tw:h-11 tw:md:flex-none" onClick={() => setSortAsc((value) => !value)} aria-label={sortLabel}>
          {sortAsc ? <ArrowDownAZ aria-hidden="true" /> : <ArrowUpAZ aria-hidden="true" />}
          {sortLabel}
        </Button>
      </FilterBar>
      <QueryState
        isLoading={departmentsQuery.isLoading || rolesQuery.isLoading || staffQuery.isLoading}
        error={listError}
        onRetry={retryLists}
      >
      <DataTable<Department>
        caption="Departments"
        data={filtered}
        columns={columns}
        isRowUnread={isRowUnread}
        getRowId={(dept) => dept.id}
        emptyText="No departments found."
        onRowOpen={(dept) => { markRead(dept.id); setViewDept(dept); }}
      />
      </QueryState>
      <DepartmentDialogs
        open={editDialog || creating}
        editDept={editDept}
        viewDept={viewDept}
        viewActions={viewDept ? departmentActions(viewDept) : []}
        roleCount={viewDept ? roleCountByDept(viewDept.id) : 0}
        staffCount={viewDept ? staffCountByDept(viewDept.id) : 0}
        onCloseForm={() => {
          setEditDialog(false);
          onCreatingChange?.(false);
          setEditDept(null);
        }}
        onCloseView={() => setViewDept(null)}
      />
      {purging ? (
        <PurgeDialog
          type="department"
          recordId={purging.id}
          open
          onClose={() => setPurging(null)}
          onDone={() => {
            if (viewDept?.id === purging.id) setViewDept(null);
            setPurging(null);
            void departmentsQuery.refetch();
          }}
        />
      ) : null}
    </AdminPage>
  );
}
