import type { LatePaymentAction } from "@/data/contracts/late-payment";
import { route } from "@/server/api/route";
import { LatePaymentActionBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { act, list } from "@/server/services/late-payment";

export const GET = route({ write: false, template: "GET /stay-points/late" }, async ({ actor }) => ({ body: { items: await list(actor) } }));

/** Date fix request and approval, Recheck and Confirm loss (doc 09, 2026-12-27). */
export const POST = route({ write: true, template: "POST /stay-points/late" }, async ({ actor, body }) => ({
  body: await act(actor, parse(LatePaymentActionBody, body) as LatePaymentAction),
}));
