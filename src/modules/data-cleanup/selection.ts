import type { CleanupCandidateType } from "@/modules/data-cleanup/types";

/** One stable key for the same record across pages and record types. */
export function cleanupKey(type: CleanupCandidateType, id: string): string {
  return `${type}:${id}`;
}

type BulkError = { code: string; fields?: Record<string, string> };

function idsOf(value: string | undefined): string[] {
  return value?.split(",").filter(Boolean) ?? [];
}

/**
 * A bulk delete that stopped partway returns the ids it already removed and the ids that remain.
 * Other errors leave the whole selection untouched.
 */
export function bulkPartialIds(error: BulkError | null | undefined): { completed: string[]; remaining: string[] } {
  if (!error || error.code !== "bulk_partial") return { completed: [], remaining: [] };
  return { completed: idsOf(error.fields?.completedRecordIds), remaining: idsOf(error.fields?.remainingRecordIds) };
}

/** What a partial bulk delete must drop from the selection, and how much it really removed. */
export function partialRemoval(type: CleanupCandidateType, error: BulkError | null | undefined): { removedKeys: string[]; deleted: number; remaining: number } | null {
  const partial = bulkPartialIds(error);
  if (partial.completed.length === 0 && partial.remaining.length === 0) return null;
  return {
    removedKeys: partial.completed.map((id) => cleanupKey(type, id)),
    deleted: partial.completed.length,
    remaining: partial.remaining.length,
  };
}
