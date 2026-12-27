import { publicRoute } from "@/server/api/public-route";
import { clearPortalCookie } from "@/server/api/portal-route";
import { PORTAL_COOKIE } from "@/server/auth/session-constants";
import { signOutPortal } from "@/server/services/portal-access";

/** Ends this device's member session. It also works when the session already ended, so the cookie always goes away. */
export const POST = publicRoute({ write: true, template: "POST /portal/sign-out" }, async ({ request }) => {
  await signOutPortal(request.cookies.get(PORTAL_COOKIE)?.value);
  return { body: { ok: true }, onResponse: clearPortalCookie };
});
