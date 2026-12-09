import { route } from "@/server/api/route";
import { DataCleanupPurgeBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { purge } from "@/server/services/data-cleanup";

export const POST = route({ write: true, template: "POST /data-cleanup/purge" }, async ({ actor, body }) => {
  const input = parse(DataCleanupPurgeBody, body);
  return {
    body: await purge(actor, {
      type: input.type,
      customerId: input.customerId,
      paymentId: input.paymentId,
      saleId: input.saleId,
      memberId: input.memberId,
      staffId: input.staffId,
      ids: input.ids,
      filter: input.filter,
      confirmation: input.confirmation,
      reason: input.reason,
    }),
  };
});
