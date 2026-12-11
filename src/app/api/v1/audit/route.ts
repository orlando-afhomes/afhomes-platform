import { route } from "@/server/api/route";
import { AuditQuerySchema } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import type { AuditQuery } from "@/modules/audit/types";
import { listActivity, listAuditEvents } from "@/server/services/audit-read";

/**
 * Read-only audit history with filters and paging (doc 12 section 19).
 * `surface=activity` is the scoped Activity feed every signed-in person can read;
 * the default Audit Logs surface still requires audit.read and the area grant.
 */
export const GET = route({ write: false, template: "GET /audit" }, async ({ actor, request }) => {
  const query = parse(AuditQuerySchema, Object.fromEntries(request.nextUrl.searchParams)) as AuditQuery;
  return {
    body: query.surface === "activity"
      ? await listActivity(actor, query)
      : await listAuditEvents(actor, query),
  };
});
