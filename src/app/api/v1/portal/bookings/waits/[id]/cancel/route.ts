import { portalRoute } from "@/server/api/portal-route";
import { idField } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { memberLeaveWait } from "@/server/services/booking-member";

/** The member leaves the waiting list. */
export const POST = portalRoute({ write: true }, async ({ session, params }) => {
  await memberLeaveWait(session, parse(idField, params.id));
  return { ok: true };
});
