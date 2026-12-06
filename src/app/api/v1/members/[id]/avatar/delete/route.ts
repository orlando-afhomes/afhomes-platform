import { route } from "@/server/api/route";
import { pathId } from "@/server/api/validate";
import { deleteSellerProfilePhoto } from "@/server/services/sales-network";

export const POST = route({ write: true, template: "POST /members/{id}/avatar/delete" }, async ({ actor, params }) => {
  await deleteSellerProfilePhoto(actor, pathId(params.id, "Member"));
  return { body: { ok: true } };
});
