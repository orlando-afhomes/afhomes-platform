import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/server/api/errors";
import { requireActor } from "@/server/auth/actor";
import { SESSION_COOKIE } from "@/server/auth/session-constants";
import { readPayrollEvidence } from "@/server/services/payroll-evidence";

/**
 * Streams one private payroll proof. The month, leader and proof id must all match the stored binding;
 * any mismatch is reported as 404. Staff only.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ proofId: string }> }) {
  try {
    const actor = await requireActor(request.cookies.get(SESSION_COOKIE)?.value);
    const { proofId } = await context.params;
    const month = request.nextUrl.searchParams.get("month") ?? "";
    const memberId = request.nextUrl.searchParams.get("memberId") ?? "";
    const { bytes, meta } = await readPayrollEvidence(actor, month, memberId, proofId);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": meta.contentType,
        "Content-Length": String(bytes.length),
        "Content-Disposition": `inline; filename="${meta.fileName}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
