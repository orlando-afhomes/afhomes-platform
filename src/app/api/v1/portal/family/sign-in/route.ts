import { portalForm } from "@/server/api/portal-route";
import { PortalSignInBody } from "@/server/api/schemas";
import { findFamilyCard, signInFamily } from "@/server/services/family-access";

/** Sign-in of the second cardholder with the VIP Number and their own PIN. */
export const POST = portalForm({
  quota: "member-signin",
  family: true,
  schema: PortalSignInBody,
  load: ({ vipNumber }) => findFamilyCard(vipNumber),
  open: (card, { pin }) => signInFamily(card, pin),
});
