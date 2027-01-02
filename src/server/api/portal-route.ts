import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import { ApiError, errorResponse } from "@/server/api/errors";
import { assertSameOrigin } from "@/server/api/origin";
import { parse } from "@/server/api/validate";
import { readPortalSession, type PortalSession } from "@/server/auth/portal-session";
import { FAMILY_COOKIE, PORTAL_COOKIE, PORTAL_MAX_AGE_SECONDS } from "@/server/auth/session-constants";
import { clientIp, deviceTag, quotaKey, setDeviceCookie } from "@/server/security/client-identity";
import { verifyTurnstile } from "@/server/security/turnstile";
import { signOutFamily } from "@/server/services/family-access";
import { signOutPortal } from "@/server/services/portal-access";
import { consumeMemberQuota } from "@/server/services/verify-quota";

// Member answers never carry Server-Timing: the number of database calls would tell a known card from an unknown one.
const NO_STORE = { "Cache-Control": "no-store" } as const;

/** Lax, so a member who opens the app from a link in a message is still signed in. Writes are protected by the origin check. */
const cookieOptions = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/" };

function failure(error: unknown): NextResponse {
  const response = errorResponse(error);
  response.headers.set("Cache-Control", NO_STORE["Cache-Control"]);
  return response;
}

export function clearPortalCookie(response: NextResponse): void {
  response.cookies.set(PORTAL_COOKIE, "", { ...cookieOptions, maxAge: 0 });
}

export function clearFamilyCookie(response: NextResponse): void {
  response.cookies.set(FAMILY_COOKIE, "", { ...cookieOptions, maxAge: 0 });
}

/** One phone shows one person: whoever signs in signs the other cardholder out here. A failure never stops the sign-in. */
async function leaveOther(request: NextRequest, response: NextResponse, family: boolean): Promise<void> {
  const left = request.cookies.get(family ? PORTAL_COOKIE : FAMILY_COOKIE)?.value;
  if (!left) return;
  (family ? clearPortalCookie : clearFamilyCookie)(response);
  await (family ? signOutPortal : signOutFamily)(left).catch((error: unknown) => console.error("[portal] the other session on this phone was not ended:", error instanceof Error ? error.message : "unknown error"));
}

/**
 * The two forms that open a session: same origin, then the shape and `check` (which need no database), the robot check, the
 * device limit, and only then the card. `load` runs beside the limit to save a round trip; `open` runs only after the limit allows it.
 * `family`: the second cardholder's own door. It shares the device limit, so a second door gives no extra guesses.
 */
export function portalForm<Schema extends z.ZodType<{ turnstileToken: string }>, Card>(options: {
  quota: "member-signin" | "member-activate";
  schema: Schema;
  check?: (input: z.infer<Schema>) => void;
  load: (input: z.infer<Schema>) => Promise<Card>;
  open: (card: Card, input: z.infer<Schema>) => Promise<string>;
  family?: boolean;
}) {
  const family = options.family ?? false;
  return async (request: NextRequest): Promise<NextResponse> => {
    const device = deviceTag(request);
    let response: NextResponse;
    try {
      assertSameOrigin(request);
      const input = parse(options.schema, await request.json().catch(() => null));
      options.check?.(input);
      const ip = clientIp(request);
      await verifyTurnstile(input.turnstileToken, ip, "member");
      const scope = `${options.quota}:`;
      const [card] = await Promise.all([
        options.load(input),
        consumeMemberQuota(options.quota, quotaKey("d", device.id, scope), ip ? quotaKey("i", ip, scope) : null),
      ]);
      const token = await options.open(card, input);
      response = NextResponse.json({ ok: true }, { headers: NO_STORE });
      response.cookies.set(family ? FAMILY_COOKIE : PORTAL_COOKIE, token, { ...cookieOptions, maxAge: PORTAL_MAX_AGE_SECONDS });
      await leaveOther(request, response, family);
    } catch (error) {
      response = failure(error);
    }
    // Set on refusals too; otherwise a wrong try would never count against the device that made it.
    setDeviceCookie(response, device.id);
    return response;
  };
}

/** Every other member endpoint. The member comes from the cookie only; no handler reads a card or customer id from the browser. */
export function portalRoute(options: { write: boolean }, handler: (context: { session: PortalSession; params: Record<string, string>; request: NextRequest }) => Promise<NextResponse | object>) {
  return async (request: NextRequest, context: { params: Promise<Record<string, string>> }): Promise<NextResponse> => {
    try {
      if (options.write) assertSameOrigin(request);
      const session = await readPortalSession(request.cookies.get(PORTAL_COOKIE)?.value);
      if (!session) throw new ApiError(401, "unauthenticated", "Sign in to continue.");
      const result = await handler({ session, params: await context.params, request });
      return result instanceof NextResponse ? result : NextResponse.json(result, { headers: NO_STORE });
    } catch (error) {
      return failure(error);
    }
  };
}

/** Reads a body and stops as soon as it is over the limit, instead of holding all of it in memory first. */
export async function readLimitedBody(request: NextRequest, maxBytes: number, tooLarge: () => ApiError): Promise<Buffer> {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) throw tooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
    size += part.value.byteLength;
    if (size > maxBytes) {
      await reader!.cancel().catch(() => undefined);
      throw tooLarge();
    }
    chunks.push(part.value);
  }
  return Buffer.concat(chunks);
}
