import { route } from "@/server/api/route";
import { RoleAccessDecisionBody } from "@/server/api/schemas";
import { parse, pathId } from "@/server/api/validate";
import { decideCustomRoleRequest } from "@/server/services/custom-roles";

export const POST = route({ write: true, template: "POST /custom-roles/requests/{id}" }, async ({ actor, params, body }) => ({
  body: { request: await decideCustomRoleRequest(actor, pathId(params.id, "Role-access request"), parse(RoleAccessDecisionBody, body).decision) },
}));
