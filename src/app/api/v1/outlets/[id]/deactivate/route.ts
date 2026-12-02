import { route } from "@/server/api/route";

import { deactivateOutlet } from "@/server/services/content-admin";

export const POST = route({ write: true, template: "POST /outlets/{id}/deactivate" }, async ({ actor, params }) => ({
  body: { outlet: await deactivateOutlet(actor, params.id) },
}));
