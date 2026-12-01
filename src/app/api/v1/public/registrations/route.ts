import { publicRoute } from "@/server/api/public-route";
import { RegistrationBody } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { clientIp } from "@/server/security/client-identity";
import { verifyTurnstile } from "@/server/security/turnstile";
import { submitRegistration } from "@/server/services/registrations";

export const POST = publicRoute({ write: true, template: "POST /public/registrations" }, async ({ body, request }) => {
  // The robot check runs first; the token is not part of the registration itself.
  const { captchaToken, ...registration } = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  await verifyTurnstile(captchaToken, clientIp(request), "registration");
  return { status: 201, body: await submitRegistration(parse(RegistrationBody, registration)) };
});
