import { route } from "@/server/api/route";
import { TeamsQuery } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { teamsReport } from "@/server/services/reports";

export const GET = route({ write: false, template: "GET /reports/teams" }, async ({ actor, request }) => ({
  body: await teamsReport(actor, parse(TeamsQuery, Object.fromEntries(request.nextUrl.searchParams))),
}));
