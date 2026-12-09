import { route } from "@/server/api/route";
import { listBuiltInRoleAccess } from "@/server/services/role-access";

export const GET = route({ write: false, template: "GET /role-access" }, async ({ actor }) => ({
  body: await listBuiltInRoleAccess(actor),
}));
