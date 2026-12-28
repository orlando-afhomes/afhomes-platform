import type { VipRequestAction } from "@/data/contracts/vip-requests";
import { route } from "@/server/api/route";
import { VipRequestBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { act, list } from "@/server/services/vip-requests";

export const GET = route({ write: false, template: "GET /memberships/requests" }, async ({ actor }) => ({ body: await list(actor) }));

/** Ask for extra card years, a points correction or a contact change, and decide them. */
export const POST = route({ write: true, template: "POST /memberships/requests" }, async ({ actor, body }) => ({
  body: await act(actor, parse(VipRequestBody, body) as VipRequestAction),
}));
