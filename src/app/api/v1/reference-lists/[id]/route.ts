import { route } from "@/server/api/route";
import { ReferenceEntryPatch } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { updateReferenceEntry } from "@/server/services/content-admin";

export const POST = route({ write: true, template: "POST /reference-lists/{id}" }, async ({ actor, params, body }) => ({
  body: { entry: await updateReferenceEntry(actor, params.id, parse(ReferenceEntryPatch, body)) },
}));
