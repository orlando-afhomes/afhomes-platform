import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import type { Contract } from "@/modules/contracts/types";
import { exceedsLateLimit, lateSummary } from "@/modules/finance/rules";
import type { Payment } from "@/modules/finance/types";
import type { LateReview, Membership } from "@/modules/membership/types";
import type { Actor } from "@/server/auth/actor";
import { loadMembership, loadPaymentsOfContract } from "@/server/repositories/records";
import { today, transact, versionedUpdate } from "@/server/services/common";

/** Saves the late payment review with its audit entry, only if the membership was not changed since it was read. */
export async function saveLateReview(actor: Actor | null, membership: Membership, review: LateReview, action: string): Promise<Membership> {
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $v: Int!, $review: Any!",
    fields: versionedUpdate("membership", "row", "id", "v", "lateReview: $review"),
    variables: { id: membership.id, v: membership.version ?? 0, review },
    audit: [{ action, entityType: "membership", entityId: membership.id, details: { module: "stay-points", displayReference: membership.cardId, newValue: review.status, reason: review.reason ?? `${review.count} late payments, ${review.days} days` } }],
  });
  return { ...membership, lateReview: review, version: (membership.version ?? 0) + 1 };
}

/**
 * Puts the yearly gifts on hold the first time the limit is passed (doc 09, 2026-12-27). There is no scheduled job,
 * so it is recorded when the membership is read. Only Recheck or Confirm loss moves it afterwards.
 */
export async function withLateHold(actor: Actor | null, membership: Membership, contract: Contract, payments?: Payment[]): Promise<Membership> {
  const status = membership.lateReview?.status;
  // An older contract saved without a payment schedule has nothing that can be late.
  if (status === "held" || status === "lost" || membership.status === "cancelled" || !contract.schedule) return membership;
  const summary = lateSummary(contract, payments ?? await loadPaymentsOfContract(contract.id, null), today());
  if (!exceedsLateLimit(summary)) return membership;
  const review: LateReview = { status: "held", date: today(), count: summary.count, days: summary.days, actorId: actor?.userId ?? "system" };
  try {
    return await saveLateReview(actor, membership, review, BUSINESS_AUDIT_ACTIONS.LATE_PAYMENT_HOLD_APPLIED);
  } catch (error) {
    // Another read saved first; use what is stored now.
    if ((error as { code?: string }).code !== "retry") throw error;
    return (await loadMembership(membership.id)) ?? membership;
  }
}
