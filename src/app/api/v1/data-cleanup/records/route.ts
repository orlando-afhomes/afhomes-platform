import { route } from "@/server/api/route";
import { listPurgeRecords } from "@/server/services/data-cleanup";

export const GET = route({ write: false, template: "GET /data-cleanup/records" }, async ({ actor }) => ({
  body: { items: await listPurgeRecords(actor) },
}));
