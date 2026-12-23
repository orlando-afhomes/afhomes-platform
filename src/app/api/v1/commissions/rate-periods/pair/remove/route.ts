import { route } from "@/server/api/route";
import { CommissionRatePairRemoveBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { removeRatePair } from "@/server/services/commissions";

export const POST = route({ write: true, template: "POST /commissions/rate-periods/pair/remove" }, async ({ actor, body }) => {
  await removeRatePair(actor, parse(CommissionRatePairRemoveBody, body));
  return { body: { ok: true } };
});
