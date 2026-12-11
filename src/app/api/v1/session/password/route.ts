import { NextResponse, type NextRequest } from "next/server";
import { getAuth } from "firebase-admin/auth";
import { z } from "zod";
import { errorResponse, ApiError } from "@/server/api/errors";
import { assertSameOrigin } from "@/server/api/origin";
import { requireActor } from "@/server/auth/actor";
import { RECENT_SIGN_IN_SECONDS, SESSION_COOKIE } from "@/server/auth/session-constants";
import { recordAudit } from "@/server/audit";
import { getAdminApp } from "@/server/firebase-admin";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/shared/utils/input-sanitizers";
import { auditActorClass } from "@/modules/audit/event-access";
import { activeRoles } from "@/modules/identity/active-roles";

const Body = z.strictObject({
  /** Fresh ID token from signing in with the CURRENT password: Firebase checks it, so it proves the current password. */
  idToken: z.string().min(20).max(8000),
  newPassword: z.string().min(MIN_PASSWORD_LENGTH, "Password too short.").max(MAX_PASSWORD_LENGTH, "Password too long."),
});

const cookieOptions = { httpOnly: true, secure: true, sameSite: "strict" as const, path: "/" };

/**
 * Changes the signed-in person's own password. This is the route a person with a starting password
 * (set by an administrator) must use before anything else works. It clears the must-change flag, revokes
 * every refresh token and the session cookie, so the person signs in again with the new password.
 */
export async function POST(request: NextRequest) {
  const correlationId = crypto.randomUUID();
  try {
    assertSameOrigin(request);
    const cookie = request.cookies.get(SESSION_COOKIE)?.value;
    const actor = await requireActor(cookie, { allowPasswordChange: true });
    const parsed = Body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, "invalid_request", parsed.error.issues[0]?.message ?? "Password change request is not valid.");

    const auth = getAuth(getAdminApp());
    const session = await auth.verifySessionCookie(cookie!, true);
    const decoded = await auth.verifyIdToken(parsed.data.idToken, true).catch(() => {
      throw new ApiError(401, "invalid_token", "Your current password was not accepted.");
    });
    if (decoded.uid !== session.uid) throw new ApiError(403, "forbidden", "The password does not belong to this account.");
    if (Date.now() / 1000 - decoded.auth_time > RECENT_SIGN_IN_SECONDS) throw new ApiError(401, "recent_sign_in_required", "Confirm your current password again.");

    await auth.updateUser(session.uid, { password: parsed.data.newPassword });
    await auth.setCustomUserClaims(session.uid, {});
    await auth.revokeRefreshTokens(session.uid);
    // Never put the password in the audit details.
    await recordAudit({ actorUserId: actor.userId, actorClass: auditActorClass(activeRoles(actor.identity)), action: "session.password_changed", entityType: "session", entityId: actor.userId, correlationId, details: { first: actor.mustChangePassword === true } });

    const response = NextResponse.json({ ok: true });
    response.cookies.set(SESSION_COOKIE, "", { ...cookieOptions, maxAge: 0 });
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
