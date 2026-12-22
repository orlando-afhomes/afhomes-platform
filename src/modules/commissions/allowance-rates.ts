/**
 * Dated allowance periods (doc 08 section 15.4). A period runs from its start month until the next one
 * starts. Months are "YYYY-MM" on the Asia/Manila calendar.
 */
export type AllowancePeriod = {
  /** Null marks the undated baseline, which only the position figures have. */
  startMonth: string | null;
};

export type AllowancePeriodStatus = "active" | "scheduled" | "expired";

/** The first Leader Payroll month (owner decision 2026-12-22). */
export const BASELINE_MONTH = "2027-01";

/** The period in force in a month, or undefined before the first one. */
export function periodForMonth<T extends AllowancePeriod>(periods: readonly T[], month: string): T | undefined {
  let found: T | undefined;
  for (const period of periods) {
    if (period.startMonth !== null && period.startMonth > month) continue;
    if (!found || (period.startMonth ?? "") >= (found.startMonth ?? "")) found = period;
  }
  return found;
}

export function periodStatus<T extends AllowancePeriod>(periods: readonly T[], period: T, currentMonth: string): AllowancePeriodStatus {
  if (period.startMonth !== null && period.startMonth > currentMonth) return "scheduled";
  return periodForMonth(periods, currentMonth)?.startMonth === period.startMonth ? "active" : "expired";
}

export function canEditPeriod<T extends AllowancePeriod>(periods: readonly T[], period: T, currentMonth: string): boolean {
  return periodStatus(periods, period, currentMonth) !== "expired";
}

export function canDeletePeriod<T extends AllowancePeriod>(periods: readonly T[], period: T, currentMonth: string): boolean {
  return period.startMonth !== null && canEditPeriod(periods, period, currentMonth);
}

/**
 * Why a new or changed start month is refused, or null when it is allowed.
 * `periods` holds the other periods of the same position or leader. An edit that keeps its start month does not call this.
 */
export function startMonthProblem(periods: readonly AllowancePeriod[], startMonth: string, currentMonth: string): string | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(startMonth)) return "Enter a valid start month.";
  if (startMonth < currentMonth) return "A period cannot start before the current month.";
  return periods.some((period) => period.startMonth === startMonth) ? "A period already starts in that month." : null;
}

/** The date a month's applied rate took effect: the later of the position period and the leader's own period. */
export function appliedEffectiveDate(position: AllowancePeriod, override: AllowancePeriod | undefined, month: string): string | null {
  const positionMonth = position.startMonth ?? (month >= BASELINE_MONTH ? BASELINE_MONTH : null);
  const ownMonth = override?.startMonth ?? null;
  const latest = positionMonth && ownMonth ? (ownMonth > positionMonth ? ownMonth : positionMonth) : ownMonth ?? positionMonth;
  return latest ? `${latest}-01` : null;
}
