import { portalRoute } from "@/server/api/portal-route";
import { idField, PortalCancelBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { memberCancelStay } from "@/server/services/booking-member";

/** The member cancels their own stay. `expected` is what the screen told them, so points are never lost by surprise. */
export const POST = portalRoute({ write: true }, async ({ session, params, request }) => {
  await memberCancelStay(session, parse(idField, params.id), parse(PortalCancelBody, await request.json().catch(() => null)).expected);
  return { ok: true };
});
