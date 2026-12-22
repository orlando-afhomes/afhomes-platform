import { route } from "@/server/api/route";
import { readAllowanceRates, saveAllowanceRate } from "@/server/services/allowance-rates";

export const GET = route({ write: false, template: "GET /commissions/allowance-rates" }, async ({ actor }) => ({
  body: await readAllowanceRates(actor),
}));

export const POST = route({ write: true, template: "POST /commissions/allowance-rates" }, async ({ actor, body }) => ({
  body: await saveAllowanceRate(actor, body),
}));
