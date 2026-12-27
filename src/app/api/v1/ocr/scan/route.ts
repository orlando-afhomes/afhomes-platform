import { NextResponse, type NextRequest } from "next/server";
import { ApiError, errorResponse } from "@/server/api/errors";
import { assertSameOrigin } from "@/server/api/origin";
import { requireActor } from "@/server/auth/actor";
import { SESSION_COOKIE } from "@/server/auth/session-constants";
import { scanIdPhoto } from "@/server/services/ocr";

/** The multipart body. A body that is not a form, or was cut off on the way, is the sender's error, not a server fault. */
async function readForm(request: NextRequest): Promise<FormData> {
  try {
    return await request.formData();
  } catch (error) {
    if (error instanceof TypeError) throw new ApiError(400, "invalid_form", "The photo was not received completely. Try again.");
    throw error;
  }
}

/** Reads the optional multipart field "mode": absent is a full read, "probe" is a camera frame's quick read. */
function readMode(form: FormData): "full" | "probe" {
  const modes = form.getAll("mode");
  if (modes.length === 0) return "full";
  if (modes.length === 1 && modes[0] === "probe") return "probe";
  throw new ApiError(422, "invalid_mode", 'The read mode must be "probe", or left out for a full read.');
}

/**
 * Runs on the default Node.js runtime, which tesseract.js and sharp need.
 * Reads a Government ID photo (multipart field "file") and returns OCR suggestions for the customer
 * application form. It changes no data, so it needs no Idempotency-Key; the photo is never stored.
 * The optional field "mode"="probe" asks for the camera's quick read of a live frame.
 */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const actor = await requireActor(request.cookies.get(SESSION_COOKIE)?.value);
    const form = await readForm(request);
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(422, "file_required", "Attach an ID photo.");
    const mode = readMode(form);
    const result = await scanIdPhoto(actor, new Uint8Array(await file.arrayBuffer()), file.type, { probe: mode === "probe" });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
