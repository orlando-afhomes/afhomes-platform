import { route } from "@/server/api/route";

import { deleteReferenceEntry } from "@/server/services/content-admin";

export const POST = route({ write: true, template: "POST /reference-lists/{id}/delete" }, async ({ actor, params }) => {
  await deleteReferenceEntry(actor, params.id);
  return { body: { deleted: true } };
});
