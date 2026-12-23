import { route } from "@/server/api/route";
import { CommissionRatePeriodEditBody } from "@/server/api/schemas";
import { parse, pathId } from "@/server/api/validate";
import { editRatePeriod } from "@/server/services/commissions";

export const POST = route({ write: true, template: "POST /commissions/rate-periods/{id}/edit" }, async ({ actor, params, body }) => ({
  body: { period: await editRatePeriod(actor, pathId(params.id, "Rate period"), parse(CommissionRatePeriodEditBody, body)) },
}));
