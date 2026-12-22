import { route } from "@/server/api/route";
import { reconcileVipCutover } from "@/server/services/commissions";

export const POST = route({ write: true, template: "POST /commissions/rate-reconciliation" }, async ({ actor }) => ({
  body: await reconcileVipCutover(actor),
}));
