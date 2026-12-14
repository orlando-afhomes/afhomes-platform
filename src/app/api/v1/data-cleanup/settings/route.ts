import { route } from "@/server/api/route";
import { z } from "zod";
import { parse } from "@/server/api/validate";
import { getPurgeSettings, setTestingMode } from "@/server/services/data-cleanup";

const SettingsBody = z.strictObject({ testingMode: z.boolean() });

export const POST = route({ write: true, template: "POST /data-cleanup/settings" }, async ({ actor, body }) => ({
  body: await setTestingMode(actor, parse(SettingsBody, body).testingMode),
}));

export const GET = route({ write: false, template: "GET /data-cleanup/settings" }, async ({ actor }) => ({
  body: await getPurgeSettings(actor),
}));
