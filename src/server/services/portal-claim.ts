import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import type { PortalClaim } from "@/modules/customer-portal/types";
import type { PortalSession } from "@/server/auth/portal-session";
import { quotaKey } from "@/server/security/client-identity";
import { conflict, transact, type AuditSpec } from "@/server/services/common";
import { loadMemberRecord } from "@/server/services/portal-view";
import { consumeMemberQuota } from "@/server/services/verify-quota";

/**
 * The member taps "Claim", or turns automatic claiming on or off. It only records what the member has seen: no points are added,
 * removed or moved, and staff numbers never change (doc 09: released points are usable from their release).
 */
export async function claimPoints(session: PortalSession, auto?: boolean): Promise<PortalClaim> {
  const { overview, receivedYears } = await loadMemberRecord(session);
  const { claim, notice } = overview;
  if (notice) throw conflict("card_stopped", "The card cannot be used right now. Call AFhomes.");
  const nextAuto = auto ?? session.autoClaim;
  if (!claim.total && nextAuto === session.autoClaim) return claim;
  // Claiming itself is never held back: there are only a few yearly gifts to claim.
  if (nextAuto !== session.autoClaim) await consumeMemberQuota("member-claim", quotaKey("d", session.accessId, "member-claim:"), null);
  const audit = (action: string, newValue: string): AuditSpec => ({ action, actorClass: "customer", entityType: "membership", entityId: session.membership.id, details: { module: "membership", displayReference: session.membership.cardId, newValue } });
  await transact(null, {
    variableDefinitions: "$id: UUID!, $v: Int!, $customer: UUID!, $years: [Int!]!, $auto: Boolean!",
    // The version and holder checks stop a session that ended meanwhile. Every arrived gift is written, so turning automatic claiming off never brings old ones back.
    fields: 'row: portalAccess_updateMany(where: { id: { eq: $id }, version: { eq: $v }, customer: { id: { eq: $customer } } }, data: { claimedGifts: $years, autoClaim: $auto }) @check(expr: "this == 1", message: "ACCESS_CHANGED")',
    variables: { id: session.accessId, v: session.accessVersion, customer: session.customerId, years: [...new Set([...session.claimedGifts, ...receivedYears])], auto: nextAuto },
    audit: [
      ...(claim.total ? [audit(BUSINESS_AUDIT_ACTIONS.MEMBER_POINTS_CLAIMED, `${claim.total} points, gift year ${claim.years.join(", ")}`)] : []),
      ...(nextAuto !== session.autoClaim ? [audit(BUSINESS_AUDIT_ACTIONS.MEMBER_AUTO_CLAIM_CHANGED, nextAuto ? "on" : "off")] : []),
    ],
    markers: { ACCESS_CHANGED: conflict("retry", "Your app access changed at the same moment. Try again.") },
  });
  return { ...claim, auto: nextAuto };
}
