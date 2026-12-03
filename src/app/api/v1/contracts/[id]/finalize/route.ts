import { route } from "@/server/api/route";
import { pathId } from "@/server/api/validate";
import { assertContractFinalizationReady } from "@/server/services/deal-readiness";
import { finalizeContract } from "@/server/services/contracts";

export const POST = route({ write: true, template: "POST /contracts/{id}/finalize" }, async ({ actor, params }) => {
  const id = pathId(params.id, "Contract");
  await assertContractFinalizationReady(actor, id);
  return { body: { contract: await finalizeContract(actor, id) } };
});
