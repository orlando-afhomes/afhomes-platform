import { route } from "@/server/api/route";
import { getPurgeSettings } from "@/server/services/data-cleanup";

export const GET = route({ write: false, template: "GET /data-cleanup/settings" }, async ({ actor }) => ({
  body: await getPurgeSettings(actor),
}));
