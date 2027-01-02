import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { computeValidityEnd, deemedClaimDate, extraYearsOf } from "@/modules/membership/rules";
import type { CardClaimInput, Membership } from "@/modules/membership/types";
import type { Actor } from "@/server/auth/actor";
import { loadContract, loadMembership } from "@/server/repositories/records";
import { conflict, nowIso, today, transact } from "@/server/services/common";

/**
 * Records the Card Claim Date and starts validity from it (doc 06 §4.3, 2026-12-27).
 * On or after the first settlement anniversary the claim is deemed on that day.
 */
export async function writeClaim(actor: Actor | null, membership: Membership, input: CardClaimInput = {}): Promise<Membership> {
  const deadline = membership.fullSettlementDate ? deemedClaimDate(membership.fullSettlementDate) : null;
  if (!deadline) throw conflict("invalid_dates", "The full settlement date is invalid.");
  const current = today();
  const deemed = current >= deadline;
  const claimDate = deemed ? deadline : current;
  const found = await loadContract(membership.contractId);
  const years = (found?.contract as { validityYears?: number } | undefined)?.validityYears;
  const validityEndDate = years ? computeValidityEnd(claimDate, years + extraYearsOf(membership.cardState)) : null;
  if (!validityEndDate) throw conflict("terms_missing", "The contract's validity years are missing.");
  const action = deemed ? BUSINESS_AUDIT_ACTIONS.CARD_CLAIM_DEEMED : BUSINESS_AUDIT_ACTIONS.CARD_CLAIM_RECORDED;
  const history = [...(membership.history ?? []), { at: nowIso(), actorId: actor?.userId ?? "system", event: action, note: claimDate }];
  const termsVersion = input.termsVersion?.trim();
  const signatureReference = input.signatureReference?.trim();
  const details = { ...(termsVersion ? { termsVersion } : {}), ...(signatureReference ? { signatureReference } : {}) };
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $claim: Date!, $kind: String!, $end: Date!, $h: Any!, $details: Any!",
    fields: 'row: membership_updateMany(where: { id: { eq: $id }, cardClaimDate: { isNull: true } }, data: { cardClaimDate: $claim, cardClaimKind: $kind, validityEndDate: $end, history: $h, details: $details })\nquery @redact { m: membership(id: $id) @check(expr: "response.row == 1", message: "ALREADY_CLAIMED") { id } }',
    variables: { id: membership.id, claim: claimDate, kind: deemed ? "deemed" : "actual", end: validityEndDate, h: history, details },
    audit: [{ action, entityType: "membership", entityId: membership.id, details: { module: "membership", newValue: claimDate, relatedRecordIds: [membership.contractId] } }],
    markers: { ALREADY_CLAIMED: conflict("already_claimed", "The card claim was recorded by someone else.") },
  });
  return { ...membership, ...details, cardClaimDate: claimDate, cardClaimKind: deemed ? "deemed" : "actual", validityEndDate, history };
}

/**
 * There is no scheduled job yet, so a deemed claim is recorded the first time the card is read
 * on or after its deadline.
 */
export async function withDeemedClaim(actor: Actor | null, membership: Membership): Promise<Membership> {
  if (membership.status !== "active" || !membership.cardId || membership.cardClaimDate || !membership.fullSettlementDate) return membership;
  const deadline = deemedClaimDate(membership.fullSettlementDate);
  if (!deadline || today() < deadline) return membership;
  try {
    return await writeClaim(actor, membership);
  } catch (error) {
    // Another read recorded it first.
    if ((error as { code?: string }).code !== "already_claimed") throw error;
    return (await loadMembership(membership.id)) ?? membership;
  }
}
