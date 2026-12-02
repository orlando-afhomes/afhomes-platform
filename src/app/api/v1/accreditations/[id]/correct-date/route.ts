import { route } from "@/server/api/route";
import { AccreditationDateCorrectionBody } from "@/server/api/schemas";
import { parse, pathId } from "@/server/api/validate";
import { correctAccreditationDate } from "@/server/services/accreditation";

export const POST = route({ write: true, template: "POST /accreditations/{id}/correct-date" }, async ({ actor, params, body }) => ({
  body: { accreditation: await correctAccreditationDate(actor, pathId(params.id, "Accreditation"), parse(AccreditationDateCorrectionBody, body)) },
}));
