import { portalForm } from "@/server/api/portal-route";
import { PortalActivateBody } from "@/server/api/schemas";
import { activateFamily, findFamilyCard } from "@/server/services/family-access";
import { assertPinFormat } from "@/server/services/portal-access";

/** Opens the app of the second cardholder with their one-time code from staff and their own new PIN. */
export const POST = portalForm({
  quota: "member-activate",
  family: true,
  schema: PortalActivateBody,
  check: ({ pin }) => assertPinFormat(pin),
  load: ({ vipNumber }) => findFamilyCard(vipNumber),
  open: (card, { code, pin }) => activateFamily(card, code, pin),
});
