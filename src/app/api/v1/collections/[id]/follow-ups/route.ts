import { route } from "@/server/api/route";
import { FollowUpBody } from "@/server/api/schemas";
import { parse, pathId } from "@/server/api/validate";
import { listFollowUps, recordFollowUp } from "@/server/services/follow-ups";

/** Calls and messages about a customer's payments. Notes are only added. */
export const GET = route({ write: false, template: "GET /collections/{id}/follow-ups" }, async ({ actor, params }) => (
  { body: { items: await listFollowUps(actor, pathId(params.id, "Contract")) } }
));

export const POST = route({ write: true, template: "POST /collections/{id}/follow-ups" }, async ({ actor, params, body }) => (
  { status: 201, body: await recordFollowUp(actor, pathId(params.id, "Contract"), parse(FollowUpBody, body)) }
));
