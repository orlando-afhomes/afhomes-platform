import { route } from "@/server/api/route";
import { CommissionRatePairEditBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { editRatePair } from "@/server/services/commissions";

export const POST = route({ write: true, template: "POST /commissions/rate-periods/pair/edit" }, async ({ actor, body }) => ({
  body: { periods: await editRatePair(actor, parse(CommissionRatePairEditBody, body)) },
}));
