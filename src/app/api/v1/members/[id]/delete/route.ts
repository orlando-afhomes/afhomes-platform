import { route } from "@/server/api/route";
import { pathId } from "@/server/api/validate";
import { deleteMember } from "@/server/services/sales-network";

export const POST = route({ write: true, template: "POST /members/{id}/delete" }, async ({ actor, params }) => {
  await deleteMember(actor, pathId(params.id, "Member"));
  return { body: { ok: true } };
});
