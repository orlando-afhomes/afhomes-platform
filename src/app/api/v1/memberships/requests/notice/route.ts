import { NextResponse, type NextRequest } from "next/server";
import { ApiError, errorResponse } from "@/server/api/errors";
import { assertSameOrigin } from "@/server/api/origin";
import { requireActor } from "@/server/auth/actor";
import { SESSION_COOKIE } from "@/server/auth/session-constants";
import { uploadNotice } from "@/server/services/vip-requests";

/** Signed notice upload (multipart). No replay key: the same file always gets the same id. */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const actor = await requireActor(request.cookies.get(SESSION_COOKIE)?.value);
    const file = (await request.formData()).get("file");
    if (!(file instanceof File)) throw new ApiError(422, "file_required", "Attach the signed notice.");
    return NextResponse.json(await uploadNotice(actor, Buffer.from(await file.arrayBuffer()), file.name), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
