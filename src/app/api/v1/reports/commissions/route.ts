import { route } from "@/server/api/route";
import { TeamsQuery } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { commissionGraphsReport } from "@/server/services/reports";

export const GET = route({ write: false, template: "GET /reports/commissions" }, async ({ actor, request }) => ({
  body: await commissionGraphsReport(actor, parse(TeamsQuery, Object.fromEntries(request.nextUrl.searchParams))),
}));
