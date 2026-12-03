import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/server/auth/session-constants";

/**
 * Convenience redirect only: an /admin visitor with no session cookie goes to sign-in.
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

export const config = { matcher: ["/admin/:path*", "/experiences/:path*"] };
