import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { ApiError, errorResponse } from "@/server/api/errors";
import { runIdempotent } from "@/server/api/idempotency";
import { assertSameOrigin } from "@/server/api/origin";
import { KEY_MESSAGE, KEY_PATTERN } from "@/server/api/route";
import { requireActor } from "@/server/auth/actor";
import { SESSION_COOKIE } from "@/server/auth/session-constants";
import { paymentSlipsOf, uploadPaymentSlip } from "@/server/services/payment-slips";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Context) {
  try {
    const actor = await requireActor(request.cookies.get(SESSION_COOKIE)?.value);
    return NextResponse.json(await paymentSlipsOf(actor, (await context.params).id), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Payment slip upload (multipart), scoped like the customer itself. The slip is proof only. */
export async function POST(request: NextRequest, context: Context) {
  try {
    assertSameOrigin(request);
    const actor = await requireActor(request.cookies.get(SESSION_COOKIE)?.value);
    const key = request.headers.get("idempotency-key") ?? "";
    if (!KEY_PATTERN.test(key)) throw new ApiError(400, "idempotency_key_required", KEY_MESSAGE);
    const { id } = await context.params;
    const file = (await request.formData()).get("file");
    if (!(file instanceof File)) throw new ApiError(422, "file_required", "Choose a payment slip photo or PDF first.");
    const bytes = Buffer.from(await file.arrayBuffer());
    const hash = createHash("sha256").update(bytes).digest("hex");
    const result = await runIdempotent({ userId: actor.userId, operation: `POST /customers/${id}/payment-slips`, key, body: hash }, async () => ({
      status: 201,
      body: await uploadPaymentSlip(actor, id, bytes, file.name),
    }));
    return NextResponse.json(result.body, { status: result.status, headers: result.replayed ? { "Idempotent-Replay": "true" } : undefined });
  } catch (error) {
    return errorResponse(error);
  }
}
