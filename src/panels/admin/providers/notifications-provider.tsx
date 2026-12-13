"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import type { AuditEventView } from "@/modules/audit/types";
import { useRepositories } from "@/data/queries";
import { queryKeys } from "@/data/query-keys";
import { ApiRequestError } from "@/data/http/client";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { retainReadIds, unreadByRecord, unreadEvents } from "@/modules/notifications/unread";
import { notificationDestination } from "@/panels/admin/notifications/module-nav";
import { findSelectedKeys } from "@/panels/admin/components/nav-match";
import { ADMIN_AREA_TABS, adminNavigation, isNavRuleAllowed, normalizePath, type AdminAreaTabRule, type AdminNavKey } from "@/panels/admin/navigation";

import { NotificationsContext, type NotificationsValue } from "@/shared/providers/notifications-provider";

const ACTIVITY_NAV_KEY = "activity";
const FEED_PAGE_SIZE = 100;
/** A hard stop so a very large history cannot lock the shell in request loops. */
const FEED_MAX_PAGES = 20;

function readStorageKey(identityId: string) {
  return `afhomes:notifications:read:${identityId}`;
}

function loadReadIds(identityId: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(readStorageKey(identityId));
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

function saveReadIds(identityId: string, ids: ReadonlySet<string>, items: readonly AuditEventView[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(readStorageKey(identityId), JSON.stringify(retainReadIds(ids, items)));
  } catch {
    // Storage can be unavailable (private mode). Read state then lasts for this session only.
  }
}

type ReadState = { identityId: string; ids: Set<string> };

/**
 * Per-user notification state. The server decides which events a person may see
 * (Activity); this provider only records which of those they have read, keyed to
 * the signed-in identity, and derives the bell list, exact count and destination
 * dots from that one authorized set.
 */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { identity } = useDevIdentity();
  const pathname = usePathname();
  const access = useAccessSnapshot();
  const repositories = useRepositories();
  const granted = access.modules;
  const operations = access.operations;
  const currentPath = normalizePath(pathname ?? "/admin");
  const [navKey] = findSelectedKeys(adminNavigation, currentPath) as AdminNavKey[];
  const activeArea = navKey && Object.hasOwn(ADMIN_AREA_TABS, navKey) ? navKey : undefined;
  const areaTabs = useMemo<readonly AdminAreaTabRule[]>(
    () => (activeArea ? (ADMIN_AREA_TABS[activeArea as keyof typeof ADMIN_AREA_TABS] as readonly AdminAreaTabRule[]) : []),
    [activeArea],
  );

  const [readState, setReadState] = useState<ReadState>(() => ({ identityId: identity.id, ids: loadReadIds(identity.id) }));
  if (readState.identityId !== identity.id) {
    setReadState({ identityId: identity.id, ids: loadReadIds(identity.id) });
  }

  const feed = useQuery({
    queryKey: [...queryKeys.audit.all, identity.id, identity.roles.join(","), "activity-feed"] as const,
    queryFn: async ({ signal }) => {
      const byId = new Map<string, AuditEventView>();
      let page = 1;
      let total = 0;
      for (; page <= FEED_MAX_PAGES; page += 1) {
        const result = await repositories.audit.list({ page, pageSize: FEED_PAGE_SIZE, surface: "activity" }, { signal });
        total = result.total;
        for (const event of result.items) byId.set(event.id, event);
        if (result.items.length === 0 || page * FEED_PAGE_SIZE >= total) break;
      }
      return { items: [...byId.values()], total: Math.max(total, byId.size) };
    },
    enabled: access.ready && identity.status === "active",
    retry: false,
    gcTime: 0,
  });

  const items = useMemo(() => feed.data?.items ?? [], [feed.data]);
  const readIds = readState.ids;

  const unread = useMemo(
    () => unreadEvents(items, identity.id, readIds),
    [items, identity.id, readIds],
  );

  const feedDenied = feed.error instanceof ApiRequestError && feed.error.status === 403;
  const counts = useMemo(() => {
    const byNavKey: Record<string, number> = {};
    const byTab: Record<string, number> = {};
    if (feed.isError) return { byNavKey, byTab, total: 0 };
    for (const event of unread) {
      const { area, tab } = notificationDestination(event);
      const rule = (ADMIN_AREA_TABS[area as keyof typeof ADMIN_AREA_TABS] as readonly AdminAreaTabRule[] | undefined)?.find(({ value }) => value === tab)?.rule;
      if (rule && isNavRuleAllowed(rule, granted, operations)) {
        byNavKey[area] = (byNavKey[area] ?? 0) + 1;
        byTab[`${area}:${tab}`] = (byTab[`${area}:${tab}`] ?? 0) + 1;
      } else {
        // No destination the viewer can open: Activity is the honest fallback.
        byNavKey[ACTIVITY_NAV_KEY] = (byNavKey[ACTIVITY_NAV_KEY] ?? 0) + 1;
      }
    }
    return { byNavKey, byTab, total: unread.length };
  }, [feed.isError, unread, granted, operations]);

  const markRecordsRead = useCallback((eventIds: readonly string[]) => {
    setReadState((prev) => {
      if (prev.identityId !== identity.id || eventIds.every((id) => prev.ids.has(id))) return prev;
      const ids = new Set(prev.ids);
      for (const id of eventIds) ids.add(id);
      saveReadIds(identity.id, ids, items);
      return { identityId: prev.identityId, ids };
    });
  }, [identity.id, items]);
  const markRead = useCallback((id: string) => markRecordsRead([id]), [markRecordsRead]);
  const markAllRead = useCallback(() => markRecordsRead(unread.map(({ id }) => id)), [markRecordsRead, unread]);
  const unreadRecords = useMemo(() => unreadByRecord(feed.isError ? [] : unread), [feed.isError, unread]);
  const recordFeedReady = feed.isSuccess;

  const events = useMemo(
    () => items.filter((event) => event.actorId !== identity.id).slice(0, 30),
    [items, identity.id],
  );
  const unreadIds = useMemo(() => new Set(unread.map((event) => event.id)), [unread]);

  const value = useMemo<NotificationsValue>(() => {
    const unreadByTab: Record<string, number> = {};
    if (activeArea) {
      for (const { value: tab } of areaTabs) unreadByTab[tab] = counts.byTab[`${activeArea}:${tab}`] ?? 0;
    }
    return {
      unreadTotal: counts.total,
      unreadByNavKey: counts.byNavKey,
      unreadByTab,
      events,
      unreadIds,
      denied: feedDenied,
      markRead,
      markAllRead,
      unreadRecords,
      recordFeedReady,
      markRecordsRead,
    };
  }, [activeArea, areaTabs, counts, events, unreadIds, feedDenied, markRead, markAllRead, unreadRecords, recordFeedReady, markRecordsRead]);

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}
