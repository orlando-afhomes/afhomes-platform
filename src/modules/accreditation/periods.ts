import type { AccreditationRecord, AccreditationSuspensionPeriod } from "./types";

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function asDate(value: string | null | undefined): string | null {
  return value && DATE_ONLY.test(value) ? value : null;
}

/**
 * Reconstruct every rights-suspension period from the append-only history.
 * A suspension is opened by a `suspended` entry (newValue = start date) and
 * closed by a `suspension_lifted` entry (newValue = lift date). A `revoked`
 * entry also closes an open period at the end date, so an ended seller cannot
 * leave a dangling suspension behind (doc 03 section 9).
 */
export function getSuspensionPeriods(
  record: Pick<AccreditationRecord, "history" | "suspensionEffectiveDate" | "adminStatus">,
): AccreditationSuspensionPeriod[] {
  const periods: AccreditationSuspensionPeriod[] = [];
  let open: AccreditationSuspensionPeriod | null = null;

  for (const entry of record.history ?? []) {
    if (entry.operation === "suspended") {
      const startDate = asDate(entry.newValue) ?? asDate(entry.changedAt);
      if (!startDate) continue;
      // Defensive: a malformed second start closes the earlier period at the new start.
      if (open) periods.push({ ...open, endDate: startDate });
      open = { startDate, endDate: null, reason: entry.reason ?? null, actorId: entry.actorId, changedAt: entry.changedAt };
      continue;
    }
    if (entry.operation === "suspension_lifted" || entry.operation === "reactivated") {
      if (!open) continue;
      const endDate = asDate(entry.newValue) ?? asDate(entry.changedAt);
      periods.push({ ...open, endDate });
      open = null;
      continue;
    }
    if (entry.operation === "revoked" && open) {
      const endDate = asDate(entry.newValue) ?? asDate(entry.changedAt);
      periods.push({ ...open, endDate });
      open = null;
    }
  }

  if (open) periods.push(open);

  // Legacy records created before the history entries existed.
  if (periods.length === 0 && record.adminStatus === "suspended") {
    const startDate = asDate(record.suspensionEffectiveDate);
    if (startDate) {
      periods.push({ startDate, endDate: null, reason: null, actorId: "", changedAt: "" });
    }
  }

  return periods.sort((a, b) => a.startDate.localeCompare(b.startDate));
}

/** True when the date falls inside any suspension period. The end date is the first day back. */
export function isDateInSuspension(periods: readonly AccreditationSuspensionPeriod[], onDate: string): boolean {
  return periods.some((period) => onDate >= period.startDate && (period.endDate === null || onDate < period.endDate));
}

/** The open period, if the seller is currently suspended. */
export function findOpenSuspension(periods: readonly AccreditationSuspensionPeriod[]): AccreditationSuspensionPeriod | null {
  return periods.find((period) => period.endDate === null) ?? null;
}

/** Convenience for callers that hold the full record. */
export function isSuspendedOn(record: AccreditationRecord, onDate: string): boolean {
  return isDateInSuspension(getSuspensionPeriods(record), onDate);
}
