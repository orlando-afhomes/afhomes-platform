import { route } from "@/server/api/route";
import { DataCleanupRecordsDeleteBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { deletePurgeRecords } from "@/server/services/data-cleanup";

export const POST = route({ write: true, template: "POST /data-cleanup/records/delete" }, async ({ actor, body }) => {
  const input = parse(DataCleanupRecordsDeleteBody, body);
  return { body: await deletePurgeRecords(actor, { ids: input.ids, all: input.all }) };
});
