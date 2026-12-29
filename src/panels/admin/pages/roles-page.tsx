"use client";

import { EMPTY } from "@/shared/lib/empty-value";
import { useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowDownAZ, ArrowUpAZ, Ban, Eye, Pencil } from "lucide-react";
import { toast } from "sonner";
import { activeRoles } from "@/modules/identity/active-roles";
import { MODULE_ACTIONS, MODULE_CATALOG, RECORD_SCOPE_GROUPS, SPECIAL_PERMISSION_GROUPS } from "@/modules/identity/permissions";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { notify } from "@/shared/components/modern/app-toaster";
import type { BuiltInRoleAccess, RoleAccessRequestView } from "@/data/contracts/role-access";
import type { CustomRole, CustomRoleRequestView } from "@/data/contracts/custom-role";
import {
  useBuiltInRoleAccess,
  useCustomRoles,
  useDecideCustomRoleRequest,
  useDecideRoleAccessRequest,
  useDeleteCustomRole,
} from "@/data/queries";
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

const TYPE_FILTER_ITEMS = [
  { value: "all", label: "All role types" },
  { value: "system", label: "System roles" },
  { value: "custom", label: "Custom roles" },
];

const HIDE_BELOW_SM: DataTableColumnMeta = { className: "tw:hidden tw:sm:table-cell" };
const HIDE_BELOW_LG: DataTableColumnMeta = { className: "tw:hidden tw:lg:table-cell" };

const GRANT_LABELS = new Map<string, string>(
  [...SPECIAL_PERMISSION_GROUPS, ...RECORD_SCOPE_GROUPS].flatMap((group) =>
    group.operations.map((entry) => [`op:${entry.operation}`, entry.label] as const),
  ),
);
function grantLabel(grantId: string): string {
  if (GRANT_LABELS.has(grantId)) return GRANT_LABELS.get(grantId)!;
  const match = /^crud:([^:]+):([^:]+)$/.exec(grantId);
  if (match) {
    const catalogEntry = MODULE_CATALOG.find((entry) => entry.id === match[1]);
    const action = MODULE_ACTIONS.find((item) => item === match[2]);
    if (catalogEntry && action) return `${catalogEntry.label} — ${action[0].toUpperCase()}${action.slice(1)}`;
  }
  return grantId;
}

type PendingAccessRequest = {
  id: string;
  source: "system" | "custom";
  label: string;
  proposedGrants: string[];
  currentGrants: string[];
  requestedByName: string;
  status: RoleAccessRequestView["status"];
};

function PendingRoleRequests({ requests }: { requests: readonly PendingAccessRequest[] }) {
  const { identity } = useDevIdentity();
  const superAdmin = identity.status === "active" && activeRoles(identity).includes("super_admin");
  const decideSystem = useDecideRoleAccessRequest();
  const decideCustom = useDecideCustomRoleRequest();
  const [confirming, setConfirming] = useState<{ request: PendingAccessRequest; decision: "approve" | "reject" } | null>(null);
  const pending = requests.filter((request) => request.status === "pending");
  if (pending.length === 0) return null;
  const busy = decideSystem.isPending || decideCustom.isPending;
  const run = async () => {
    if (!confirming) return;
    const { request, decision } = confirming;
    try {
      if (request.source === "custom") await decideCustom.mutateAsync({ id: request.id, decision });
      else await decideSystem.mutateAsync({ id: request.id, decision });
      toast.success(decision === "approve" ? "Role access approved." : "Role access request rejected.", {
        description: decision === "approve" ? "The new access takes effect on the next request." : "The role keeps its current access.",
      });
    } catch (error) {
      notify.actionError(error, decision === "approve" ? "Approval failed." : "Rejection failed.");
    } finally {
      setConfirming(null);
    }
  };
  return (
    <section aria-label="Pending role-access approvals" className="tw:flex tw:flex-col tw:gap-2">
      <h2 className="tw:text-sm tw:font-semibold">Pending role-access approvals</h2>
      <div className="tw:flex tw:flex-col tw:gap-2">
        {pending.map((request) => {
          const current = new Set(request.currentGrants);
          const proposed = new Set(request.proposedGrants);
          const added = request.proposedGrants.filter((grantId) => !current.has(grantId));
          const removed = request.currentGrants.filter((grantId) => !proposed.has(grantId));
          return (
            <article key={request.id} className="tw:flex tw:flex-col tw:gap-3 tw:rounded-xl tw:border tw:border-border tw:bg-card tw:p-3">
              <div className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-2">
                <div>
                  <h3 className="tw:text-sm tw:font-semibold">{request.label}</h3>
                  <p className="tw:text-xs tw:text-muted-foreground">
                    Requested by {request.requestedByName}. Current access stays in place until approval.
                  </p>
                </div>
                {superAdmin ? (
                  <div className="tw:flex tw:gap-2">
                    <Button type="button" size="sm" onClick={() => setConfirming({ request, decision: "approve" })}>Approve</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setConfirming({ request, decision: "reject" })}>Reject</Button>
                  </div>
                ) : null}
              </div>
              <div className="tw:grid tw:grid-cols-1 tw:gap-3 tw:md:grid-cols-2">
                <div>
                  <p className="tw:text-xs tw:font-medium">Added</p>
                  {added.length ? <ul className="tw:mt-1 tw:list-disc tw:pl-4 tw:text-xs">{added.map((grantId) => <li key={grantId}>{grantLabel(grantId)}</li>)}</ul> : <p className="tw:text-xs tw:text-muted-foreground">None</p>}
                </div>
                <div>
                  <p className="tw:text-xs tw:font-medium">Removed</p>
                  {removed.length ? <ul className="tw:mt-1 tw:list-disc tw:pl-4 tw:text-xs">{removed.map((grantId) => <li key={grantId}>{grantLabel(grantId)}</li>)}</ul> : <p className="tw:text-xs tw:text-muted-foreground">None</p>}
                </div>
              </div>
            </article>
          );
        })}
      </div>
      <ConfirmDialog
        open={confirming !== null}
        title={confirming?.decision === "approve" ? "Approve this role-access change?" : "Reject this role-access change?"}
        description={confirming?.decision === "approve"
          ? "The proposed access takes effect on the next request. Existing workflow and protected-account safeguards still apply."
          : "The role keeps its current access. The requester must submit a fresh change."}
        confirmText={confirming?.decision === "approve" ? "Approve" : "Reject"}
        tone={confirming?.decision === "approve" ? "default" : "warning"}
        pending={busy}
        onConfirm={() => void run()}
        onClose={() => { if (!busy) setConfirming(null); }}
      />
    </section>
  );
}

const RoleDialogs = dynamic(() => import("./role-dialogs").then(({ RoleDialogs }) =>
  function CustomRoleRecordDialogs(props: React.ComponentProps<typeof RoleDialogs>) {
    return <>
      <RoleDialogs {...props} />
      {props.viewRole ? <ReadOpenedRecord type="custom-role" id={props.viewRole.id} /> : null}
      {props.open && props.editRole ? <ReadOpenedRecord type="custom-role" id={props.editRole.id} /> : null}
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

type RoleRow = { name: string } & (
  | { type: "system"; role: BuiltInRoleAccess }
  | { type: "custom"; role: CustomRole }
);

/** The area page owns "Create role" in the page header and passes `creating` down. */
export function RolesPage({
  embedded = false,
  creating = false,
  onCreatingChange,
}: { embedded?: boolean; creating?: boolean; onCreatingChange?: (creating: boolean) => void } = {}) {
  const { identity } = useDevIdentity();
  const superAdmin = identity.status === "active" && activeRoles(identity).includes("super_admin");
  const builtInQuery = useBuiltInRoleAccess();
  const customQuery = useCustomRoles();
  const deleteRole = useDeleteCustomRole();
  const isSystemUnread = useUnreadRows<BuiltInRoleAccess>("system-role", (role) => role.role);
  const markSystemRead = useMarkRecordRead("system-role");
  const isCustomUnread = useUnreadRows<CustomRole>("custom-role");
  const markCustomRead = useMarkRecordRead("custom-role");

  const [search, setSearch] = useState("");
  const [accessRole, setAccessRole] = useState<BuiltInRoleAccess | null>(null);
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortAsc, setSortAsc] = useState(true);
  const [editDialog, setEditDialog] = useState(false);
  const [editRole, setEditRole] = useState<CustomRole | null>(null);
  const [viewRole, setViewRole] = useState<CustomRole | null>(null);
  const [deactivating, setDeactivating] = useState<CustomRole | null>(null);
  // A stale role from an earlier edit must not leak into the create form.
  if (creating && editRole !== null) setEditRole(null);

  const systemRoles = useMemo(() => builtInQuery.data?.roles ?? [], [builtInQuery.data?.roles]);
  const customRoles = useMemo(() => customQuery.data?.roles ?? [], [customQuery.data?.roles]);

  // Memoized so the table does not reset its page on unrelated renders.
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const rows: RoleRow[] = [
      ...systemRoles.map((role) => ({ type: "system" as const, name: role.label, role })),
      ...customRoles.map((role) => ({ type: "custom" as const, name: role.name, role })),
    ];
    return rows
      .filter((row) => {
        if (typeFilter !== "all" && row.type !== typeFilter) return false;
        const status = row.type === "system" ? "active" : row.role.status;
        if (statusFilter !== "all" && status !== statusFilter) return false;
        return row.name.toLowerCase().includes(term);
      })
      .sort((a, b) => (sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)));
  }, [systemRoles, customRoles, typeFilter, statusFilter, search, sortAsc]);

  const customRoleActions = useCallback((record: CustomRole): RowActionItem[] => {
    const items: RowActionItem[] = [];
    if (record.editable) items.push({
      key: "edit",
      label: "Edit Role",
      icon: Pencil,
      tone: "warning",
      variant: "warning",
      onClick: () => {
        setViewRole(null);
        setEditRole(record);
        setEditDialog(true);
      },
    });
    if (superAdmin && record.status === "active") items.push({
      key: "deactivate",
      label: "Deactivate Role",
      icon: Ban,
      tone: "danger",
      variant: "destructive",
      onClick: () => setDeactivating(record),
    });
    return items;
  }, [superAdmin]);

  const runDeactivate = async () => {
    if (!deactivating) return;
    const target = deactivating;
    try {
      await deleteRole.mutateAsync(target.id);
      setDeactivating(null);
      if (viewRole?.id === target.id) setViewRole(null);
      toast.success("Role deactivated.", { description: `${target.name} stays on record but gives no access.` });
    } catch (error) {
      notify.actionError(error, "Deactivation failed.");
    }
  };

  // Memoized: TanStack renders cell functions as components, so a new columns
  // array on every render would remount every cell (and its open dialogs).
  const columns = useMemo<ColumnDef<RoleRow, unknown>[]>(() => [
    {
      id: "name",
      header: "Name",
      cell: ({ row }) => <span className="tw:font-semibold">{row.original.name}</span>,
    },
    { id: "type", header: "Type", cell: ({ row }) => row.original.type === "system" ? "System role" : "Custom role" },
    {
      id: "permissions",
      header: "Permissions",
      meta: HIDE_BELOW_SM,
      cell: ({ row }) => row.original.role.grants.length,
    },
    {
      id: "accounts",
      header: "Assigned accounts",
      meta: HIDE_BELOW_LG,
      cell: ({ row }) => row.original.type === "custom" ? row.original.role.assignedCount : EMPTY,
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row: { original } }) => {
        if (original.type === "custom") {
          return (
            <span className="tw:inline-flex tw:flex-wrap tw:items-center tw:gap-1.5">
              <StatusBadge status={original.role.status} />
              {original.role.pendingRequest ? <Badge variant="outline">Pending approval</Badge> : null}
            </span>
          );
        }
        const { locked, pendingRequest, saved } = original.role;
        return <Badge variant="outline">{locked ? "Locked" : pendingRequest ? "Pending approval" : saved ? "Saved access" : "Default access"}</Badge>;
      },
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => {
        const { original } = row;
        if (original.type === "system") {
          const record = original.role;
          const editable = !record.locked && record.editable;
          return (
            <RowActionsMenu
              itemName={record.label}
              onOpen={() => markSystemRead(record.role)}
              extraItems={[{
                key: "access",
                label: editable ? "Edit access" : "View access",
                icon: editable ? Pencil : Eye,
                tone: editable ? "warning" : "default",
                onClick: () => setAccessRole(record),
              }]}
            />
          );
        }
        const record = original.role;
        const actions = customRoleActions(record);
        if (actions.length === 0) {
          return (
            <Button type="button" variant="outline" size="sm" className="tw:min-h-11 tw:sm:min-h-8" {...unreadRowProps(isCustomUnread(record))} onClick={() => setViewRole(record)}>
              View role
              <span className="tw:sr-only"> for {record.name}</span>
            </Button>
          );
        }
        return (
          <RowActionsMenu
            itemName={record.name}
            onOpen={() => markCustomRead(record.id)}
            extraItems={actions}
          />
        );
      },
    },
  ], [customRoleActions, isCustomUnread, markCustomRead, markSystemRead]);

  const sortLabel = sortAsc ? "Sort A-Z" : "Sort Z-A";

  const pendingRequests = useMemo<PendingAccessRequest[]>(() => {
    const systemKeys = new Set(systemRoles.map((role) => role.role));
    const system = (builtInQuery.data?.requests ?? [])
      .filter((request: RoleAccessRequestView) => request.targetType === "system" && systemKeys.has(request.targetId as BuiltInRoleAccess["role"]))
      .map((request) => ({
        id: request.id,
        source: "system" as const,
        label: request.label,
        proposedGrants: request.proposedGrants,
        currentGrants: request.currentGrants,
        requestedByName: request.requestedByName,
        status: request.status,
      }));
    const custom = (customQuery.data?.requests ?? []).map((request: CustomRoleRequestView) => ({
      id: request.id,
      source: "custom" as const,
      label: request.label,
      proposedGrants: request.proposedGrants,
      currentGrants: request.currentGrants,
      requestedByName: request.requestedByName,
      status: request.status,
    }));
    return [...system, ...custom];
  }, [builtInQuery.data?.requests, customQuery.data?.requests, systemRoles]);

  // A failed directory load reads as a retryable error, never as an empty table.
  const listError = builtInQuery.error ?? customQuery.error;
  const retryLists = () => {
    void builtInQuery.refetch();
    void customQuery.refetch();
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
        searchLabel="Search roles" searchPlaceholder="Role name"
        filters={[
          { label: "Role type filter", value: typeFilter, onChange: setTypeFilter, options: TYPE_FILTER_ITEMS },
          { label: "Role status filter", value: statusFilter, onChange: setStatusFilter, options: STATUS_FILTER_ITEMS },
        ]}
      >
        <Button variant="outline" className="tw:h-11 tw:md:flex-none" onClick={() => setSortAsc((value) => !value)} aria-label={sortLabel}>
          {sortAsc ? <ArrowDownAZ aria-hidden="true" /> : <ArrowUpAZ aria-hidden="true" />}
          {sortLabel}
        </Button>
      </FilterBar>
      <PendingRoleRequests requests={pendingRequests} />
      <QueryState
        isLoading={builtInQuery.isLoading || customQuery.isLoading}
        error={listError}
        onRetry={retryLists}
      >
        <DataTable<RoleRow>
          caption="Roles"
          data={filtered}
          columns={columns}
          isRowUnread={(row) => row.type === "system" ? isSystemUnread(row.role) : isCustomUnread(row.role)}
          getRowId={(row) => row.type === "system" ? `system:${row.role.role}` : row.role.id}
          emptyText="No roles found."
          onRowOpen={(row) => {
            if (row.type === "system") setAccessRole(row.role);
            else {
              markCustomRead(row.role.id);
              setViewRole(row.role);
            }
          }}
        />
      </QueryState>
      <RoleDialogs
        open={editDialog || creating}
        editRole={editRole}
        viewRole={viewRole}
        viewActions={viewRole ? customRoleActions(viewRole) : []}
        onCloseForm={() => {
          setEditDialog(false);
          onCreatingChange?.(false);
          setEditRole(null);
        }}
        onCloseView={() => setViewRole(null)}
      />
      <BuiltInRoleAccessDialog role={accessRole} onClose={() => setAccessRole(null)} />
      <ConfirmDialog
        open={deactivating !== null}
        title={`Deactivate ${deactivating?.name ?? "this role"}?`}
        description="The role stays on record but stops granting access immediately. Assigned accounts keep the assignment history."
        confirmText="Deactivate"
        danger
        pending={deleteRole.isPending}
        onConfirm={() => void runDeactivate()}
        onClose={() => { if (!deleteRole.isPending) setDeactivating(null); }}
      />
    </AdminPage>
  );
}
