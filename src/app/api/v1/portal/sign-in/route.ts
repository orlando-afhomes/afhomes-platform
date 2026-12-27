import { portalForm } from "@/server/api/portal-route";
import { PortalSignInBody } from "@/server/api/schemas";
import { findPortalCard, signInPortal } from "@/server/services/portal-access";

/** Member sign-in with VIP Number and PIN. */
export const POST = portalForm({
  quota: "member-signin",
  schema: PortalSignInBody,
  load: ({ vipNumber }) => findPortalCard(vipNumber),
  open: (card, { pin }) => signInPortal(card, pin),
});
