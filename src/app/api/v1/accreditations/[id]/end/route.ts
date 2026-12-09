import { route } from "@/server/api/route";
import { AccreditationEndBody } from "@/server/api/schemas";
import { parse, pathId } from "@/server/api/validate";
import { endAccreditation } from "@/server/services/accreditation";

export const POST = route({ write: true, template: "POST /accreditations/{id}/end" }, async ({ actor, params, body }) => ({
  body: { accreditation: await endAccreditation(actor, pathId(params.id, "Accreditation"), parse(AccreditationEndBody, body)) },
}));
