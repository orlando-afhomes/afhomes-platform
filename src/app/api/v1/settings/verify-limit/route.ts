import { z } from "zod";
import { route } from "@/server/api/route";
import { parse } from "@/server/api/validate";
import { requireOperation } from "@/server/auth/authorize";
import { loadVerifyLimit, updateVerifyLimit } from "@/server/services/verify-quota";

const VerifyLimitBody = z.strictObject({
  maxSearches: z.number().int(),
  resetHours: z.number().int(),
  reason: z.string().max(500),
});

export const GET = route({ write: false, template: "GET /settings/verify-limit" }, async ({ actor }) => {
  requireOperation(actor, "settings.security.manage");
  return { body: { limit: await loadVerifyLimit() } };
});

export const POST = route({ write: true, template: "POST /settings/verify-limit" }, async ({ actor, body }) => ({
  body: { limit: await updateVerifyLimit(actor, parse(VerifyLimitBody, body)) },
}));
