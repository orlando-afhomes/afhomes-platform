import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { hasPortalAccess } from "@/modules/customer-portal/access";
import type { Membership } from "@/modules/membership/types";
import { dbRead } from "@/server/db";
import { MEMBERSHIP_FIELDS, toMembership, type MembershipRow } from "@/server/repositories/records";
import { PORTAL_COOKIE } from "@/server/auth/session-constants";
import { sessionTokenHash } from "@/server/security/portal-secret";

/** A signed-in member, resolved from the cookie alone. Server only: it holds the full membership and is never sent to the browser. */
export type PortalSession = {
  id: string;
  accessId: string;
  accessVersion: number;
  customerId: string;
  /** The card as it was at this request. */
  membership: Membership;
  customer: { displayName: string; firstName: string | null };
  photoFileId: string | null;
  photoPath: string | null;
  openedAt: string | null;
  /** The yearly gifts the member claimed, and whether the app claims new ones by itself. */
  claimedGifts: number[];
  /** Ids of the messages the member has already seen. */
  seenMessages: string[];
  autoClaim: boolean;
};

type SessionRow = {
  id: string; accessVersion: number; expiresAt: string; revokedAt: string | null;
  access: {
    id: string; version: number; photoFileId: string | null; photoPath: string | null; openedAt: string | null; claimedGifts: number[] | null; seenMessages: string[] | null; autoClaim: boolean;
    customer: { id: string; displayName: string; profile: Record<string, unknown> | null };
    membership: MembershipRow;
  };
};

/**
 * One database read for the session and the card. Everything that can end access is checked here on every request, so a
 * transfer, a cancellation or a new code takes effect at once even if some other change forgot to end the sessions.
 */
export async function readPortalSession(cookie: string | undefined): Promise<PortalSession | null> {
  if (!cookie || !/^[A-Za-z0-9_-]{43}$/.test(cookie)) return null;
  const { portalSessions } = await dbRead<{ portalSessions: SessionRow[] }>(
    `query($token: String!) { portalSessions(where: { tokenHash: { eq: $token } }, limit: 1) {
      id accessVersion expiresAt revokedAt
      access { id version photoFileId photoPath openedAt claimedGifts seenMessages autoClaim customer { id displayName profile } membership { ${MEMBERSHIP_FIELDS} } }
    } }`,
    { token: sessionTokenHash(cookie) },
  );
  const row = portalSessions[0];
  if (!row || row.revokedAt || Date.parse(row.expiresAt) <= Date.now() || row.accessVersion !== row.access.version) return null;
  const { access } = row;
  const membership = toMembership(access.membership);
  if (membership.customerId !== access.customer.id || !membership.cardId || !hasPortalAccess(membership.status)) return null;
  const firstName = access.customer.profile?.firstName;
  return {
    id: row.id, accessId: access.id, accessVersion: row.accessVersion, customerId: access.customer.id, membership,
    customer: { displayName: access.customer.displayName, firstName: typeof firstName === "string" && firstName.trim() ? firstName.trim() : null },
    photoFileId: access.photoFileId, photoPath: access.photoPath, openedAt: access.openedAt,
    claimedGifts: access.claimedGifts ?? [], seenMessages: access.seenMessages ?? [], autoClaim: access.autoClaim,
  };
}

/** The member of the page being rendered. Cached for one request, so a layout and its page share one check. */
export const currentPortalSession = cache(async (): Promise<PortalSession | null> => readPortalSession((await cookies()).get(PORTAL_COOKIE)?.value));
