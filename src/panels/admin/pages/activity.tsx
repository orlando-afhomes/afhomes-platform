"use client";

import { useMemo, useState } from "react";
import { formatNotificationAction } from "@/modules/notifications/format-action";
import { useAuditEvents } from "@/data/queries";
import { useNotifications } from "@/shared/providers/notifications-provider";
import { AUDIT_ENTITY_LABELS, AUDIT_ENTITY_TYPES, AUDIT_MODULES, type AuditEventView, type AuditQuery } from "@/modules/audit/types";
import { AdminPage } from "@/shared/components/admin";
import { DataTable, TABLE_PAGE_SIZE, type ColumnDef } from "@/shared/components/modern/data-table";
import { DateRangeFields } from "@/shared/components/modern/date-fields";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { QueryState } from "@/shared/components/modern/query-state";
import { humanize } from "@/shared/lib/humanize";

const ALL = "all";
const MODULE_OPTIONS = [{ value: ALL, label: "All modules" }, ...AUDIT_MODULES.map((value) => ({ value, label: humanize(value) }))];
const ENTITY_OPTIONS = [{ value: ALL, label: "All record types" }, ...AUDIT_ENTITY_TYPES.map((value) => ({ value, label: AUDIT_ENTITY_LABELS[value] ?? humanize(value) }))];

const whenText = (timestamp: string) => new Date(timestamp).toLocaleString("en-PH", { timeZone: "Asia/Manila" });

/**
 * The scoped Activity history: every eligible business event the person may see,
 * including their own completed actions and items they already read. Server
 * scoping means a row here is never outside the viewer's area or record access.
 */
export function ActivityPage() {
  const [page, setPage] = useState(1);
  const { markRead, unreadIds } = useNotifications();
  const [moduleFilter, setModuleFilter] = useState(ALL);
  const [entityFilter, setEntityFilter] = useState(ALL);
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);

  const filters = useMemo<AuditQuery>(() => {
    const next: AuditQuery = { surface: "activity", page, pageSize: TABLE_PAGE_SIZE };
    if (moduleFilter !== ALL) next.module = moduleFilter as AuditQuery["module"];
    if (entityFilter !== ALL) next.entityType = entityFilter as AuditQuery["entityType"];
    if (action.trim()) next.action = action.trim().toUpperCase().replace(/\s+/g, "_");
    if (from) next.from = `${from}T00:00:00.000+08:00`;
    if (to) next.to = `${to}T23:59:59.999+08:00`;
    return next;
  }, [moduleFilter, entityFilter, action, from, to, page]);

  const result = useAuditEvents(filters);
  const items = result.data?.items ?? [];
  const total = result.data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / TABLE_PAGE_SIZE));
  if (result.data && page > lastPage) setPage(lastPage);
  const reset = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(1);
  };
  const detail = detailId ? items.find((item) => item.id === detailId) ?? null : null;

  const columns = useMemo<ColumnDef<AuditEventView, unknown>[]>(
    () => [
      { id: "time", header: "When", cell: ({ row }) => <span className="tw:font-semibold">{whenText(row.original.timestamp)}</span> },
      { id: "action", header: "Action", cell: ({ row }) => formatNotificationAction(row.original.action) },
      { id: "entity-type", header: "Record Type", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => humanize(row.original.entityType) },
      { id: "actor", header: "Actor", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row }) => row.original.actorName },
    ],
    [],
  );

  const openDetail = (event: AuditEventView) => {
    markRead(event.id);
    setDetailId(event.id);
  };

  return (
    <AdminPage anyOf={["dashboard"]} title="Activity" crumbs={[{ label: "Activity" }]}>
      <FilterBar
        search={action}
        onSearch={reset(setAction)}
        searchLabel="Search by action" searchPlaceholder="Action, for example LOGIN"
        filters={[
          { label: "Module filter", value: moduleFilter, onChange: reset(setModuleFilter), options: MODULE_OPTIONS },
          { label: "Record type filter", value: entityFilter, onChange: reset(setEntityFilter), options: ENTITY_OPTIONS },
        ]}
      >
        <DateRangeFields from={from} to={to} onChange={(range) => { setFrom(range.from); setTo(range.to); setPage(1); }} />
      </FilterBar>
      <QueryState isLoading={result.isLoading} error={result.error}>
        <DataTable
          data={items}
          columns={columns}
          getRowId={(row) => row.id}
          emptyText="No activity matches."
          caption="Activity"
          serverPagination={{ page, pageSize: TABLE_PAGE_SIZE, total, onPageChange: setPage }}
          onRowOpen={openDetail}
          isRowUnread={(row) => unreadIds.has(row.id)}
          getRowLabel={(row) => `Open ${formatNotificationAction(row.action)} for ${row.entityName ?? humanize(row.entityType)}`}
        />
      </QueryState>
      <RecordDetailsSheet
        open={detail !== null}
        onClose={() => setDetailId(null)}
        title={detail ? formatNotificationAction(detail.action) : "Activity"}
        subtitle={detail?.entityLabel}
        sections={detail ? [
          {
            title: "Event",
            rows: [
              { label: "When", value: whenText(detail.timestamp) },
              { label: "Action", value: formatNotificationAction(detail.action) },
              { label: "Module", value: humanize(detail.module) },
            ],
          },
          {
            title: "Record",
            rows: [
              { label: "Record Type", value: humanize(detail.entityType) },
              { label: "Record", value: detail.entityName },
              { label: "Reference", value: detail.displayReference },
            ],
          },
          {
            title: "Actor",
            rows: [
              { label: "Actor", value: detail.actorName },
              { label: "Actor roles", value: detail.actorRoles.map(humanize).join(", ") },
            ],
          },
        ] : []}
      />
    </AdminPage>
  );
}
