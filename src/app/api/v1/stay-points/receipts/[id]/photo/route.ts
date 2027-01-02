import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/server/api/errors";
import { idField } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { requireActor } from "@/server/auth/actor";
import { SESSION_COOKIE } from "@/server/auth/session-constants";
import { readReceiptPhoto } from "@/server/services/portal-receipts";

/** The member's photo of a paper receipt, after the same checks as the list of receipts. */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireActor(request.cookies.get(SESSION_COOKIE)?.value);
    const bytes = await readReceiptPhoto(actor, parse(idField, (await context.params).id));
    return new NextResponse(new Uint8Array(bytes), {
      headers: { "Content-Type": "image/webp", "Content-Length": String(bytes.length), "Content-Disposition": "inline", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
