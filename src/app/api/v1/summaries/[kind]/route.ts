import { route } from "@/server/api/route";
import { SummaryQuery } from "@/server/api/schemas";
import { ApiError } from "@/server/api/errors";
import { parse } from "@/server/api/validate";
import { dashboardOverview, receiptsSummary, salesSummary } from "@/server/services/summaries";

/** Server-computed totals for pages that used to add up whole lists in the browser (IR-4B0E). One kind per page family. */
export const GET = route({ write: false, template: "GET /summaries/{kind}" }, async ({ actor, params, request }) => {
  const query = parse(SummaryQuery, Object.fromEntries(request.nextUrl.searchParams));
  switch (params.kind) {
    case "sales":
      return { body: await salesSummary(actor, query) };
    case "overview":
      return { body: await dashboardOverview(actor, query) };
    case "receipts":
      return { body: await receiptsSummary(actor, query) };
    default:
      throw new ApiError(404, "not_found", "Summary not found.");
  }
});
