import { ApiError } from "@/server/api/errors";
import { portalRoute, readLimitedBody } from "@/server/api/portal-route";
import { idField } from "@/server/api/schemas";
import { parse } from "@/server/api/validate";
import { MAX_PHOTO_BYTES, photoTooLarge } from "@/server/services/portal-photo";
import { addReceiptPhoto } from "@/server/services/portal-receipts";

/** The photo of a paper receipt the member just sent, as the raw image bytes. */
export const POST = portalRoute({ write: true }, async ({ session, params, request }) => {
  const id = parse(idField, params.id);
  if (!/^image\/(jpeg|png|webp)$/.test(request.headers.get("content-type") ?? "")) throw new ApiError(422, "validation_failed", "Choose a JPEG, PNG or WebP picture.");
  return addReceiptPhoto(session, id, await readLimitedBody(request, MAX_PHOTO_BYTES, photoTooLarge));
});
