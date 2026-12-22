import { route } from "@/server/api/route";
import { CommissionRateRemoveBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { removeRate } from "@/server/services/commissions";

export const POST = route({ write: true, template: "POST /commissions/rates/remove" }, async ({ actor, body }) => {
  await removeRate(actor, parse(CommissionRateRemoveBody, body));
  return { status: 201, body: { ok: true } };
});
