import { route } from "@/server/api/route";
import { DataCleanupCandidatesQuery } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { cleanupCandidates } from "@/server/services/data-cleanup";

export const GET = route({ write: false, template: "GET /data-cleanup/candidates" }, async ({ actor, request }) => {
  const query = parse(DataCleanupCandidatesQuery, Object.fromEntries(request.nextUrl.searchParams));
  return { body: await cleanupCandidates(actor, query) };
});
