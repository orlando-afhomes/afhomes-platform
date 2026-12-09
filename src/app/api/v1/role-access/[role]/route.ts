import { route } from "@/server/api/route";
import { SystemRoleAccessBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import type { DevRole } from "@/modules/identity/types";
import { saveBuiltInRoleAccess } from "@/server/services/role-access";

export const POST = route({ write: true, template: "POST /role-access/{role}" }, async ({ actor, params, body }) => ({
  body: { role: await saveBuiltInRoleAccess(actor, params.role as DevRole, parse(SystemRoleAccessBody, body)) },
}));
