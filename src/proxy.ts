import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/server/auth/session-constants";

/**
 * Convenience redirect only: an /admin visitor with no session cookie goes to sign-in.
 * The cookie's presence proves nothing. Every API handler still verifies the session
 * and checks permissions on the server.
 *
 * Experience detail paths are checked against the published list before the page streams. A PPR page commits
 * its 200 shell before an async notFound() runs, so an unknown or archived address would otherwise be a soft 404.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/experiences/")) {
    const slug = pathname.slice("/experiences/".length);
    if (slug && !slug.includes("/")) {
      try {
        const response = await fetch(new URL("/api/v1/public/experiences", request.url), { cache: "no-store" });
        if (response.ok) {
          const body = (await response.json()) as { items?: Array<{ slug?: string }> };
          if (Array.isArray(body.items) && !body.items.some((item) => item.slug === slug)) {
            return NextResponse.rewrite(new URL("/_not-found", request.url));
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

export const config = { matcher: ["/admin/:path*", "/experiences/:path*"] };
