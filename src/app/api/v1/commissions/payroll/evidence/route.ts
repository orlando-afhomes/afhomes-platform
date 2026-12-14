import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { ApiError, errorResponse } from "@/server/api/errors";
import { runIdempotent } from "@/server/api/idempotency";
import { assertSameOrigin } from "@/server/api/origin";
import { KEY_MESSAGE, KEY_PATTERN } from "@/server/api/route";
import { requireActor } from "@/server/auth/actor";
import { SESSION_COOKIE } from "@/server/auth/session-constants";
import { assertCanUploadPayrollEvidence, uploadPayrollEvidence } from "@/server/services/payroll-evidence";

/**
 * Private payroll proof upload (multipart). Staff only. The month and leader come from the query string
 * and the file from the form. Like the receipt upload, this repeats the session, origin and
 * Idempotency-Key checks because the shared `route()` wrapper reads JSON.
 */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const actor = await requireActor(request.cookies.get(SESSION_COOKIE)?.value);
    assertCanUploadPayrollEvidence(actor);
    const key = request.headers.get("idempotency-key") ?? "";
    if (!KEY_PATTERN.test(key)) throw new ApiError(400, "idempotency_key_required", KEY_MESSAGE);
    const month = request.nextUrl.searchParams.get("month") ?? "";
    const memberId = request.nextUrl.searchParams.get("memberId") ?? "";
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(422, "file_required", "Attach a proof file.");
    const bytes = Buffer.from(await file.arrayBuffer());
    const hash = createHash("sha256").update(bytes).digest("hex");
    const result = await runIdempotent({ userId: actor.userId, operation: `POST /commissions/payroll/evidence:${month}:${memberId}`, key, body: hash }, async () => ({
      status: 201,
      body: await uploadPayrollEvidence(actor, month, memberId, bytes, file.name),
    }));
    return NextResponse.json(result.body, { status: result.status, headers: result.replayed ? { "Idempotent-Replay": "true" } : undefined });
  } catch (error) {
    return errorResponse(error);
  }
}
