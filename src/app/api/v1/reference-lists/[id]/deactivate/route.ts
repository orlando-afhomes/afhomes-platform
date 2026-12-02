import { route } from "@/server/api/route";

import { deactivateReferenceEntry } from "@/server/services/content-admin";

export const POST = route({ write: true, template: "POST /reference-lists/{id}/deactivate" }, async ({ actor, params }) => ({
  body: { entry: await deactivateReferenceEntry(actor, params.id) },
}));
