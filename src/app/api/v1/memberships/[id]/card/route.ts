import type { CardAction } from "@/data/contracts/card-service";
import { route } from "@/server/api/route";
import { CardActionBody } from "@/server/api/schemas";
import { parse, pathId } from "@/server/api/validate";
import { cardAction, cardInfo } from "@/server/services/card-service";

export const GET = route({ write: false, template: "GET /memberships/{id}/card" }, async ({ actor, params }) => ({ body: await cardInfo(actor, pathId(params.id, "Membership")) }));

/** Report a lost, stolen or damaged card, and approve or reject its replacement. */
export const POST = route({ write: true, template: "POST /memberships/{id}/card" }, async ({ actor, params, body }) => ({
  body: await cardAction(actor, pathId(params.id, "Membership"), parse(CardActionBody, body) as CardAction),
}));
