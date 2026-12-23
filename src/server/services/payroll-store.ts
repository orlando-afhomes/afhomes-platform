import "server-only";
import type { Actor } from "@/server/auth/actor";
import { dbRead, dbWrite, uniqueViolation } from "@/server/db";
import { conflict, transact } from "./common";
import type { CommissionEffects } from "./commissions";

export async function readPayroll<T>(month: string) {
  const { leaderPayroll } = await dbRead<{ leaderPayroll: { version: number; state: T } | null }>(
    "query($m: String!) { leaderPayroll(key: { month: $m }) { version state } }", { m: month },
  );
  return leaderPayroll;
}

/** The snapshot and every ledger change use the same compare-and-swap and audit transaction. */
export async function writePayroll(actor: Actor, month: string, version: number | undefined, state: object, action: string, relatedId?: string, effects?: CommissionEffects, details?: Record<string, unknown>) {
  const update = version !== undefined;
  try {
    await transact(actor, {
      variableDefinitions: [`$m: String!, $state: Any!${update ? ", $version: Int!" : ""}`, ...(effects?.definitions ?? [])].join(", "),
      variables: { m: month, state, ...(update ? { version } : {}), ...effects?.variables },
      fields: [update
        ? 'save: leaderPayroll_updateMany(where: { month: { eq: $m }, version: { eq: $version } }, data: { state: $state, version_update: { inc: 1 } }) @check(expr: "this == 1", message: "STALE_ROW")'
        : "save: leaderPayroll_insert(data: { month: $m, state: $state })", ...(effects?.fields ?? [])].join("\n"),
      audit: [{ action: `LEADER_PAYROLL_${action.toUpperCase().replaceAll("-", "_")}`, entityType: "leader_payroll", entityId: month, details: { module: "commissions", ...(relatedId ? { relatedId } : {}), ...details } }, ...(effects?.audits ?? [])],
    });
  } catch (error) {
    if (!update && uniqueViolation(error)) throw conflict("retry", "Another payroll change was saved. Reload and try again.");
    throw error;
  }
}

/** One counter for every allowance rate change, so payroll is never prepared from rates that just changed. */
const RATE_REVISION_KEY = "allowance-rates";
export const RATE_REVISION_BUMP = `rates: commissionRateLock_updateMany(where: { scheduleKey: { eq: "${RATE_REVISION_KEY}" } }, data: { version_update: { inc: 1 } })`;

/** The row must exist before a transaction can update or check it. */
export async function ensureRateRevision(): Promise<void> {
  await dbWrite(`mutation { commissionRateLock_upsert(data: { scheduleKey: "${RATE_REVISION_KEY}" }) }`, {});
}

export async function readRateRevision(): Promise<number> {
  await ensureRateRevision();
  const { commissionRateLock } = await dbRead<{ commissionRateLock: { version: number } | null }>(
    `query { commissionRateLock(key: { scheduleKey: "${RATE_REVISION_KEY}" }) { version } }`,
  );
  return commissionRateLock?.version ?? 0;
}

/** Aborts the transaction when a rate changed since `readRateRevision`. */
export function guardRateRevision(effects: CommissionEffects, revision: number): void {
  effects.definitions.push("$ratesVersion: Int!");
  effects.variables.ratesVersion = revision;
  effects.fields.push(`ratesCheck: commissionRateLock_updateMany(where: { scheduleKey: { eq: "${RATE_REVISION_KEY}" }, version: { eq: $ratesVersion } }, data: { version: $ratesVersion }) @check(expr: "this == 1", message: "STALE_ROW")`);
}

export async function readPayrollMonthLock(month: string) {
  const result = await dbRead<{ monthLock: { version: number; closedAt: unknown | null } | null }>(
    "query($m: String!) { monthLock(key: { month: $m }) { version closedAt } }", { m: month },
  );
  return result.monthLock;
}

/** Every month whose figures are closed, used to place a correction in the first open month. */
export async function readClosedPayrollMonths(): Promise<string[]> {
  const result = await dbRead<{ monthLocks: Array<{ month: string; closedAt: unknown | null }> }>(
    "query { monthLocks { month closedAt } }",
  );
  return result.monthLocks.filter((lock) => lock.closedAt != null).map((lock) => lock.month);
}
