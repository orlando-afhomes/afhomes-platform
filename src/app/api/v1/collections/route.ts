import { route } from "@/server/api/route";
import { PageQuery } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { collectionsPage } from "@/server/services/summaries";

export const GET = route({ write: false, template: "GET /collections" }, async ({ actor, request }) => {
  const query = parse(PageQuery, Object.fromEntries(request.nextUrl.searchParams));
  return { body: await collectionsPage(actor, { ...query, afterId: query.after }) };
});
