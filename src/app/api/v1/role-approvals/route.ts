import { route } from "@/server/api/route";
import { getRoleApprovalBoard } from "@/server/services/role-approval";

export const GET = route({ write: false, template: "GET /role-approvals" }, async ({ actor }) => ({
  body: await getRoleApprovalBoard(actor),
}));
