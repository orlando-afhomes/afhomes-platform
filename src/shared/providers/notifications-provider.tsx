"use client";

import { createContext, useContext } from "react";
import type { AuditEventView } from "@/modules/audit/types";

export type NotificationsValue = {
  /** Exact unread count; the bell shows 99+ from 100. */
  unreadTotal: number;
  unreadByNavKey: Readonly<Record<string, number>>;
  unreadByTab: Readonly<Record<string, number>>;
  /** Newest-first bell list of other people's eligible actions, capped at 30. */
  events: AuditEventView[];
  /** Ids of the events currently unread for this user. */
  unreadIds: ReadonlySet<string>;
  /** True when the server refused the Activity feed for this account. */
  denied: boolean;
  /** Authorized, unread events grouped by exact record type and ID. */
  unreadRecords?: ReadonlyMap<string, readonly string[]>;
  recordFeedReady?: boolean;
  markRecordsRead?: (eventIds: readonly string[]) => void;
  /** Mark one opened item as read for this user. */
  markRead: (eventId: string) => void;
  /** Mark every currently known unread item as read; later arrivals stay unread. */
  markAllRead: () => void;
  /** A table reports the record keys it shows with an action; the bell and dots count only those (owner decision, 2026-12-13). */
  setActionableRecords?: (type: string, keys: readonly string[]) => void;
};

/** Named export for tests. Null outside the provider; useNotifications() falls back to EMPTY_NOTIFICATIONS. */
export const NotificationsContext = createContext<NotificationsValue | null>(null);

const EMPTY_NOTIFICATIONS: NotificationsValue = {
  unreadTotal: 0,
  unreadByNavKey: {},
  unreadByTab: {},
  events: [],
  denied: false,
  unreadIds: new Set(),
  markRead: () => {},
  markAllRead: () => {},
};

/** Zero-count fallback outside the provider, so bare navlist renders stay badge-free. */
export function useNotifications(): NotificationsValue {
  return useContext(NotificationsContext) ?? EMPTY_NOTIFICATIONS;
}
