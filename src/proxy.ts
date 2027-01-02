import { NextResponse, type NextRequest } from "next/server";
import { FAMILY_COOKIE, PORTAL_COOKIE, SESSION_COOKIE } from "@/server/auth/session-constants";

/**
 * Convenience redirect only: an /admin visitor with no session cookie goes to sign-in, and a member page without the
 * member cookie goes to the member sign-in.
 * The cookie's presence proves nothing. Every API handler still verifies the session
 * and checks permissions on the server.
 *
 * Experience detail paths are checked against the published list before the page streams. A PPR page commits
 * its 200 shell before an async notFound() runs, so an unknown or archived address would otherwise be a soft 404.
 * The not-found page itself is served with 200 when requested directly on Vercel, so the proxy returns its HTML
 * with an explicit 404 status instead of rewriting to /_not-found.
 */
const FALLBACK_NOT_FOUND = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Page not found | AFhomes</title></head><body><main><h1>Page not found</h1><p>The page you requested does not exist or is not available.</p><a href="/">Return home</a></main></body></html>`;

async function notFoundResponse(request: NextRequest): Promise<NextResponse> {
  try {
    const page = await fetch(new URL("/_not-found", request.url), { cache: "no-store" });
    if (page.ok || page.status === 404) {
      return new NextResponse(await page.text(), {
        status: 404,
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
      });
    }
  } catch {
    // Serve the small fallback below when the page cannot be fetched.
  }
  return new NextResponse(FALLBACK_NOT_FOUND, {
    status: 404,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

/**
 * Restricted production mode (RESTRICTED_ACCESS=1). Until the owner opens access, every page and API on every
 * hostname needs a verified signed-in session. Sign-in itself, password reset and static files stay reachable
 * so operators can still sign in. The cookie is verified by the app's own session endpoint, not just checked
 * for presence, so a forged cookie value does not pass.
 */
const RESTRICTED_OPEN_PATHS = ["/login", "/api/v1/session"];

function isRestricted(): boolean {
  return process.env.RESTRICTED_ACCESS === "1";
}

/** Member pages that work without a session. */
const MEMBER_OPEN_PATHS = ["/customer/sign-in", "/customer/activate", "/customer/family/sign-in", "/customer/family/activate"];

/** The pages of the second cardholder of a Gold card have their own cookie and sign-in; neither person's cookie opens the other's pages. */
const memberDoor = (pathname: string): { cookie: string; signIn: string } =>
  pathname === "/customer/family" || pathname.startsWith("/customer/family/")
    ? { cookie: FAMILY_COOKIE, signIn: "/customer/family/sign-in" }
    : { cookie: PORTAL_COOKIE, signIn: "/customer/sign-in" };

/**
 * The address this app answers on. Behind App Hosting the request URL is the private Cloud Run address, which
 * refuses direct calls, so a call back to this app goes to the public address the proxy forwards.
 */
function selfOrigin(request: NextRequest): string {
  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (!host) return request.nextUrl.origin;
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  return `${proto}://${host}`;
}

async function restrictedGate(request: NextRequest): Promise<NextResponse | null> {
  const { pathname } = request.nextUrl;
  if (RESTRICTED_OPEN_PATHS.some((open) => pathname === open || pathname.startsWith(`${open}/`))) return null;
  const cookie = request.headers.get("cookie");
  let signedIn = false;
  if (cookie && request.cookies.has(SESSION_COOKIE)) {
    try {
      const check = await fetch(new URL("/api/v1/session", selfOrigin(request)), { headers: { cookie }, cache: "no-store" });
      signedIn = check.ok;
    } catch {
      signedIn = false;
    }
  }
  if (signedIn) return null;
  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: { code: "unauthenticated", message: "Sign in to continue." } },
      { status: 401, headers: { "cache-control": "no-store" } },
    );
  }
  const url = new URL("/login", request.url);
  url.searchParams.set("next", pathname + request.nextUrl.search);
  return NextResponse.redirect(url);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isRestricted()) {
    const blocked = await restrictedGate(request);
    if (blocked) return blocked;
  }
  if ((pathname === "/customer" || pathname.startsWith("/customer/")) && !MEMBER_OPEN_PATHS.includes(pathname)) {
    const door = memberDoor(pathname);
    if (!request.cookies.has(door.cookie)) return NextResponse.redirect(new URL(door.signIn, request.url));
  }
  if (pathname !== "/admin" && !pathname.startsWith("/admin/") && !pathname.startsWith("/experiences/")) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/experiences/")) {
    const slug = pathname.slice("/experiences/".length);
    if (slug && !slug.includes("/")) {
      try {
        const response = await fetch(new URL("/api/v1/public/experiences", selfOrigin(request)), { cache: "no-store" });
        if (response.ok) {
          const body = (await response.json()) as { items?: Array<{ slug?: string }> };
          if (Array.isArray(body.items) && !body.items.some((item) => item.slug === slug)) {
            return notFoundResponse(request);
          }
        }
      } catch {
        // Let the page render its normal error state if the public list is temporarily unavailable.
      }
    }
    return NextResponse.next();
  }

  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();
  const url = new URL("/login", request.url);
  url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(url);
}

// Every page and API path except Next's own static files and public-folder files (anything with a file extension),
// so restricted mode can cover the whole site. Outside restricted mode, only /admin, /customer and /experiences act.
export const config = { matcher: ["/((?!_next/static|_next/image|.*\\..*).*)"] };
