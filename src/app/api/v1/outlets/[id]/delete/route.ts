import { route } from "@/server/api/route";

import { deleteOutlet } from "@/server/services/content-admin";

export const POST = route({ write: true, template: "POST /outlets/{id}/delete" }, async ({ actor, params }) => {
  await deleteOutlet(actor, params.id);
  return { body: { deleted: true } };
});
