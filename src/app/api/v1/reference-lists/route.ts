import { route } from "@/server/api/route";
import { ReferenceEntryBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { createReferenceEntry, listReferenceEntryViews } from "@/server/services/content-admin";

/** Reference lists are readable by every signed-in identity: forms fill their selects from them. */
export const GET = route({ write: false, template: "GET /reference-lists" }, async () => ({ body: { items: await listReferenceEntryViews() } }));

export const POST = route({ write: true, template: "POST /reference-lists" }, async ({ actor, body }) => ({
  status: 201,
  body: { entry: await createReferenceEntry(actor, parse(ReferenceEntryBody, body)) },
}));
