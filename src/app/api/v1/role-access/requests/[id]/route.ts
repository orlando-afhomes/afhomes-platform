import { route } from "@/server/api/route";
import { RoleAccessDecisionBody } from "@/server/api/schemas";
import { parse, pathId } from "@/server/api/validate";
import { decideRoleAccessRequest } from "@/server/services/role-access";

export const POST = route({ write: true, template: "POST /role-access/requests/{id}" }, async ({ actor, params, body }) => ({
  body: { request: await decideRoleAccessRequest(actor, pathId(params.id, "Role-access request"), parse(RoleAccessDecisionBody, body).decision) },
}));
