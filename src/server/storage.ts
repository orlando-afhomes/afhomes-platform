import "server-only";
import { randomUUID } from "node:crypto";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/shared/lib/file-data";
import { getStorage } from "firebase-admin/storage";
import { AUDIT_ACTIONS, BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { ApiError } from "@/server/api/errors";
import { getAdminApp } from "@/server/firebase-admin";
import { dbRead } from "@/server/db";
import { paymentEvidenceOf, type PaymentEvidenceMeta } from "@/server/repositories/records";
import type { Actor } from "@/server/auth/actor";
import { invalid, notFound, nowIso, transact } from "@/server/services/common";
import { supabaseAvatarFile, supabaseCustomerIdFile, supabaseReceiptFile } from "@/server/supabase-storage";
import type { SellerPhotoFile } from "@/modules/organization/types";

export const MAX_EVIDENCE_BYTES = MAX_UPLOAD_BYTES;

const TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/pdf": "pdf",
} as const;

type EvidenceType = keyof typeof TYPES;

/** Reads the bytes, not the browser-reported type. JPEG, PNG and PDF only. */
export function detectEvidenceType(bytes: Buffer): EvidenceType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (bytes.length >= 5 && bytes.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  return null;
}

/** A display name derived from the browser's, with path characters and quotes removed; the stored path never uses it. */
function displayName(original: string | null, extension: string): string {
  const cleaned = (original ?? "").split(/[\\/]/).pop()?.replace(/[^\w.\- ()]/g, "").trim().slice(0, 120) ?? "";
  return cleaned || `receipt.${extension}`;
}

function bucket() {
  const projectId = process.env.FIREBASE_PROJECT_ID ?? "demo-afhomes";
  if (projectId.startsWith("demo-") && !process.env.FIREBASE_STORAGE_EMULATOR_HOST) {
    throw new Error("Demo project needs FIREBASE_STORAGE_EMULATOR_HOST (run with scripts/api-local.env).");
  }
  return getStorage(getAdminApp()).bucket(process.env.FIREBASE_STORAGE_BUCKET ?? `${projectId}.appspot.com`);
}

type PaymentDetailsRow = { payment: { details: Record<string, unknown> | null; contract: { id: string } | null } | null; };

async function loadDetails(paymentId: string) {
  return dbRead<PaymentDetailsRow>(`query($id: UUID!) { payment(id: $id) { details contract { id } } }`, { id: paymentId });
}

/** The public part of the metadata; the storage path and uploader stay on the server. */
export type UploadedEvidence = Pick<PaymentEvidenceMeta, "fileId" | "fileName" | "size" | "contentType" | "uploadedAt">;

async function deleteReceiptFile(meta: PaymentEvidenceMeta) {
  if (meta.storageProvider === "supabase") await supabaseReceiptFile(meta.storagePath).delete();
  else await bucket().file(meta.storagePath).delete();
}

/**
 * Stores one receipt file in the private bucket and records its metadata on the payment in the same
 * transaction as the audit entry. The caller has already checked that the actor may see the payment.
 */
export async function attachPaymentEvidence(actor: Actor, paymentId: string, bytes: Buffer, originalName: string | null): Promise<UploadedEvidence> {
  const found = await loadDetails(paymentId);
  if (!found.payment) throw notFound("Payment");
  if (bytes.length === 0) throw invalid("The file is empty.");
  if (bytes.length > MAX_EVIDENCE_BYTES) throw new ApiError(413, "file_too_large", `Attach a file of ${MAX_UPLOAD_LABEL} or less.`);
  const contentType = detectEvidenceType(bytes);
  if (!contentType) throw invalid("Attach a JPEG, PNG or PDF file.");
  const previous = paymentEvidenceOf(found.payment.details);
  const fileId = randomUUID();
  const storagePath = `payments/${paymentId}/${fileId}.${TYPES[contentType]}`;
  const useSupabase = process.env.AFHOMES_RECEIPT_STORAGE === "supabase";
  const meta: PaymentEvidenceMeta = {
    fileId, storagePath, fileName: displayName(originalName, TYPES[contentType]), size: bytes.length, contentType, uploadedBy: actor.userId, uploadedAt: nowIso(),
    ...(useSupabase ? { storageProvider: "supabase" } : {}),
  };
  if (useSupabase) {
    await supabaseReceiptFile(storagePath).save(bytes, contentType);
  } else {
    await bucket().file(storagePath).save(bytes, { contentType, resumable: false, metadata: { metadata: { paymentId, uploaderId: actor.userId } } });
  }
  try {
    await transact(actor, {
      variableDefinitions: "$id: UUID!, $details: Any!",
      fields: "payment: payment_update(id: $id, data: { details: $details })",
      variables: { id: paymentId, details: { ...(found.payment.details ?? {}), evidence: meta } },
      audit: [{
        action: BUSINESS_AUDIT_ACTIONS.PAYMENT_EVIDENCE_UPLOADED,
        entityType: "payment",
        entityId: paymentId,
        details: { module: "finance", newValue: contentType, relatedRecordIds: found.payment.contract ? [found.payment.contract.id] : [] },
      }],
    });
  } catch (error) {
    // The database write failed, so the new object is unreferenced.
    await deleteReceiptFile(meta).catch(() => undefined);
    throw error;
  }
  // Replacing a receipt removes the earlier object; a failure here only leaves an unreferenced file.
  if (previous) await deleteReceiptFile(previous).catch(() => undefined);
  return { fileId: meta.fileId, fileName: meta.fileName, size: meta.size, contentType: meta.contentType, uploadedAt: meta.uploadedAt };
}

/** Reads the current receipt file after the route has checked that the actor may see the payment. */
export async function downloadPaymentEvidence(paymentId: string, fileId: string): Promise<{ bytes: Buffer; meta: PaymentEvidenceMeta }> {
  const found = await loadDetails(paymentId);
  const meta = paymentEvidenceOf(found.payment?.details ?? null);
  if (!found.payment || !meta || meta.fileId !== fileId) throw notFound("Receipt file");
  if (meta.storageProvider === "supabase") {
    const bytes = await supabaseReceiptFile(meta.storagePath).download();
    return { bytes, meta };
  }
  try {
    const [bytes] = await bucket().file(meta.storagePath).download();
    return { bytes, meta };
  } catch (error) {
    if ((error as { code?: number }).code === 404) throw notFound("Receipt file");
    throw error;
  }
}

// ---------------------------------------------------------------- customer identity images
const IMAGE_EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png" } as const;
export const MAX_CUSTOMER_ID_BYTES = MAX_UPLOAD_BYTES;

/** Server-only metadata for the private government ID image. The client sees an authenticated URL, never the path. */
export type CustomerIdentityFile = { fileId: string; storagePath: string; fileName: string; size: number; contentType: string; uploadedAt: string; uploadedBy: string; storageProvider?: "supabase" };

/** Which cardholder an ID image belongs to; each has its own metadata key on the customer profile. */
export type IdentityHolder = "primary" | "supplementary";
export const IDENTITY_FILE_KEY = { primary: "identityFile", supplementary: "supplementaryIdentityFile" } as const;

export function customerIdentityFileOf(profile: Record<string, unknown> | null | undefined, holder: IdentityHolder = "primary"): CustomerIdentityFile | null {
  const file = profile?.[IDENTITY_FILE_KEY[holder]] as Partial<CustomerIdentityFile> | undefined;
  if (!file || typeof file.fileId !== "string" || typeof file.storagePath !== "string") return null;
  return {
    fileId: file.fileId,
    storagePath: file.storagePath,
    fileName: typeof file.fileName === "string" ? file.fileName : "government-id.jpg",
    size: typeof file.size === "number" ? file.size : 0,
    contentType: typeof file.contentType === "string" ? file.contentType : "image/jpeg",
    uploadedAt: typeof file.uploadedAt === "string" ? file.uploadedAt : "",
    uploadedBy: typeof file.uploadedBy === "string" ? file.uploadedBy : "",
    ...(file.storageProvider === "supabase" ? { storageProvider: "supabase" as const } : {}),
  };
}

const usesSupabaseIdentityStorage = () => process.env.FIREBASE_PROJECT_ID === "afhomes-staging";

async function deleteCustomerIdentityObject(meta: CustomerIdentityFile) {
  if (meta.storageProvider === "supabase") await supabaseCustomerIdFile(meta.storagePath).delete();
  else await bucket().file(meta.storagePath).delete();
}

/**
 * Stores the customer's government ID image in the private bucket and records only its metadata on the
 * customer in the same transaction as the audit entry. The caller has already checked record access.
 */
export async function attachCustomerIdentityImage(actor: Actor, customerId: string, profile: Record<string, unknown> | null, bytes: Buffer, originalName: string | null, holder: IdentityHolder = "primary") {
  if (bytes.length === 0) throw invalid("The file is empty.");
  if (bytes.length > MAX_CUSTOMER_ID_BYTES) throw new ApiError(413, "file_too_large", `Attach an image of ${MAX_UPLOAD_LABEL} or less.`);
  const detected = detectEvidenceType(bytes);
  if (!detected || !(detected in IMAGE_EXTENSIONS)) throw invalid("Attach a JPEG or PNG image.");
  const contentType = detected as keyof typeof IMAGE_EXTENSIONS;
  const previous = customerIdentityFileOf(profile, holder);
  const fileId = randomUUID();
  const storagePath = `customers/${customerId}/${holder === "primary" ? "identity" : "identity-supplementary"}/${fileId}.${IMAGE_EXTENSIONS[contentType]}`;
  const useSupabase = usesSupabaseIdentityStorage();
  const meta: CustomerIdentityFile = {
    fileId,
    storagePath,
    fileName: displayName(originalName, IMAGE_EXTENSIONS[contentType]),
    size: bytes.length,
    contentType,
    uploadedAt: nowIso(),
    uploadedBy: actor.userId,
    ...(useSupabase ? { storageProvider: "supabase" } : {}),
  };
  if (useSupabase) {
    await supabaseCustomerIdFile(storagePath).save(bytes, contentType);
  } else {
    await bucket().file(storagePath).save(bytes, { contentType, resumable: false, metadata: { metadata: { customerId, uploaderId: actor.userId } } });
  }
  try {
    await transact(actor, {
      variableDefinitions: "$id: UUID!, $profile: Any!",
      fields: "customer: customer_update(id: $id, data: { profile: $profile })",
      variables: { id: customerId, profile: { ...(profile ?? {}), [IDENTITY_FILE_KEY[holder]]: meta } },
      audit: [{ action: BUSINESS_AUDIT_ACTIONS.CUSTOMER_ID_IMAGE_UPLOADED, entityType: "customer", entityId: customerId, details: { module: "customers", newValue: contentType } }],
    });
  } catch (error) {
    await deleteCustomerIdentityObject(meta).catch(() => undefined);
    throw error;
  }
  if (previous && previous.storagePath !== storagePath) await deleteCustomerIdentityObject(previous).catch(() => undefined);
  return { fileId: meta.fileId, fileName: meta.fileName, size: meta.size, contentType: meta.contentType, uploadedAt: meta.uploadedAt };
}

/** Reads the private ID image after the route checked that the actor may see the customer. */
export async function downloadCustomerIdentityImage(customerId: string, profile: Record<string, unknown> | null, fileId: string, holder: IdentityHolder = "primary"): Promise<{ bytes: Buffer; meta: CustomerIdentityFile }> {
  const meta = customerIdentityFileOf(profile, holder);
  if (!meta || meta.fileId !== fileId) throw notFound("Identity image");
  if (meta.storageProvider === "supabase") {
    const bytes = await supabaseCustomerIdFile(meta.storagePath).download();
    return { bytes, meta };
  }
  try {
    const [bytes] = await bucket().file(meta.storagePath).download();
    return { bytes, meta };
  } catch (error) {
    if ((error as { code?: number }).code === 404) throw notFound("Identity image");
    throw error;
  }
}

/** Best effort cleanup when a draft that never had a file is discarded; an unreferenced object is harmless. */
export async function deleteCustomerIdentityFile(profile: Record<string, unknown> | null): Promise<void> {
  for (const holder of ["primary", "supplementary"] as const) {
    const meta = customerIdentityFileOf(profile, holder);
    if (meta) await deleteCustomerIdentityObject(meta).catch(() => undefined);
  }
}

// ---------------------------------------------------------------- staff avatars
const AVATAR_EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
export const MAX_AVATAR_BYTES = MAX_UPLOAD_BYTES;

/** Reads the bytes, not the browser-reported type. JPEG, PNG and WebP only. */
export function detectAvatarType(bytes: Buffer): keyof typeof AVATAR_EXTENSIONS | null {
  const basic = detectEvidenceType(bytes);
  if (basic === "image/jpeg" || basic === "image/png") return basic;
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

/** Server-only metadata for a staff avatar; the browser only sees an authenticated URL. */
export type StaffAvatarFile = { fileId: string; storagePath: string; fileName: string; size: number; contentType: string; uploadedAt: string; uploadedBy: string; storageProvider?: "supabase" };

export function staffAvatarFileOf(profile: Record<string, unknown> | null | undefined): StaffAvatarFile | null {
  const file = profile?.avatarFile as Partial<StaffAvatarFile> | undefined;
  if (!file || typeof file.fileId !== "string" || typeof file.storagePath !== "string") return null;
  return {
    fileId: file.fileId,
    storagePath: file.storagePath,
    fileName: typeof file.fileName === "string" ? file.fileName : "avatar.jpg",
    size: typeof file.size === "number" ? file.size : 0,
    contentType: typeof file.contentType === "string" ? file.contentType : "image/jpeg",
    uploadedAt: typeof file.uploadedAt === "string" ? file.uploadedAt : "",
    uploadedBy: typeof file.uploadedBy === "string" ? file.uploadedBy : "",
    ...(file.storageProvider === "supabase" ? { storageProvider: "supabase" } : {}),
  };
}

async function deleteAvatarObject(meta: StaffAvatarFile) {
  if (meta.storageProvider === "supabase") await supabaseAvatarFile(meta.storagePath).delete();
  else await bucket().file(meta.storagePath).delete();
}

type StaffProfileRow = { staffMember: { profile: Record<string, unknown> | null } | null };

/** Raw profile JSON, needed for the private file metadata that the public StaffMember shape omits. */
export async function loadStaffProfile(staffId: string): Promise<Record<string, unknown> | null> {
  const result = await dbRead<StaffProfileRow>(`query($id: UUID!) { staffMember(id: $id) { profile } }`, { id: staffId });
  return result.staffMember?.profile ?? null;
}

/**
 * Merges an ordinary staff edit into the stored profile JSON. The avatar file metadata is server-owned:
 * a normal save keeps it, so editing a name or photo selection never breaks the private file reference;
 * clearing the avatar drops it together with the URL.
 */
export function mergeStaffProfile(
  stored: Record<string, unknown> | null,
  edit: Record<string, unknown>,
  avatarUrl: string | null,
): Record<string, unknown> {
  const profile: Record<string, unknown> = { ...(stored ?? {}), ...edit, avatarUrl: avatarUrl ?? null };
  if (!avatarUrl) delete profile.avatarFile;
  return profile;
}

/**
 * Stores one staff avatar in the private bucket. The staff row keeps only the short authenticated URL and
 * the metadata in its profile; the previous object is removed once the new reference is committed.
 */
export async function attachStaffAvatar(actor: Actor, staffId: string, profile: Record<string, unknown> | null, bytes: Buffer, originalName: string | null) {
  if (bytes.length === 0) throw invalid("The file is empty.");
  if (bytes.length > MAX_AVATAR_BYTES) throw new ApiError(413, "file_too_large", `Attach an image of ${MAX_UPLOAD_LABEL} or less.`);
  const detected = detectAvatarType(bytes);
  if (!detected) throw invalid("Attach a JPEG, PNG or WebP image.");
  const fileId = randomUUID();
  const storagePath = `staff/${staffId}/avatar/${fileId}.${AVATAR_EXTENSIONS[detected]}`;
  const useSupabase = process.env.FIREBASE_PROJECT_ID === "afhomes-staging";
  const meta: StaffAvatarFile = {
    fileId,
    storagePath,
    fileName: displayName(originalName ?? "avatar", AVATAR_EXTENSIONS[detected]),
    size: bytes.length,
    contentType: detected,
    uploadedAt: nowIso(),
    uploadedBy: actor.userId,
    ...(useSupabase ? { storageProvider: "supabase" } : {}),
  };
  const avatarUrl = `/api/v1/staff/${staffId}/avatar/${fileId}`;
  if (useSupabase) {
    await supabaseAvatarFile(storagePath).save(bytes, detected);
  } else {
    await bucket().file(storagePath).save(bytes, { contentType: detected, resumable: false, metadata: { metadata: { staffId, uploaderId: actor.userId } } });
  }
  try {
    // Merge into the newest profile so a concurrent field edit is not reverted by the avatar write.
    const latest = (await loadStaffProfile(staffId)) ?? profile;
    const previous = staffAvatarFileOf(latest);
    await transact(actor, {
      variableDefinitions: "$id: UUID!, $profile: Any!",
      fields: "staff: staffMember_update(id: $id, data: { profile: $profile })",
      variables: { id: staffId, profile: { ...(latest ?? {}), avatarUrl, avatarFile: meta } },
      audit: [{ action: AUDIT_ACTIONS.STAFF_UPDATED, entityType: "staff", entityId: staffId, details: { module: "organization", newValue: "avatar" } }],
    });
    if (previous && previous.storagePath !== storagePath) await deleteAvatarObject(previous).catch(() => undefined);
  } catch (error) {
    await deleteAvatarObject(meta).catch(() => undefined);
    throw error;
  }
  return { avatarUrl };
}

/** Streams one private avatar after the route checked that the actor may see the staff record. */
export async function downloadStaffAvatar(staffId: string, profile: Record<string, unknown> | null, fileId: string) {
  const meta = staffAvatarFileOf(profile);
  if (!meta || meta.fileId !== fileId) throw notFound("Avatar");
  if (meta.storageProvider === "supabase") {
    const bytes = await supabaseAvatarFile(meta.storagePath).download();
    return { bytes, meta };
  }
  try {
    const [bytes] = await bucket().file(meta.storagePath).download();
    return { bytes, meta };
  } catch (error) {
    if ((error as { code?: number }).code === 404) throw notFound("Avatar");
    throw error;
  }
}

/** Clears a deleted avatar reference; the object itself is best-effort cleanup. */
export async function deleteStaffAvatar(profile: Record<string, unknown> | null): Promise<void> {
  const meta = staffAvatarFileOf(profile);
  if (!meta) return;
  await deleteAvatarObject(meta).catch(() => undefined);
}

// ---------------------------------------------------------------- seller profile photos
/** Private photo metadata on a seller profile; the browser only sees the authenticated URL. */
export function sellerAvatarFileOf(profile: Record<string, unknown> | null | undefined): SellerPhotoFile | null {
  const file = profile?.profilePhotoFile as Partial<SellerPhotoFile> | undefined;
  if (!file || typeof file.fileId !== "string" || typeof file.storagePath !== "string") return null;
  return {
    fileId: file.fileId,
    storagePath: file.storagePath,
    fileName: typeof file.fileName === "string" ? file.fileName : "profile-photo.jpg",
    size: typeof file.size === "number" ? file.size : 0,
    contentType: typeof file.contentType === "string" ? file.contentType : "image/jpeg",
    uploadedAt: typeof file.uploadedAt === "string" ? file.uploadedAt : "",
    uploadedBy: typeof file.uploadedBy === "string" ? file.uploadedBy : "",
    ...(file.storageProvider === "supabase" ? { storageProvider: "supabase" as const } : {}),
  };
}

export async function deleteSellerAvatarMeta(meta: SellerPhotoFile): Promise<void> {
  if (meta.storageProvider === "supabase") await supabaseAvatarFile(meta.storagePath).delete();
  else await bucket().file(meta.storagePath).delete();
}

/** Stores one seller profile photo and returns its metadata plus the authenticated streaming URL. */
export async function writeSellerAvatarObject(
  actorId: string,
  memberId: string,
  bytes: Buffer,
  originalName: string | null,
): Promise<{ meta: SellerPhotoFile; photoUrl: string }> {
  if (bytes.length === 0) throw invalid("The file is empty.");
  if (bytes.length > MAX_AVATAR_BYTES) throw new ApiError(413, "file_too_large", `Attach an image of ${MAX_UPLOAD_LABEL} or less.`);
  const detected = detectAvatarType(bytes);
  if (!detected) throw invalid("Attach a JPEG, PNG or WebP image.");
  const fileId = randomUUID();
  const storagePath = `sellers/${memberId}/profile-photo/${fileId}.${AVATAR_EXTENSIONS[detected]}`;
  const useSupabase = process.env.FIREBASE_PROJECT_ID === "afhomes-staging";
  const meta: SellerPhotoFile = {
    fileId,
    storagePath,
    fileName: displayName(originalName ?? "profile-photo", AVATAR_EXTENSIONS[detected]),
    size: bytes.length,
    contentType: detected,
    uploadedAt: nowIso(),
    uploadedBy: actorId,
    ...(useSupabase ? { storageProvider: "supabase" } : {}),
  };
  if (useSupabase) {
    await supabaseAvatarFile(storagePath).save(bytes, detected);
  } else {
    await bucket().file(storagePath).save(bytes, { contentType: detected, resumable: false, metadata: { metadata: { memberId, uploaderId: actorId } } });
  }
  return { meta, photoUrl: `/api/v1/members/${memberId}/avatar/${fileId}` };
}

/** Streams one private seller photo after the route checked record visibility. */
export async function readSellerAvatar(profile: Record<string, unknown> | null | undefined, fileId: string) {
  const meta = sellerAvatarFileOf(profile);
  if (!meta || meta.fileId !== fileId) throw notFound("Profile photo");
  if (meta.storageProvider === "supabase") {
    const bytes = await supabaseAvatarFile(meta.storagePath).download();
    return { bytes, meta };
  }
  try {
    const [bytes] = await bucket().file(meta.storagePath).download();
    return { bytes, meta };
  } catch (error) {
    if ((error as { code?: number }).code === 404) throw notFound("Profile photo");
    throw error;
  }
}

/** Best-effort removal of the stored object when the seller reference is cleared. */
export async function deleteSellerAvatar(profile: Record<string, unknown> | null | undefined): Promise<void> {
  const meta = sellerAvatarFileOf(profile);
  if (!meta) return;
  await deleteSellerAvatarMeta(meta).catch(() => undefined);
}
