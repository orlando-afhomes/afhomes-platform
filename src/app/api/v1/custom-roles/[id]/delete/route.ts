import { route } from "@/server/api/route";
import { pathId } from "@/server/api/validate";
import { deleteCustomRole } from "@/server/services/custom-roles";

export const POST = route({ write: true, template: "POST /custom-roles/{id}/delete" }, async ({ actor, params }) => {
  await deleteCustomRole(actor, pathId(params.id, "Role"));
  return { body: { ok: true } };
});
