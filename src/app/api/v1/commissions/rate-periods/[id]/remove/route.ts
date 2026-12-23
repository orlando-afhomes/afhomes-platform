import { route } from "@/server/api/route";
import { CommissionRatePeriodRemoveBody } from "@/server/api/schemas";
import { parse, pathId } from "@/server/api/validate";
import { removeRatePeriod } from "@/server/services/commissions";

export const POST = route({ write: true, template: "POST /commissions/rate-periods/{id}/remove" }, async ({ actor, params, body }) => {
  await removeRatePeriod(actor, pathId(params.id, "Rate period"), parse(CommissionRatePeriodRemoveBody, body));
  return { body: { ok: true } };
});
