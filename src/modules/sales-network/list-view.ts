import type { OrgMember, SellerProfile } from "@/modules/organization/types";

/** The seller details the member list carries: contact (print screens) and photo (avatars). Everything else comes with the single-member read. */
export const LIST_PROFILE_KEYS = ["email", "mobileNumber", "profilePhotoUrl"] as const;

/** True when a member already carries the whole seller profile (a single-member read), not just the list fields. */
export function hasFullSellerProfile(member: Pick<OrgMember, "sellerProfile">): boolean {
  return Boolean(member.sellerProfile?.address);
}

/**
 * A member as the list shows it: no address, government ID, date of birth, TIN or business details. This keeps the list small as the network
 * grows and stops sending every seller's personal data to everyone who may list members.
 */
export function slimMemberForList(member: OrgMember): OrgMember {
  const profile = member.sellerProfile;
  if (!profile) return member;
  const slim: Partial<SellerProfile> = {};
  for (const key of LIST_PROFILE_KEYS) {
    if (profile[key] !== undefined) (slim as Record<string, unknown>)[key] = profile[key];
  }
  return { ...member, sellerProfile: slim as SellerProfile };
}
