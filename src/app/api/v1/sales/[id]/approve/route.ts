import { route } from "@/server/api/route";
import { pathId } from "@/server/api/validate";
import { assertSaleApprovalReady } from "@/server/services/deal-readiness";
import { approveSale } from "@/server/services/sales";

export const POST = route({ write: true, template: "POST /sales/{id}/approve" }, async ({ actor, params }) => {
  const id = pathId(params.id, "Sale");
  await assertSaleApprovalReady(actor, id);
  return { body: { sale: await approveSale(actor, id) } };
});
