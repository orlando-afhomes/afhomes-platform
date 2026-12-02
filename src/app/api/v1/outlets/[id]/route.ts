import { route } from "@/server/api/route";
import { OutletPatch } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { updateOutlet } from "@/server/services/content-admin";

export const POST = route({ write: true, template: "POST /outlets/{id}" }, async ({ actor, params, body }) => ({
  body: { outlet: await updateOutlet(actor, params.id, parse(OutletPatch, body)) },
}));
