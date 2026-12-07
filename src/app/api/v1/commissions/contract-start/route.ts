import { route } from "@/server/api/route";
import { ContractStartBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { setContractStartDate } from "@/server/services/commissions";

export const POST = route({ write: true, template: "POST /commissions/contract-start" }, async ({ actor, body }) => {
  const input = parse(ContractStartBody, body);
  await setContractStartDate(actor, input.memberId, input.startDate);
  return { status: 201, body: { ok: true } };
});
