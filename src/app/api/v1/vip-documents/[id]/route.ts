import type { NextRequest } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/server/api/errors";
import { parse, pathId } from "@/server/api/validate";
import { requireActor } from "@/server/auth/actor";
import { SESSION_COOKIE } from "@/server/auth/session-constants";
import { savedVipDocument } from "@/server/services/vip-documents";
import { vipPdfResponse } from "@/server/api/vip-pdf";

const Kind = z.enum(["reservation", "grant", "application", "finance"]);

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireActor(request.cookies.get(SESSION_COOKIE)?.value);
    const { id } = await context.params;
    const query = request.nextUrl.searchParams;
    const kind = parse(Kind, query.get("kind"));
    const contractId = query.has("contractId") ? pathId(query.get("contractId") ?? undefined, "Contract") : undefined;
    return vipPdfResponse(await savedVipDocument(actor, pathId(id, "Record"), kind, contractId));
  } catch (error) {
    return errorResponse(error);
  }
}
