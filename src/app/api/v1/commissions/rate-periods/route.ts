import { route } from "@/server/api/route";
import { CommissionRatePeriodBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { createRatePeriod } from "@/server/services/commissions";

export const POST = route({ write: true, template: "POST /commissions/rate-periods" }, async ({ actor, body }) => ({
  status: 201,
  body: { period: await createRatePeriod(actor, parse(CommissionRatePeriodBody, body)) },
}));
