import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/server/api/errors";
import { assertSameOrigin } from "@/server/api/origin";
import { AppCodeBody } from "@/server/api/schemas";
import { parse, pathId } from "@/server/api/validate";
import { requireActor } from "@/server/auth/actor";
import { SESSION_COOKIE } from "@/server/auth/session-constants";
import { issueFamilyCode } from "@/server/services/family-access";

/**
 * Gives the second cardholder their one-time app code. Its own handler on purpose, like the main code: the shared `route()` saves
 * every answer in the idempotency table, which would keep the code readable. Sending this twice only replaces the first code.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  let response: NextResponse;
  try {
    assertSameOrigin(request);
    const actor = await requireActor(request.cookies.get(SESSION_COOKIE)?.value);
    const id = pathId((await context.params).id, "Membership");
    parse(AppCodeBody, await request.json().catch(() => null));
    response = NextResponse.json(await issueFamilyCode(actor, id));
  } catch (error) {
    response = errorResponse(error);
  }
  response.headers.set("Cache-Control", "no-store");
  return response;
}
