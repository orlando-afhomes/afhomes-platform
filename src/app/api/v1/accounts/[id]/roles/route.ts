import { route } from "@/server/api/route";
import { AccountRoleBody } from "@/server/api/schemas";
import { parse, pathId } from "@/server/api/validate";
import { assignAccountRole } from "@/server/services/organization";

export const POST = route({ write: true, template: "POST /accounts/{id}/roles" }, async ({ actor, params, body }) => ({
  body: await assignAccountRole(actor, pathId(params.id, "Account"), parse(AccountRoleBody, body).role),
}));
