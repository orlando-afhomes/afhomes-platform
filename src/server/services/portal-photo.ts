import "server-only";
import sharp, { type ResizeOptions } from "sharp";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { ApiError } from "@/server/api/errors";
import type { PortalSession } from "@/server/auth/portal-session";
import { quotaKey } from "@/server/security/client-identity";
import { conflict, invalid, notFound, transact } from "@/server/services/common";
import { consumeMemberQuota } from "@/server/services/verify-quota";
import { deletePortalPhoto, detectAvatarType, readPortalPhoto, writePortalPhoto } from "@/server/storage";

/** The app itself sends a 512 px picture, so these limits stop only files made to use up the server's memory. */
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const MAX_PHOTO_PIXELS = 4_000_000;
const PHOTO_SIDE = 512;
/** Long side of a receipt photo. The app sends one inside the pixel limit, so the small print stays readable. */
const RECEIPT_SIDE = 3000;
/** At most this many pictures are unpacked at once on one server instance; each member gets one at a time. */
export const PHOTO_MAX_CONCURRENT = 2;
const running = new Set<string>();

export const photoTooLarge = () => new ApiError(413, "file_too_large", "Choose a picture of 2 MB or less.");
const unreadable = () => invalid("This picture could not be read. Choose another one.");

/** A square WebP of the picture. Re-encoding also drops the location and camera data a phone puts in the file. */
export const toPortalPhoto = (bytes: Buffer): Promise<Buffer> => toWebp(bytes, { width: PHOTO_SIDE, height: PHOTO_SIDE, fit: "cover" });
/** The whole receipt, never cut and never made larger. */
export const toReceiptPhoto = (bytes: Buffer): Promise<Buffer> => toWebp(bytes, { width: RECEIPT_SIDE, height: RECEIPT_SIDE, fit: "inside", withoutEnlargement: true });

async function toWebp(bytes: Buffer, size: ResizeOptions): Promise<Buffer> {
  if (bytes.length === 0) throw invalid("The picture is empty.");
  if (bytes.length > MAX_PHOTO_BYTES) throw photoTooLarge();
  if (!detectAvatarType(bytes)) throw invalid("Choose a JPEG, PNG or WebP picture.");
  // Only the header is read here, so a small file that would unpack into an enormous picture never costs memory.
  const facts = await sharp(bytes, { limitInputPixels: false }).metadata().catch(() => { throw unreadable(); });
  if (!facts.width || !facts.height || facts.width * facts.height > MAX_PHOTO_PIXELS) throw invalid("This picture is too large. Choose a smaller one.");
  if ((facts.pages ?? 1) > 1 || facts.depth !== "uchar") throw invalid("This kind of picture cannot be used. Choose an ordinary photo.");
  try {
    return await sharp(bytes, { limitInputPixels: MAX_PHOTO_PIXELS, failOn: "error", autoOrient: true })
      .resize(size).webp({ quality: 82 }).toBuffer();
  } catch {
    throw unreadable();
  }
}

/** Points the member's own access row at a new picture, or at none, then removes the previous file. */
async function replacePhoto(session: PortalSession, next: { fileId: string; storagePath: string } | null): Promise<void> {
  await transact(null, {
    variableDefinitions: `$id: UUID!, $v: Int!, $customer: UUID!, $file: String, $path: String${session.photoFileId ? ", $previous: String!" : ""}`,
    // The version and holder checks stop a session that ended while the picture was being uploaded.
    fields: `row: portalAccess_updateMany(where: { id: { eq: $id }, version: { eq: $v }, customer: { id: { eq: $customer } }, photoFileId: ${session.photoFileId ? "{ eq: $previous }" : "{ isNull: true }"} }, data: { photoFileId: $file, photoPath: $path }) @check(expr: "this == 1", message: "PHOTO_CHANGED")`,
    variables: { id: session.accessId, v: session.accessVersion, customer: session.customerId, file: next?.fileId ?? null, path: next?.storagePath ?? null, ...(session.photoFileId ? { previous: session.photoFileId } : {}) },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.MEMBER_APP_PHOTO_CHANGED, actorClass: "customer", entityType: "membership", entityId: session.membership.id, details: { module: "membership", displayReference: session.membership.cardId, newValue: next ? "picture saved" : "picture removed" } }],
    markers: { PHOTO_CHANGED: conflict("retry", "The picture was changed at the same moment. Try again.") },
  });
  await deletePortalPhoto(session.photoPath);
}

/** Counts the upload against the member's limit and unpacks it, never more than two at a time on this server. */
export async function inPhotoSlot(accessId: string, quota: "member-photo" | "member-receipt-photo", unpack: () => Promise<Buffer>): Promise<Buffer> {
  if (running.has(accessId) || running.size >= PHOTO_MAX_CONCURRENT) throw new ApiError(429, "photo_busy", "Another picture is being saved. Try again in a few seconds.");
  running.add(accessId);
  try {
    await consumeMemberQuota(quota, quotaKey("d", accessId, `${quota}:`), null);
    return await unpack();
  } finally {
    running.delete(accessId);
  }
}

export async function savePhoto(session: PortalSession, bytes: Buffer): Promise<{ photoUrl: string }> {
  const saved = await writePortalPhoto(session.accessId, await inPhotoSlot(session.accessId, "member-photo", () => toPortalPhoto(bytes)));
  try {
    await replacePhoto(session, saved);
  } catch (error) {
    await deletePortalPhoto(saved.storagePath);
    throw error;
  }
  return { photoUrl: `/api/v1/portal/photo/${saved.fileId}` };
}

export async function removePhoto(session: PortalSession): Promise<{ photoUrl: null }> {
  if (session.photoFileId) await replacePhoto(session, null);
  return { photoUrl: null };
}

/** The member's own present picture. Any other id is not found, so nobody learns whether it exists. */
export async function readPhoto(session: PortalSession, fileId: string): Promise<Buffer> {
  if (!session.photoPath || session.photoFileId !== fileId) throw notFound("Picture");
  return readPortalPhoto(session.photoPath);
}
