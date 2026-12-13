"use client";

import { useEffect, useEffectEvent } from "react";
import { recordKey } from "@/modules/notifications/unread";
import { useNotifications } from "@/shared/providers/notifications-provider";

function rowId<T>(row: T): string {
  return (row as { id: string }).id;
}

export function useUnreadRows<T = { id: string }>(type: string | ((row: T) => string), getId: (row: T) => string = rowId) {
  const { unreadRecords } = useNotifications();
  return (row: T) => unreadRecords?.has(recordKey(typeof type === "function" ? type(row) : type, getId(row))) ?? false;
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

export const unreadRowProps = (unread: boolean) => ({
  "aria-description": unread ? "Unread" : undefined,
  "data-unread": unread || undefined,
});
