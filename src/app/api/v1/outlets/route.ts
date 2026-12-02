import { route } from "@/server/api/route";
import { OutletBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { createOutlet, listOutletViews } from "@/server/services/content-admin";

export const GET = route({ write: false, template: "GET /outlets" }, async () => ({ body: { items: await listOutletViews() } }));

export const POST = route({ write: true, template: "POST /outlets" }, async ({ actor, body }) => ({
  status: 201,
  body: { outlet: await createOutlet(actor, parse(OutletBody, body)) },
}));
