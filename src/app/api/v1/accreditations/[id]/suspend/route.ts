import { route } from "@/server/api/route";
import { AccreditationSuspendBody } from "@/server/api/schemas";
import { parse, pathId } from "@/server/api/validate";
import { suspendAccreditation } from "@/server/services/accreditation";

export const POST = route({ write: true, template: "POST /accreditations/{id}/suspend" }, async ({ actor, params, body }) => ({
  body: { accreditation: await suspendAccreditation(actor, pathId(params.id, "Accreditation"), parse(AccreditationSuspendBody, body)) },
}));
