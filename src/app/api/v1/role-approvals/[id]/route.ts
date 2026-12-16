import { route } from "@/server/api/route";
import { RoleAccessDecisionBody } from "@/server/api/schemas";
import { parse, pathId } from "@/server/api/validate";
import { decideRoleApproval } from "@/server/services/role-approval";

export const POST = route({ write: true, template: "POST /role-approvals/{id}" }, async ({ actor, params, body }) => ({
  body: { approval: await decideRoleApproval(actor, pathId(params.id, "Role approval"), parse(RoleAccessDecisionBody, body).decision) },
}));
