import { route } from "@/server/api/route";
import { AccreditationLiftSuspensionBody } from "@/server/api/schemas";
import { parse, pathId } from "@/server/api/validate";
import { liftSuspension } from "@/server/services/accreditation";

export const POST = route({ write: true, template: "POST /accreditations/{id}/lift-suspension" }, async ({ actor, params, body }) => ({
  body: { accreditation: await liftSuspension(actor, pathId(params.id, "Accreditation"), parse(AccreditationLiftSuspensionBody, body)) },
}));
