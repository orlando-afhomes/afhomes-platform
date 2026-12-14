import { route } from "@/server/api/route";
import { DataCleanupPreviewBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { previewPurge } from "@/server/services/data-cleanup";

export const POST = route({ write: true, template: "POST /data-cleanup/preview" }, async ({ actor, body }) => {
  const input = parse(DataCleanupPreviewBody, body);
  return {
    body: await previewPurge(actor, {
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
    }),
  };
});
