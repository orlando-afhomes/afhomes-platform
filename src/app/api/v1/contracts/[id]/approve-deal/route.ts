import { route } from "@/server/api/route";
import { DealApprovalBody } from "@/server/api/schemas";
import { parse, pathId } from "@/server/api/validate";
import { approveDealOnServer } from "@/server/services/deal-approval";

export const POST = route({ write: true, template: "POST /contracts/{id}/approve-deal" }, async ({ actor, params, body }) => {
  const input = parse(DealApprovalBody, body);
  const outcome = await approveDealOnServer(actor, pathId(params.id, "Contract"), input.approvalReference);
  return { body: { outcome: { ...outcome, contract: undefined } } };
});
