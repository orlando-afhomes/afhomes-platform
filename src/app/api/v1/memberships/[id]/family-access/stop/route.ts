import { route } from "@/server/api/route";
import { FamilyStopBody } from "@/server/api/schemas";
import { parse, pathId } from "@/server/api/validate";
import { stopFamilyAccess } from "@/server/services/family-access";

/** Ends the member app access of the second cardholder, with a written reason. */
export const POST = route({ write: true, template: "POST /memberships/{id}/family-access/stop" }, async ({ actor, params, body }) => {
  await stopFamilyAccess(actor, pathId(params.id, "Membership"), parse(FamilyStopBody, body).reason);
  return { body: { ok: true } };
});
