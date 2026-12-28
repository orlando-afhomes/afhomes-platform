import { vipAreaFromPath, type VipArea } from "@/data/contracts/vip-work";
import { route } from "@/server/api/route";
import { VipWorkBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { notFound } from "@/server/services/common";
import { actArea, viewArea } from "@/server/services/vip-work/dispatch";

function areaOf(value: string | undefined): VipArea {
  const area = vipAreaFromPath(value);
  if (!area) throw notFound("Page");
  return area;
}

export const GET = route({ write: false, template: "GET /vip/{area}" }, async ({ actor, params }) => ({ body: await viewArea(actor, areaOf(params.area)) }));

/** One action of a VIP counter area, such as booking a stay or recording a visit. */
export const POST = route({ write: true, template: "POST /vip/{area}" }, async ({ actor, params, body }) => ({
  body: await actArea(actor, areaOf(params.area), parse(VipWorkBody, body)),
}));
