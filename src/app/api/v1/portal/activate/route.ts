import { portalForm } from "@/server/api/portal-route";
import { PortalActivateBody } from "@/server/api/schemas";
import { activatePortal, assertPinFormat, findPortalCard } from "@/server/services/portal-access";

/** Opens the member app with the one-time code from staff and the member's own new PIN. */
export const POST = portalForm({
  quota: "member-activate",
  schema: PortalActivateBody,
  check: ({ pin }) => assertPinFormat(pin),
  load: ({ vipNumber }) => findPortalCard(vipNumber),
  open: (card, { code, pin }) => activatePortal(card, code, pin),
});
