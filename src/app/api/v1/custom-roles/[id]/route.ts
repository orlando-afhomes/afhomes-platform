import { route } from "@/server/api/route";
import { CustomRolePatch } from "@/server/api/schemas";
import { parse, pathId } from "@/server/api/validate";
import { updateCustomRole } from "@/server/services/custom-roles";

export const POST = route({ write: true, template: "POST /custom-roles/{id}" }, async ({ actor, params, body }) => ({
  body: { role: await updateCustomRole(actor, pathId(params.id, "Role"), parse(CustomRolePatch, body)) },
}));
