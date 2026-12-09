import { route } from "@/server/api/route";
import { DataCleanupSettingsBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { getPurgeSettings, setTestingMode } from "@/server/services/data-cleanup";

export const GET = route({ write: false, template: "GET /data-cleanup/settings" }, async ({ actor }) => ({
  body: await getPurgeSettings(actor),
}));

export const POST = route({ write: true, template: "POST /data-cleanup/settings" }, async ({ actor, body }) => ({
  body: await setTestingMode(actor, parse(DataCleanupSettingsBody, body).testingMode),
}));
