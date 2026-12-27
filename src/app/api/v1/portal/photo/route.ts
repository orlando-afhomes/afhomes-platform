import { ApiError } from "@/server/api/errors";
import { portalRoute, readLimitedBody } from "@/server/api/portal-route";
import { MAX_PHOTO_BYTES, photoTooLarge, removePhoto, savePhoto } from "@/server/services/portal-photo";

/** The signed-in member's own picture, sent as the raw image bytes. */
export const POST = portalRoute({ write: true }, async ({ session, request }) => {
  if (!/^image\/(jpeg|png|webp)$/.test(request.headers.get("content-type") ?? "")) throw new ApiError(422, "validation_failed", "Choose a JPEG, PNG or WebP picture.");
  return savePhoto(session, await readLimitedBody(request, MAX_PHOTO_BYTES, photoTooLarge));
});

export const DELETE = portalRoute({ write: true }, async ({ session }) => removePhoto(session));
