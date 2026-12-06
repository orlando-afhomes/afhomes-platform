import { route } from "@/server/api/route";
import { pathId } from "@/server/api/validate";
import { deleteAccount } from "@/server/services/organization";

export const POST = route({ write: true, template: "POST /accounts/{id}/delete" }, async ({ actor, params }) => {
  await deleteAccount(actor, pathId(params.id, "Account"));
  return { body: { ok: true } };
});
