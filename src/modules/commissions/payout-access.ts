import { hasOperationPermission } from "@/modules/identity/permissions";
import type { DevIdentity } from "@/modules/identity/types";

/**
 * The same visibility rule as the commission list: an approver sees every payout, and a seller
 * sees only their own with `commission.viewOwn`. Team views never receive payout proof.
 */
export function mayViewCommissionPayout(identity: DevIdentity, recipientMemberId: string): boolean {
  if (hasOperationPermission(identity, "commission.approve") || hasOperationPermission(identity, "commission.viewAll")) return true;
  return identity.status === "active"
    && Boolean(identity.memberId)
    && identity.memberId === recipientMemberId
    && hasOperationPermission(identity, "commission.viewOwn");
}
