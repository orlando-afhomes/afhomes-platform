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
      departmentId: input.departmentId,
      roleId: input.roleId,
      accountId: input.accountId,
      tierLevelId: input.tierLevelId,
      productCode: input.productCode,
      outletId: input.outletId,
      referenceEntryId: input.referenceEntryId,
      igpUnitId: input.igpUnitId,
      igpProjectId: input.igpProjectId,
      ids: input.ids,
      confirmation: input.confirmation,
      reason: input.reason,
    }),
  };
});
