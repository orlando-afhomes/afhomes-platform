import { publicRoute } from "@/server/api/public-route";
import { clearFamilyCookie } from "@/server/api/portal-route";
import { FAMILY_COOKIE } from "@/server/auth/session-constants";
import { signOutFamily } from "@/server/services/family-access";

/** Ends this device's session of the second cardholder. It also works when the session already ended, so the cookie always goes away. */
export const POST = publicRoute({ write: true, template: "POST /portal/family/sign-out" }, async ({ request }) => {
  await signOutFamily(request.cookies.get(FAMILY_COOKIE)?.value);
  return { body: { ok: true }, onResponse: clearFamilyCookie };
});
