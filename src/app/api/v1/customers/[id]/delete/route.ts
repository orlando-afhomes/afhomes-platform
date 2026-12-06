import { route } from "@/server/api/route";
import { pathId } from "@/server/api/validate";
import { deleteRejectedCustomer } from "@/server/services/customers";

export const POST = route({ write: true, template: "POST /customers/{id}/delete" }, async ({ actor, params }) => {
  await deleteRejectedCustomer(actor, pathId(params.id, "Customer"));
  return { body: { ok: true } };
});
