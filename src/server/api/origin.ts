import type { NextRequest } from "next/server";
import { ApiError } from "@/server/api/errors";

/**
 * Cross-site request protection for cookie-authenticated writes: the browser always
 * sends Origin on these requests, and it must match this site.
 *
 * Behind a hosting proxy (Firebase App Hosting on Cloud Run) the server sees its own service address,
 * so the public address arrives in x-forwarded-host. A cross-site page cannot set that header, and the
 * platform proxy overwrites it, so it is safe to accept the forwarded address as this site as well.
 */
export function assertSameOrigin(request: NextRequest): void {
  const origin = request.headers.get("origin");
  const allowed = new Set([request.nextUrl.origin]);
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (forwardedHost) {
    const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
    allowed.add(`${proto}://${forwardedHost}`);
  }
  if (!origin || !allowed.has(origin)) {
    throw new ApiError(403, "forbidden_origin", "This request did not come from this site.");
  }
}
