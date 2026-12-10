import { route } from "@/server/api/route";
import { pathId } from "@/server/api/validate";
import { getPayoutEvidence } from "@/server/services/commissions";

export const GET = route({ write: false, template: "GET /commissions/{id}/evidence" }, async ({ actor, params }) => ({
  body: { evidence: await getPayoutEvidence(actor, pathId(params.id, "Commission")) },
}));
