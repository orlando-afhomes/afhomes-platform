import type { OldRecordsAction } from "@/modules/history/types";
import { route } from "@/server/api/route";
import { OldRecordsBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { actOnOldRecords, oldRecords } from "@/server/services/history-entry";

export const GET = route({ write: false, template: "GET /old-records" }, async ({ actor }) => ({ body: await oldRecords(actor) }));

/** Type, submit, decide and save old sellers and VIP sales. */
export const POST = route({ write: true, template: "POST /old-records" }, async ({ actor, body }) => ({
  body: await actOnOldRecords(actor, parse(OldRecordsBody, body) as OldRecordsAction),
}));
