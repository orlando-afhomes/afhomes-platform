import { portalRoute } from "@/server/api/portal-route";
import { idField } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { memberCancelTable } from "@/server/services/booking-member";

/** The member cancels their own table. */
export const POST = portalRoute({ write: true }, async ({ session, params }) => {
  await memberCancelTable(session, parse(idField, params.id));
  return { ok: true };
});
