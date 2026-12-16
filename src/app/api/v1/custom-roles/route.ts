import { route } from "@/server/api/route";
import { CustomRoleBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { createCustomRole, listCustomRoles } from "@/server/services/custom-roles";

export const GET = route({ write: false, template: "GET /custom-roles" }, async ({ actor }) => ({ body: await listCustomRoles(actor) }));

export const POST = route({ write: true, template: "POST /custom-roles" }, async ({ actor, body }) => ({
  status: 201,
  body: { role: await createCustomRole(actor, parse(CustomRoleBody, body)) },
}));
