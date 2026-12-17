import { NextResponse, type NextRequest } from "next/server";
import { ApiError, errorResponse } from "@/server/api/errors";
import { runIdempotent } from "@/server/api/idempotency";
import { assertSameOrigin } from "@/server/api/origin";
import { KEY_MESSAGE, KEY_PATTERN } from "@/server/api/route";
import { readSignedAgreementUpload, signedAgreementUploadHash } from "@/server/api/signed-upload";
import { pathId } from "@/server/api/validate";
import { requireActor } from "@/server/auth/actor";
import { SESSION_COOKIE } from "@/server/auth/session-constants";
import { replaceSignedAgreement } from "@/server/services/contracts";
import { getContractView } from "@/server/services/views";

/** Replaces the current signed PDF, keeping every earlier version. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const actor = await requireActor(request.cookies.get(SESSION_COOKIE)?.value);
    const key = request.headers.get("idempotency-key") ?? "";
    if (!KEY_PATTERN.test(key)) throw new ApiError(400, "idempotency_key_required", KEY_MESSAGE);
    const id = pathId((await context.params).id, "Contract");
    await getContractView(actor, id);
    const { bytes, fileName, reason } = await readSignedAgreementUpload(request);
    const hash = signedAgreementUploadHash(bytes, reason);
    const result = await runIdempotent({ userId: actor.userId, operation: `POST /contracts/${id}/signed-agreement/replace`, key, body: hash }, async () => ({
      status: 201,
      body: { contract: await replaceSignedAgreement(actor, id, { bytes, fileName, reason }) },
    }));
    return NextResponse.json(result.body, { status: result.status, headers: result.replayed ? { "Idempotent-Replay": "true" } : undefined });
  } catch (error) {
    return errorResponse(error);
  }
}
