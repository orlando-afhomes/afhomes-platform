import type { NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, errorResponse } from "@/server/api/errors";
import { assertSameOrigin } from "@/server/api/origin";
import { CustomerPrintDraftBody, idField } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { vipPdfResponse } from "@/server/api/vip-pdf";
import { requireActor } from "@/server/auth/actor";
import { SESSION_COOKIE } from "@/server/auth/session-constants";
import { draftVipApplication } from "@/server/services/vip-documents";

const Draft = z.strictObject({
  customerId: idField.optional(), customer: CustomerPrintDraftBody,
  tierCode: z.enum(["B1", "S1", "G1"]), priceCentavos: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  schemeLabel: z.string().trim().min(1).max(200),
});

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const actor = await requireActor(request.cookies.get(SESSION_COOKIE)?.value);
    const raw = await request.text();
    if (raw.length > 32_000) throw new ApiError(413, "request_too_large", "The draft is too large to print.");
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new ApiError(400, "invalid_json", "The request body is not valid JSON.");
    }
    return vipPdfResponse(await draftVipApplication(actor, parse(Draft, body)));
  } catch (error) {
    return errorResponse(error);
  }
}
