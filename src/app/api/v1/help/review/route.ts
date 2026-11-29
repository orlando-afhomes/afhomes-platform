import { NextResponse, type NextRequest } from "next/server";
import { ApiError, errorResponse } from "@/server/api/errors";
import { requireActor } from "@/server/auth/actor";
import { SESSION_COOKIE } from "@/server/auth/session-constants";
import { helpReviewUrlFor } from "@/server/help-center";

/**
 * Private shortcut to the company's Google Forms Responses tab. The destination stays
 * on the server; the signed-in account and its active Super Administrator role are
 * checked on every open, including direct visits.
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await requireActor(request.cookies.get(SESSION_COOKIE)?.value);
    const url = helpReviewUrlFor(actor);
    if (!url) throw new ApiError(403, "forbidden", "Review Tickets is not available for this account.");
    return NextResponse.redirect(url, {
      status: 302,
      headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
