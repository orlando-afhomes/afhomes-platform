import "server-only";
import type { Actor } from "@/server/auth/actor";
import { dbRead, uniqueViolation } from "@/server/db";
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
