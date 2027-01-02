"use client";

import { useMemo } from "react";
import { useAuditEvents } from "@/data/queries";
import { AUDIT_MAX_PAGE_SIZE, type AuditEventView } from "@/modules/audit/types";
import { activityLabel, type DashboardActivityItem, type DashboardActivityKind } from "../dashboard-metrics";

const KINDS = new Set<string>(["customer", "contract", "sale", "payment", "membership", "commission"] satisfies DashboardActivityKind[]);

export function toActivityItems(events: readonly AuditEventView[], include: (item: DashboardActivityItem) => boolean, limit = 5): DashboardActivityItem[] {
  return events
    .filter((event) => KINDS.has(event.entityType))
    .map((event) => ({ id: event.id, kind: event.entityType as DashboardActivityKind, action: event.action, label: activityLabel(event.action), reference: event.entityName ?? "", timestamp: event.timestamp }))
    .filter(include)
    .slice(0, limit);
}

/**
 * Recent Activities reads the same Activity history as the Activity and Audit Logs pages, so an entry
 * deleted there is gone here too (owner decision, 2026-12-28).
 * shortcut: filters the newest 100 events in the browser; add a server filter if a role's rows fall outside them.
 */
export function useDashboardActivity(include: (item: DashboardActivityItem) => boolean) {
  const result = useAuditEvents({ surface: "activity", pageSize: AUDIT_MAX_PAGE_SIZE, latest: true });
  const items = useMemo(() => toActivityItems(result.data?.items ?? [], include), [result.data, include]);
  return { items, isLoading: result.isLoading, error: result.error };
}
