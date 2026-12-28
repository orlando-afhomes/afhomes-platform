import { route } from "@/server/api/route";
import { CardResolveBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { resolveCard } from "@/server/services/card-service";

export const POST = route({ write: true, template: "POST /memberships/resolve" }, async ({ actor, body }) => ({
  body: await resolveCard(actor, parse(CardResolveBody, body).code),
}));
