/**
 * Public /verify search limit (owner decision 2026-12-02): every search counts, one device gets a set number of
 * tries, and all tries come back together when the reset time passes. The Super Administrator sets both values.
 */
export type VerifyLimit = { maxSearches: number; resetHours: number };

export const VERIFY_LIMIT_DEFAULT: VerifyLimit = { maxSearches: 3, resetHours: 24 };
export const VERIFY_MAX_SEARCHES_RANGE = { min: 1, max: 20 } as const;
export const VERIFY_RESET_OPTIONS = [
  { hours: 24, label: "24 hours" },
  { hours: 72, label: "3 days" },
  { hours: 120, label: "5 days" },
  { hours: 168, label: "1 week" },
] as const;

/** An internet address is shared by offices and Wi-Fi, so it gets this many times the per-device tries. */
export const VERIFY_IP_FACTOR = 5;

export function resetLabel(hours: number): string {
  return VERIFY_RESET_OPTIONS.find((option) => option.hours === hours)?.label ?? `${hours} hours`;
}

/** The first problem with a proposed limit, or null when it is allowed. */
export function verifyLimitProblem(limit: VerifyLimit): string | null {
  if (!Number.isInteger(limit.maxSearches) || limit.maxSearches < VERIFY_MAX_SEARCHES_RANGE.min || limit.maxSearches > VERIFY_MAX_SEARCHES_RANGE.max) {
    return `Enter a number of tries from ${VERIFY_MAX_SEARCHES_RANGE.min} to ${VERIFY_MAX_SEARCHES_RANGE.max}.`;
  }
  if (!VERIFY_RESET_OPTIONS.some((option) => option.hours === limit.resetHours)) return "Choose 24 hours, 3 days, 5 days or 1 week.";
  return null;
}

export type QuotaRow = { id: string; windowStartedAt: string; searches: number };
export type QuotaPlan =
  | { allowed: false; resetAt: string }
  | { allowed: true; remaining: number; resetAt: string; device: { searches: number; windowStartedAt: string }; ip: { searches: number; windowStartedAt: string } };

/**
 * Decide one search from the two stored counters. A window that has run its course counts as empty, so all tries
 * return at once; the clock starts at the first search of a window.
 */
export function planQuota(deviceRow: QuotaRow | null, ipRow: QuotaRow | null, limit: VerifyLimit, nowMs: number): QuotaPlan {
  const resetMs = limit.resetHours * 3_600_000;
  const live = (row: QuotaRow | null) => (row && nowMs - Date.parse(row.windowStartedAt) < resetMs ? row : null);
  const resetAtOf = (startedAt: string) => new Date(Date.parse(startedAt) + resetMs).toISOString();
  const device = live(deviceRow);
  const ip = live(ipRow);
  if (device && device.searches >= limit.maxSearches) return { allowed: false, resetAt: resetAtOf(device.windowStartedAt) };
  if (ip && ip.searches >= limit.maxSearches * VERIFY_IP_FACTOR) return { allowed: false, resetAt: resetAtOf(ip.windowStartedAt) };
  const nowIso = new Date(nowMs).toISOString();
  const deviceStart = device?.windowStartedAt ?? nowIso;
  const used = (device?.searches ?? 0) + 1;
  return {
    allowed: true,
    remaining: limit.maxSearches - used,
    resetAt: resetAtOf(deviceStart),
    device: { searches: used, windowStartedAt: deviceStart },
    ip: { searches: (ip?.searches ?? 0) + 1, windowStartedAt: ip?.windowStartedAt ?? nowIso },
  };
}
