import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/server/api/errors";
import { pathId } from "@/server/api/validate";
import { requireActor } from "@/server/auth/actor";
import { SESSION_COOKIE } from "@/server/auth/session-constants";
import { getContractView } from "@/server/services/views";
import { downloadSignedAgreementFile } from "@/server/storage";

/** Streams one stored signed agreement version after the same contract-visibility check as the contract itself. */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string; fileId: string }> }) {
  try {
    const actor = await requireActor(request.cookies.get(SESSION_COOKIE)?.value);
    const params = await context.params;
    const id = pathId(params.id, "Contract");
    const fileId = pathId(params.fileId, "Signed agreement file");
    await getContractView(actor, id);
    const { bytes, meta } = await downloadSignedAgreementFile(id, fileId);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": meta.contentType,
        "Content-Length": String(bytes.length),
        "Content-Disposition": `inline; filename="${meta.fileName.replace(/["\\\r\n]/g, "")}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
