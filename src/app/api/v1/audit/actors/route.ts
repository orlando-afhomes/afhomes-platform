import { route } from "@/server/api/route";
import type { AuditActorOption } from "@/modules/audit/types";
import { listActivityActors, listAuditActors } from "@/server/services/audit-read";

/** Everyone who appears in the visible audit or Activity history, for the actor filter. */
export const GET = route({ write: false, template: "GET /audit/actors" }, async ({ actor, request }) => {
  const surface = request.nextUrl.searchParams.get("surface");
  const items: AuditActorOption[] = surface === "activity"
    ? await listActivityActors(actor)
    : await listAuditActors(actor, surface === "security" ? { surface: "security" } : {});
  return { body: { items } };
});
