"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { recordKey } from "@/modules/notifications/unread";
import { useNotifications } from "@/shared/providers/notifications-provider";

function rowId<T>(row: T): string {
  return (row as { id: string }).id;
}

export function useUnreadRows<T = { id: string }>(type: string | ((row: T) => string), getId: (row: T) => string = rowId) {
  const { unreadRecords, markRecordsRead } = useNotifications();
  const keyOf = (row: T) => recordKey(typeof type === "function" ? type(row) : type, getId(row));
  // `markRead` travels with the check, so the shared table can clear a row when it is opened or its menu is used.
  return Object.assign((row: T) => unreadRecords?.has(keyOf(row)) ?? false, {
    markRead: (row: T) => {
      const ids = unreadRecords?.get(keyOf(row));
      if (ids?.length) markRecordsRead?.(ids);
    },
  });
}

/** Render only while the authorized record is visible, never in loading or error views. */
export function ReadOpenedRecord({ type, id }: { type: string; id: string | null | undefined }) {
  const { unreadRecords, markRecordsRead, recordFeedReady } = useNotifications();
  const readKnown = useEffectEvent((key: string) => {
    const ids = unreadRecords?.get(key);
    if (ids?.length) markRecordsRead?.(ids);
  });
  useEffect(() => {
    if (id && recordFeedReady) readKnown(recordKey(type, id));
  }, [id, type, recordFeedReady]);
  return null;
}

/**
 * Records a table shows with a view or action control. The bell and the red dots count only events of these
 * records (owner decision, 2026-12-13). A table registers its rows while it is on screen.
 */
export function useActionableRecords(type: string, rows: readonly { id: string }[] | undefined, hasAction: (row: never) => boolean) {
  const { setActionableRecords } = useNotifications();
  // An effect event reads the latest predicate, so an inline function does not re-run the registration on every render.
  const isActionable = useEffectEvent((row: { id: string }) => hasAction(row as never));
  useEffect(() => {
    if (!rows || !setActionableRecords) return;
    const keys = rows.filter((row) => isActionable(row)).map((row) => recordKey(type, row.id));
    setActionableRecords(type, keys);
    return () => setActionableRecords(type, []);
  }, [rows, type, setActionableRecords]);
}

/**
 * Clears the unread state of one record. Used when a row is opened or its three-dot menu is opened
 * (owner decision, 2026-12-13): the badge and the row tint go at once.
 */
export function useMarkRecordRead(type: string) {
  const { unreadRecords, markRecordsRead } = useNotifications();
  // A table may memoize its columns with this handler, so read the latest feed state at call time.
  const latest = useRef({ unreadRecords, markRecordsRead });
  useEffect(() => { latest.current = { unreadRecords, markRecordsRead }; });
  return (id: string) => {
    const ids = latest.current.unreadRecords?.get(recordKey(type, id));
    if (ids?.length) latest.current.markRecordsRead?.(ids);
  };
}

export const unreadRowProps = (unread: boolean) => ({
  "aria-description": unread ? "Unread" : undefined,
  "data-unread": unread || undefined,
});
