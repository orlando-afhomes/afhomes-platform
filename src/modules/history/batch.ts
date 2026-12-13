/**
 * Staff history entry (owner decisions 2026-12-13). Legacy records are typed into the app as one
 * batch and saved only after an Administrator or Super Administrator approves the whole batch.
 * The person who entered the batch can never approve it. Only total paid amounts are entered, not
 * every receipt. Pure rules only; no storage or authorization here.
 */

export type HistoryBatchStatus = "draft" | "submitted" | "approved" | "rejected";

export type HistoryBatchActor = { id: string; roles: readonly string[] };

const APPROVER_ROLES: ReadonlySet<string> = new Set(["admin", "super_admin"]);

/** Only an Administrator or Super Administrator, and never the person who entered the batch. */
export function canApproveHistoryBatch(
  actor: HistoryBatchActor,
  batch: { enteredById: string },
): { ok: true } | { ok: false; reason: string } {
  if (actor.id === batch.enteredById) return { ok: false, reason: "The person who entered a history batch cannot approve it." };
  if (!actor.roles.some((role) => APPROVER_ROLES.has(role))) return { ok: false, reason: "Only an Administrator or Super Administrator can approve a history batch." };
  return { ok: true };
}

/** Legal status moves for a batch. Approval is the only way into "approved", and it is final. */
export function nextBatchStatus(current: HistoryBatchStatus, action: "submit" | "approve" | "reject" | "return"): HistoryBatchStatus | null {
  if (current === "draft" && action === "submit") return "submitted";
  if (current === "submitted" && action === "approve") return "approved";
  if (current === "submitted" && action === "reject") return "rejected";
  if (current === "submitted" && action === "return") return "draft";
  return null;
}

/** Sum in whole centavos, rejecting any non-integer or negative amount (no floating-point money). */
export function sumCentavos(amounts: readonly number[]): number {
  let total = 0;
  for (const amount of amounts) {
    if (!Number.isSafeInteger(amount) || amount < 0) throw new Error("Amounts must be whole non-negative centavos.");
    total += amount;
  }
  return total;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Validates one historical sale row: a real date, a positive price and a total paid within the price. */
export function historySaleErrors(row: { priceCentavos: number; totalPaidCentavos: number; date: string }): string[] {
  const errors: string[] = [];
  if (!DATE_ONLY.test(row.date)) errors.push("The date must be a valid calendar date (YYYY-MM-DD).");
  else if (row.date < "2025-01-01") errors.push("History starts on 1 January 2025.");
  if (!Number.isSafeInteger(row.priceCentavos) || row.priceCentavos <= 0) errors.push("The contract price must be greater than zero.");
  if (!Number.isSafeInteger(row.totalPaidCentavos) || row.totalPaidCentavos < 0) errors.push("The total paid must be zero or more.");
  else if (row.totalPaidCentavos > row.priceCentavos) errors.push("The total paid cannot be more than the contract price.");
  return errors;
}
