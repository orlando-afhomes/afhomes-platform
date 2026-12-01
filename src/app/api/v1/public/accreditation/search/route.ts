import { z } from "zod";
import { publicRoute } from "@/server/api/public-route";
import { parse } from "@/server/api/validate";
import { validateExistingAaIdentifier } from "@/modules/accreditation/identifiers";
import { ApiError } from "@/server/api/errors";
import { clientIp, deviceTag, quotaKey, setDeviceCookie } from "@/server/security/client-identity";
import { verifyTurnstile } from "@/server/security/turnstile";
import { verifyPublic } from "@/server/services/accreditation";
import { consumeVerifySearch } from "@/server/services/verify-quota";

const SearchBody = z.strictObject({ number: z.string().max(40), turnstileToken: z.string().max(4096) });

/**
 * Public AA number check. Order matters: same-origin (the wrapper), robot check, number format, then the
 * per-device search limit (every search counts, found or not), then the lookup.
 */
export const POST = publicRoute({ write: true, template: "POST /public/accreditation/search" }, async ({ body, request }) => {
  const { number, turnstileToken } = parse(SearchBody, body);
  const ip = clientIp(request);
  await verifyTurnstile(turnstileToken, ip, "verify");
  if (!validateExistingAaIdentifier(number).ok) throw new ApiError(422, "validation_failed", "Enter a valid AA number.");
  const device = deviceTag(request);
  const quota = await consumeVerifySearch(quotaKey("d", device.id), ip ? quotaKey("i", ip) : null);
  const result = await verifyPublic(number);
  return {
    // The public projection never carries a validity date (owner ruling 2026-11-19).
    body: { result: result ? { ...result, validUntil: null } : null, remaining: quota.remaining, resetAt: quota.resetAt, maxSearches: quota.limit.maxSearches },
    onResponse: (response) => setDeviceCookie(response, device.id),
  };
});
