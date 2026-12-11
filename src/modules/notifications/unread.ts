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

/** Exact count through 99; from 100 the bell shows 99+. */
export function formatBadgeCount(total: number): string {
  return total > 99 ? "99+" : String(total);
}
