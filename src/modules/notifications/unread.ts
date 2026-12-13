import type { AuditEventView } from "@/modules/audit/types";

/** One event is unread only when it is someone else's action and this user has not read it. */
export function isUnreadEvent(
  event: Pick<AuditEventView, "id" | "actorId">,
  viewerId: string,
  readIds: ReadonlySet<string>,
): boolean {
  return event.actorId !== viewerId && !readIds.has(event.id);
}

export function unreadEvents<T extends Pick<AuditEventView, "id" | "actorId">>(
  events: readonly T[],
  viewerId: string,
  readIds: ReadonlySet<string>,
): T[] {
  return events.filter((event) => isUnreadEvent(event, viewerId, readIds));
}

export const recordKey = (type: string, id: string) => `${type}\u0000${id}`;

/** Exact record matching only: events without a stable record ID cannot mark a row. */
export function unreadByRecord(events: readonly Pick<AuditEventView, "id" | "entityType" | "entityId">[]): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const event of events) {
    if (!event.entityType || !event.entityId) continue;
    const key = recordKey(event.entityType, event.entityId);
    const ids = groups.get(key);
    if (ids) ids.push(event.id);
    else groups.set(key, [event.id]);
  }
  return groups;
}

/** Loaded feed markers win the storage limit so a refresh cannot resurrect them. */
export function retainReadIds(readIds: ReadonlySet<string>, loaded: readonly Pick<AuditEventView, "id">[], limit = 2000): string[] {
  const kept = new Set<string>();
  for (const { id } of loaded) if (readIds.has(id) && kept.size < limit) kept.add(id);
  for (const id of [...readIds].reverse()) if (kept.size < limit) kept.add(id);
  return [...kept];
}

/** Exact count through 99; from 100 the bell shows 99+. */
export function formatBadgeCount(total: number): string {
  return total > 99 ? "99+" : String(total);
}
