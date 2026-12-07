import { publicRoute } from "@/server/api/public-route";
import { clientIp, deviceTag, quotaKey, setDeviceCookie } from "@/server/security/client-identity";
import { resolveReferralSponsor } from "@/server/services/sales-network";
import { consumePublicQuota } from "@/server/services/verify-quota";

export const GET = publicRoute({ write: false, template: "GET /public/referral" }, async ({ request }) => {
  // IR-E75B: no robot check here (the registration form calls it), so the per-device and per-address limit is the guard.
  const ip = clientIp(request);
  const device = deviceTag(request);
  await consumePublicQuota("referral", quotaKey("d", device.id, "ref:"), ip ? quotaKey("i", ip, "ref:") : null);
  return {
    body: { result: await resolveReferralSponsor(request.nextUrl.searchParams.get("code") ?? "") },
    onResponse: (response) => setDeviceCookie(response, device.id),
  };
});
