import { publicRoute } from "@/server/api/public-route";
import { RegistrationBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { clientIp, deviceTag, quotaKey, setDeviceCookie } from "@/server/security/client-identity";
import { verifyTurnstile } from "@/server/security/turnstile";
import { submitRegistration } from "@/server/services/registrations";
import { consumePublicQuota } from "@/server/services/verify-quota";

export const POST = publicRoute({ write: true, template: "POST /public/registrations" }, async ({ body, request }) => {
  // The robot check runs first; the token is not part of the registration itself.
  const { captchaToken, ...registration } = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const ip = clientIp(request);
  await verifyTurnstile(captchaToken, ip, "registration");
  // IR-E75B: a per-device and per-address limit after the robot check; the body is validated first so a typo does not use a try.
  const input = parse(RegistrationBody, registration);
  const device = deviceTag(request);
  await consumePublicQuota("registration", quotaKey("d", device.id, "reg:"), ip ? quotaKey("i", ip, "reg:") : null);
  return { status: 201, body: await submitRegistration(input), onResponse: (response) => setDeviceCookie(response, device.id) };
});
