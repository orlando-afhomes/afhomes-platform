import { route } from "@/server/api/route";
import { CollectionsQuery } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { propertyPaymentsReport } from "@/server/services/igp-receipts";

export const GET = route({ write: false, template: "GET /reports/property-payments" }, async ({ actor, request }) => ({
  body: await propertyPaymentsReport(actor, parse(CollectionsQuery, Object.fromEntries(request.nextUrl.searchParams))),
}));
