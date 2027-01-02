import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import type { Contract } from "@/modules/contracts/types";
import { hasPortalAccess } from "@/modules/customer-portal/access";
import { secondHolder, type FamilyHolder } from "@/modules/customer-portal/family";
import type { SupplementaryHolder } from "@/modules/customers/types";
import type { Membership } from "@/modules/membership/types";
import { dbRead } from "@/server/db";
import { MEMBERSHIP_FIELDS, toMembership, type MembershipRow } from "@/server/repositories/records";
import { FAMILY_COOKIE } from "@/server/auth/session-constants";
import { familyKey, sessionTokenHash } from "@/server/security/portal-secret";
import { switchedOn } from "@/server/services/vip-work/store";

/** The app of the second cardholder stays off on the live site until the owner turns it on. While it is off, its tables are never touched. */
export const familyAppOn = () => switchedOn("AFHOMES_FAMILY_APP_LIVE");

/** The second cardholder who may look at this card now, with the key their access must carry; null when nobody may. */
export function familyPersonOf(
  membership: Pick<Membership, "id" | "customerId" | "cardId" | "status" | "cardState">,
  contract: Pick<Contract, "benefits" | "replacedByContractId"> | null | undefined,
  extra: SupplementaryHolder | null | undefined,
): { holder: FamilyHolder; holderKey: string } | null {
  if (!membership.cardId || !hasPortalAccess(membership.status) || contract?.replacedByContractId) return null;
  const holder = secondHolder(extra, contract?.benefits?.supplementaryHolders);
  if (!holder) return null;
  return { holder, holderKey: familyKey({ membershipId: membership.id, customerId: membership.customerId, issueNumber: membership.cardState?.issueNumber ?? 1 }, holder) };
}

/** A card with what names its second cardholder. SQL Connect refuses the same relation twice in one selection, so both are widened in place. */
export const FAMILY_CARD_FIELDS = MEMBERSHIP_FIELDS.replace("customer { id } contract { id }", "customer { id profile } contract { id details }");
export type FamilyCardRow = MembershipRow & {
  customer: { id: string; profile: { supplementaryHolder?: SupplementaryHolder | null } | null };
  contract: { id: string; details: Pick<Contract, "benefits" | "replacedByContractId"> | null };
};
export const familyPersonOn = (row: FamilyCardRow) => familyPersonOf(toMembership(row), row.contract.details, row.customer.profile?.supplementaryHolder);

/** A signed-in second cardholder, resolved from their own cookie alone. Server only. It never names the main cardholder. */
export type FamilySession = { id: string; accessId: string; membership: Membership; holder: FamilyHolder };

type SessionRow = {
  id: string; accessVersion: number; expiresAt: string; revokedAt: string | null;
  access: { id: string; version: number; holderKey: string; customer: { id: string }; membership: FamilyCardRow };
};

/**
 * One read, and every condition again at each request: the switch, the session, the version, the present holder of the card, the
 * card's state and issue, and the person on the customer record. Each of them ends the access even if nobody ended the sessions.
 */
export async function readFamilySession(cookie: string | undefined): Promise<FamilySession | null> {
  if (!familyAppOn() || !cookie || !/^[A-Za-z0-9_-]{43}$/.test(cookie)) return null;
  const { portalFamilySessions } = await dbRead<{ portalFamilySessions: SessionRow[] }>(
    `query($token: String!) { portalFamilySessions(where: { tokenHash: { eq: $token } }, limit: 1) {
      id accessVersion expiresAt revokedAt
      access { id version holderKey customer { id } membership { ${FAMILY_CARD_FIELDS} } }
    } }`,
    { token: sessionTokenHash(cookie) },
  );
  const row = portalFamilySessions[0];
  if (!row || row.revokedAt || Date.parse(row.expiresAt) <= Date.now() || row.accessVersion !== row.access.version) return null;
  const { access } = row;
  const person = familyPersonOn(access.membership);
  if (!person || access.customer.id !== access.membership.customer.id || access.holderKey !== person.holderKey) return null;
  return { id: row.id, accessId: access.id, membership: toMembership(access.membership), holder: person.holder };
}

/** The second cardholder of the page being rendered. Cached for one request. */
export const currentFamilySession = cache(async (): Promise<FamilySession | null> => readFamilySession((await cookies()).get(FAMILY_COOKIE)?.value));
