import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/shared/lib/file-data";
import { getStorage } from "firebase-admin/storage";
import { AUDIT_ACTIONS, BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { ApiError } from "@/server/api/errors";
import { getAdminApp } from "@/server/firebase-admin";
import { dbRead } from "@/server/db";
import { normalizeId, paymentEvidenceOf, signedAgreementFilesOf, type PaymentEvidenceMeta, type SignedAgreementFileMeta } from "@/server/repositories/records";
import type { Actor } from "@/server/auth/actor";
import { hasOperationPermission } from "@/modules/identity/permissions";
import { conflict, invalid, notFound, nowIso, transact } from "@/server/services/common";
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
function displayName(original: string | null, extension: string, fallback = "receipt"): string {
  const cleaned = (original ?? "").split(/[\\/]/).pop()?.replace(/[^\w.\- ()]/g, "").trim().slice(0, 120) ?? "";
  return cleaned || `${fallback}.${extension}`;
}

function bucket() {
  const projectId = process.env.FIREBASE_PROJECT_ID ?? "demo-afhomes";
  if (projectId.startsWith("demo-") && !process.env.FIREBASE_STORAGE_EMULATOR_HOST) {
    throw new Error("Demo project needs FIREBASE_STORAGE_EMULATOR_HOST (run with scripts/local-api.env).");
  }
  return getStorage(getAdminApp()).bucket(process.env.FIREBASE_STORAGE_BUCKET ?? `${projectId}.appspot.com`);
}

type PaymentDetailsRow = { payment: { status: string; details: Record<string, unknown> | null; contract: { id: string; collectionVersion: number; sellerMember: { id: string } | null } } | null; };
/** `earlier` keeps every file a newer one replaced, oldest first. It sits inside `evidence`, which never leaves the server. */
type StoredEvidence = PaymentEvidenceMeta & { earlier?: PaymentEvidenceMeta[] };

async function loadDetails(paymentId: string) {
  return dbRead<PaymentDetailsRow>(`query($id: UUID!) { payment(id: $id) { status details contract { id collectionVersion sellerMember { id } } } }`, { id: paymentId });
}

/** The public part of the metadata; the storage path and uploader stay on the server. */
export type UploadedEvidence = Pick<PaymentEvidenceMeta, "fileId" | "fileName" | "size" | "contentType" | "uploadedAt">;

async function deleteReceiptFile(meta: PaymentEvidenceMeta) {
  await bucket().file(meta.storagePath).delete();
}

/** Removes one payment's private evidence, the replaced files included, during a permanent cleanup; one retry each, false on failure. */
export async function deletePaymentEvidenceFile(details: Record<string, unknown> | null): Promise<boolean> {
  const meta: StoredEvidence | null = paymentEvidenceOf(details as never);
  if (!meta) return true;
  return (await Promise.all([meta, ...(meta.earlier ?? [])].map(removeReceiptFile))).every(Boolean);
}

async function removeReceiptFile(meta: PaymentEvidenceMeta): Promise<boolean> {
  try {
    await deleteReceiptFile(meta);
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return true;
    try {
      await deleteReceiptFile(meta);
      return true;
    } catch (retryError) {
      return (retryError as { code?: number }).code === 404;
    }
  }
}

/** People who may enter receipts, and the closing seller for their own customer's slip (doc 07 section 5.1), until the receipt is decided. */
function assertMayAttachEvidence({ identity }: Actor, payment: NonNullable<PaymentDetailsRow["payment"]>): void {
  const ownSale = identity.memberId != null && payment.contract.sellerMember?.id === identity.memberId;
  if (!ownSale && !hasOperationPermission(identity, "payments.submit")) throw new ApiError(403, "forbidden", "Only the office or the closing seller of this sale can attach its proof. Send the file to the Clerk.");
  if (!["submitted", "under_review", "returned"].includes(payment.status)) throw conflict("proof_locked", "This receipt is already decided, so its proof cannot be changed. Ask Finance if the file is wrong.");
}

/**
 * Stores one receipt file in the private bucket and records its metadata on the payment in the same
 * transaction as the audit entry. The caller has already checked that the actor may see the payment.
 * A replaced file is kept (doc 07 section 9.1 item 6).
 */
export async function attachPaymentEvidence(actor: Actor, paymentId: string, bytes: Buffer, originalName: string | null): Promise<UploadedEvidence> {
  const found = await loadDetails(paymentId);
  if (!found.payment) throw notFound("Payment");
  assertMayAttachEvidence(actor, found.payment);
  if (bytes.length === 0) throw invalid("The file is empty.");
  if (bytes.length > MAX_EVIDENCE_BYTES) throw new ApiError(413, "file_too_large", `Attach a file of ${MAX_UPLOAD_LABEL} or less.`);
  const contentType = detectEvidenceType(bytes);
  if (!contentType) throw invalid("Attach a JPEG, PNG or PDF file.");
  const fileId = randomUUID();
  const storagePath = `payments/${paymentId}/${fileId}.${TYPES[contentType]}`;
  const meta: PaymentEvidenceMeta = {
    fileId, storagePath, fileName: displayName(originalName, TYPES[contentType]), size: bytes.length, contentType, uploadedBy: actor.userId, uploadedAt: nowIso(),
  };
  await bucket().file(storagePath).save(bytes, { contentType, resumable: false, metadata: { metadata: { paymentId, uploaderId: actor.userId } } });
  try {
    for (let attempt = 0; ; attempt += 1) {
      const payment = attempt === 0 ? found.payment : (await loadDetails(paymentId)).payment;
      if (!payment) throw notFound("Payment");
      assertMayAttachEvidence(actor, payment);
      const stored = payment.details ?? {};
      const previous: StoredEvidence | null = paymentEvidenceOf(stored as never);
      const { earlier = [], ...replaced } = previous ?? {};
      const details = {
        ...stored,
        evidence: previous ? { ...meta, earlier: [...earlier, replaced] } : meta,
        ...(previous ? { history: [...((stored.history as unknown[] | undefined) ?? []), { at: meta.uploadedAt, actorId: actor.userId, event: BUSINESS_AUDIT_ACTIONS.PAYMENT_EVIDENCE_UPLOADED, note: "A new receipt file replaced the earlier one. The earlier file is kept." }] } : {}),
      };
      try {
        // The contract version makes a simultaneous approval or second upload read the details again, so no file is lost.
        await transact(actor, {
          variableDefinitions: "$id: UUID!, $details: Any!, $contract: UUID!, $version: Int!",
          fields: `bump: contract_updateMany(where: { id: { eq: $contract }, collectionVersion: { eq: $version } }, data: { collectionVersion_update: { inc: 1 } }) @check(expr: "this == 1", message: "STALE_ROW")
payment: payment_updateMany(where: { id: { eq: $id }, status: { eq: "${payment.status}" } }, data: { details: $details }) @check(expr: "this == 1", message: "STALE_ROW")`,
          variables: { id: paymentId, details, contract: payment.contract.id, version: payment.contract.collectionVersion },
          audit: [{
            action: BUSINESS_AUDIT_ACTIONS.PAYMENT_EVIDENCE_UPLOADED,
            entityType: "payment",
            entityId: paymentId,
            details: { module: "finance", newValue: contentType, relatedRecordIds: [payment.contract.id] },
          }],
        });
        break;
      } catch (error) {
        if (!(error instanceof ApiError && error.code === "retry") || attempt === 4) throw error;
      }
    }
  } catch (error) {
    // The database write failed, so the new object is unreferenced.
    await deleteReceiptFile(meta).catch(() => undefined);
    throw error;
  }
  return { fileId: meta.fileId, fileName: meta.fileName, size: meta.size, contentType: meta.contentType, uploadedAt: meta.uploadedAt };
}

/** Reads the current receipt file after the route has checked that the actor may see the payment. */
export async function downloadPaymentEvidence(paymentId: string, fileId: string): Promise<{ bytes: Buffer; meta: PaymentEvidenceMeta }> {
  const found = await loadDetails(paymentId);
  const meta = paymentEvidenceOf(found.payment?.details ?? null);
  if (!found.payment || !meta || meta.fileId !== fileId) throw notFound("Receipt file");
  try {
    const [bytes] = await bucket().file(meta.storagePath).download();
    return { bytes, meta };
  } catch (error) {
    if ((error as { code?: number }).code === 404) throw notFound("Receipt file");
    throw error;
  }
}

// ---------------------------------------------------------------- signed Reservation Agreement PDFs

/** Stores one signed agreement version in the private bucket. The caller validates the contract and saves the metadata. */
export async function storeSignedAgreementFile(
  actor: Actor,
  contractId: string,
  bytes: Buffer,
  originalName: string | null,
  version: number,
  reason: string | null,
): Promise<SignedAgreementFileMeta> {
  if (bytes.length === 0) throw invalid("The signed agreement PDF is empty.");
  if (bytes.length > MAX_EVIDENCE_BYTES) throw new ApiError(413, "file_too_large", `Attach a PDF of ${MAX_UPLOAD_LABEL} or less.`);
  if (detectEvidenceType(bytes) !== "application/pdf") throw invalid("Attach the signed agreement as a PDF file.");
  const fileId = randomUUID().replaceAll("-", "");
  const storagePath = `contracts/${contractId}/signed-agreement/${fileId}.pdf`;
  const meta: SignedAgreementFileMeta = {
    fileId,
    storagePath,
    fileName: displayName(originalName, "pdf", "signed-agreement"),
    size: bytes.length,
    contentType: "application/pdf",
    uploadedBy: actor.userId,
    uploadedByName: actor.identity.displayName,
    uploadedAt: nowIso(),
    version,
    reason,
  };
  await bucket().file(storagePath).save(bytes, { contentType: "application/pdf", resumable: false, metadata: { metadata: { contractId, uploaderId: actor.userId } } });
  return meta;
}

/** Removes one stored signed agreement version; true when the object is gone (missing counts as removed). */
export async function deleteSignedAgreementFile(meta: SignedAgreementFileMeta): Promise<boolean> {
  try {
    await bucket().file(meta.storagePath).delete();
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return true;
    try {
      await bucket().file(meta.storagePath).delete();
      return true;
    } catch (retryError) {
      return (retryError as { code?: number }).code === 404;
    }
  }
}

/** Removes every signed agreement version during an approved permanent cleanup. */
export async function deleteSignedAgreementFiles(details: Record<string, unknown> | null): Promise<{ removed: number; failures: string[] }> {
  let removed = 0;
  const failures: string[] = [];
  for (const meta of signedAgreementFilesOf(details as never)) {
    if (await deleteSignedAgreementFile(meta)) removed += 1;
    else failures.push("signed agreement PDF");
  }
  return { removed, failures };
}

/** Reads one signed agreement version after the route has checked that the actor may see the contract. */
export async function downloadSignedAgreementFile(contractId: string, fileId: string): Promise<{ bytes: Buffer; meta: SignedAgreementFileMeta }> {
  const found = await dbRead<{ contract: { details: Record<string, unknown> | null } | null }>(
    `query($id: UUID!) { contract(id: $id) { details } }`,
    { id: contractId },
  );
  const meta = signedAgreementFilesOf(found.contract?.details ?? null).find((item) => item.fileId === fileId || normalizeId(item.fileId) === fileId);
  if (!meta) throw notFound("Signed agreement file");
  try {
    const [bytes] = await bucket().file(meta.storagePath).download();
    return { bytes, meta };
  } catch (error) {
    if ((error as { code?: number }).code === 404) throw notFound("Signed agreement file");
    throw error;
  }
}

// ---------------------------------------------------------------- signed company notices (extra card years)

/** The content hash is the id, so the same file is always the same notice. */
export const NOTICE_ID_PATTERN = /^[a-f0-9]{64}\.(pdf|jpg|png)$/;
const noticeFile = (noticeId: string) => bucket().file(`vip-notices/${noticeId}`);

export async function storeNoticeFile(actor: Actor, bytes: Buffer, originalName: string | null): Promise<{ noticeId: string; fileName: string }> {
  if (bytes.length === 0) throw invalid("The signed notice file is empty.");
  if (bytes.length > MAX_EVIDENCE_BYTES) throw new ApiError(413, "file_too_large", `Attach a file of ${MAX_UPLOAD_LABEL} or less.`);
  const type = detectEvidenceType(bytes);
  if (!type) throw invalid("Attach the signed notice as a PDF, JPG or PNG file.");
  const noticeId = `${createHash("sha256").update(bytes).digest("hex")}.${TYPES[type]}`;
  const fileName = displayName(originalName, TYPES[type], "signed-notice");
  await noticeFile(noticeId).save(bytes, { contentType: type, resumable: false, metadata: { metadata: { fileName, uploaderId: actor.userId } } });
  return { noticeId, fileName };
}

/** The stored name and type; 404 when the id is not an uploaded notice. */
export async function statNoticeFile(noticeId: string): Promise<{ fileName: string; contentType: string }> {
  if (!NOTICE_ID_PATTERN.test(noticeId)) throw notFound("Signed notice file");
  try {
    const [meta] = await noticeFile(noticeId).getMetadata();
    return { fileName: String(meta.metadata?.fileName ?? noticeId), contentType: meta.contentType ?? "application/octet-stream" };
  } catch (error) {
    if ((error as { code?: number }).code === 404) throw notFound("Signed notice file");
    throw error;
  }
}

export async function downloadNoticeFile(noticeId: string): Promise<{ bytes: Buffer; fileName: string; contentType: string }> {
  const meta = await statNoticeFile(noticeId);
  const [bytes] = await noticeFile(noticeId).download();
  return { bytes, ...meta };
}

// ---------------------------------------------------------------- customer identity images
const IMAGE_EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png" } as const;
export const MAX_CUSTOMER_ID_BYTES = MAX_UPLOAD_BYTES;

/** Server-only metadata for the private government ID image. The client sees an authenticated URL, never the path. */
export type CustomerIdentityFile = { fileId: string; storagePath: string; fileName: string; size: number; contentType: string; uploadedAt: string; uploadedBy: string };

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
  };
}

async function deleteCustomerIdentityObject(meta: CustomerIdentityFile) {
  await bucket().file(meta.storagePath).delete();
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
  const meta: CustomerIdentityFile = {
    fileId,
    storagePath,
    fileName: displayName(originalName, IMAGE_EXTENSIONS[contentType]),
    size: bytes.length,
    contentType,
    uploadedAt: nowIso(),
    uploadedBy: actor.userId,
  };
  await bucket().file(storagePath).save(bytes, { contentType, resumable: false, metadata: { metadata: { customerId, uploaderId: actor.userId } } });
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
  await deleteCustomerIdentityFiles(profile, profile?.id);
}

/** Removes both identity images and the customer's payment slips, retries once, and reports what actually happened. */
export async function deleteCustomerIdentityFiles(profile: Record<string, unknown> | null, customerId: unknown): Promise<{ removed: number; failures: string[] }> {
  let removed = 0;
  const failures: string[] = [];
  for (const holder of ["primary", "supplementary"] as const) {
    const meta = customerIdentityFileOf(profile, holder);
    if (!meta) continue;
    try {
      await deleteCustomerIdentityObject(meta);
      removed += 1;
    } catch (error) {
      if ((error as { code?: number }).code === 404) {
        removed += 1;
        continue;
      }
      try {
        await deleteCustomerIdentityObject(meta);
        removed += 1;
      } catch (retryError) {
        if ((retryError as { code?: number }).code === 404) removed += 1;
        else failures.push(`customer identity file (${holder})`);
      }
    }
  }
  const folderId = typeof customerId === "string" ? normalizeId(customerId) : null;
  if (folderId) {
    const slips = await deletePictures(paymentSlipFolder(folderId));
    removed += slips.removed;
    if (slips.failed) failures.push("customer payment slip");
  }
  return { removed, failures };
}

// ---------------------------------------------------------------- payment slips a seller sends as proof (doc 07 section 5.1)
const paymentSlipFolder = (customerId: string) => `customers/${customerId}/payment-slips/`;
export type PaymentSlipFile = { slipId: string; uploaderId: string; fileName: string; size: number; contentType: EvidenceType; uploadedAt: string };

/** Stores one slip in the private bucket. The caller has checked the record and writes the audit entry. */
export async function savePaymentSlip(actor: Actor, customerId: string, bytes: Buffer, originalName: string | null): Promise<PaymentSlipFile> {
  if (bytes.length === 0) throw invalid("The file is empty. Choose another file.");
  if (bytes.length > MAX_EVIDENCE_BYTES) throw new ApiError(413, "file_too_large", `Attach a file of ${MAX_UPLOAD_LABEL} or less.`);
  const contentType = detectEvidenceType(bytes);
  if (!contentType) throw invalid("Attach a JPEG, PNG or PDF file.");
  const meta: PaymentSlipFile = { slipId: randomUUID(), uploaderId: actor.userId, fileName: displayName(originalName, TYPES[contentType], "payment-slip"), size: bytes.length, contentType, uploadedAt: nowIso() };
  await bucket().file(`${paymentSlipFolder(customerId)}${meta.slipId}`).save(bytes, {
    contentType, resumable: false, preconditionOpts: { ifGenerationMatch: 0 },
    metadata: { metadata: { slipId: meta.slipId, uploaderId: meta.uploaderId, fileName: meta.fileName, size: String(meta.size), uploadedAt: meta.uploadedAt } },
  });
  return meta;
}

/** Every slip of one customer, newest first. */
export async function listPaymentSlips(customerId: string): Promise<PaymentSlipFile[]> {
  const [files] = await bucket().getFiles({ prefix: paymentSlipFolder(customerId) });
  return files.flatMap(({ metadata }): PaymentSlipFile[] => {
    const fields = (metadata.metadata ?? {}) as Record<string, string | undefined>;
    if (!fields.slipId || !fields.uploaderId || !fields.uploadedAt || !metadata.contentType || !(metadata.contentType in TYPES)) return [];
    return [{ slipId: fields.slipId, uploaderId: fields.uploaderId, fileName: fields.fileName ?? "payment-slip", size: Number(fields.size ?? 0), contentType: metadata.contentType as EvidenceType, uploadedAt: fields.uploadedAt }];
  }).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
}

export async function readPaymentSlip(customerId: string, slipId: string): Promise<Buffer> {
  try {
    return (await bucket().file(`${paymentSlipFolder(customerId)}${slipId}`).download())[0];
  } catch (error) {
    if ((error as { code?: number }).code === 404) throw notFound("Payment slip");
    throw error;
  }
}

/** Only to undo an upload whose audit entry failed. */
export const deletePaymentSlip = (customerId: string, slipId: string) => deletePortalPhoto(`${paymentSlipFolder(customerId)}${slipId}`);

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
export type StaffAvatarFile = { fileId: string; storagePath: string; fileName: string; size: number; contentType: string; uploadedAt: string; uploadedBy: string };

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
  };
}

async function deleteAvatarObject(meta: StaffAvatarFile) {
  await bucket().file(meta.storagePath).delete();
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
  const meta: StaffAvatarFile = {
    fileId,
    storagePath,
    fileName: displayName(originalName ?? "avatar", AVATAR_EXTENSIONS[detected]),
    size: bytes.length,
    contentType: detected,
    uploadedAt: nowIso(),
    uploadedBy: actor.userId,
  };
  const avatarUrl = `/api/v1/staff/${staffId}/avatar/${fileId}`;
  await bucket().file(storagePath).save(bytes, { contentType: detected, resumable: false, metadata: { metadata: { staffId, uploaderId: actor.userId } } });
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
  try {
    const [bytes] = await bucket().file(meta.storagePath).download();
    return { bytes, meta };
  } catch (error) {
    if ((error as { code?: number }).code === 404) throw notFound("Avatar");
    throw error;
  }
}

/** Removes a deleted staff avatar, retries once, and reports whether it is gone. */
export async function deleteStaffAvatarFile(profile: Record<string, unknown> | null): Promise<boolean> {
  const meta = staffAvatarFileOf(profile);
  if (!meta) return true;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await deleteAvatarObject(meta);
      return true;
    } catch (error) {
      if ((error as { code?: number }).code === 404) return true;
    }
  }
  return false;
}

/** Clears a deleted avatar reference; the object itself is best-effort cleanup. */
export async function deleteStaffAvatar(profile: Record<string, unknown> | null): Promise<void> {
  await deleteStaffAvatarFile(profile);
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
  };
}

export async function deleteSellerAvatarMeta(meta: SellerPhotoFile): Promise<void> {
  await bucket().file(meta.storagePath).delete();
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
  const meta: SellerPhotoFile = {
    fileId,
    storagePath,
    fileName: displayName(originalName ?? "profile-photo", AVATAR_EXTENSIONS[detected]),
    size: bytes.length,
    contentType: detected,
    uploadedAt: nowIso(),
    uploadedBy: actorId,
  };
  await bucket().file(storagePath).save(bytes, { contentType: detected, resumable: false, metadata: { metadata: { memberId, uploaderId: actorId } } });
  return { meta, photoUrl: `/api/v1/members/${memberId}/avatar/${fileId}` };
}

/** Streams one private seller photo after the route checked record visibility. */
export async function readSellerAvatar(profile: Record<string, unknown> | null | undefined, fileId: string) {
  const meta = sellerAvatarFileOf(profile);
  if (!meta || meta.fileId !== fileId) throw notFound("Profile photo");
  try {
    const [bytes] = await bucket().file(meta.storagePath).download();
    return { bytes, meta };
  } catch (error) {
    if ((error as { code?: number }).code === 404) throw notFound("Profile photo");
    throw error;
  }
}

/** Removes a deleted seller photo, retries once, and reports whether it is gone. */
export async function deleteSellerAvatarFile(profile: Record<string, unknown> | null | undefined): Promise<boolean> {
  const meta = sellerAvatarFileOf(profile);
  if (!meta) return true;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await deleteSellerAvatarMeta(meta);
      return true;
    } catch (error) {
      if ((error as { code?: number }).code === 404) return true;
    }
  }
  return false;
}

/** Best-effort removal of the stored object when the seller reference is cleared. */
export async function deleteSellerAvatar(profile: Record<string, unknown> | null | undefined): Promise<void> {
  await deleteSellerAvatarFile(profile);
}

// ---------------------------------------------------------------- leader payroll proofs
export const MAX_PAYROLL_EVIDENCE_BYTES = MAX_UPLOAD_BYTES;

/** Server-only binding of one payroll proof to its month, leader and uploader. The browser never sees the path. */
export type PayrollEvidenceFile = { proofId: string; month: string; memberId: string; uploaderId: string; fileName: string; size: number; contentType: EvidenceType; uploadedAt: string };

const payrollEvidencePath = (month: string, memberId: string, proofId: string) => `payroll-evidence/${month}/${memberId}/${proofId}`;

/** Reads the binding back from the object's custom metadata; null when the object lacks a complete binding. */
function payrollEvidenceOf(custom: Record<string, string | undefined> | undefined, contentType: string | undefined): PayrollEvidenceFile | null {
  const fields = custom ?? {};
  if (!fields.proofId || !fields.month || !fields.memberId || !fields.uploaderId || !contentType || !(contentType in TYPES)) return null;
  const { proofId, month, memberId, uploaderId } = fields;
  return {
    proofId, month, memberId, uploaderId, fileName: fields.fileName ?? "proof", size: Number(fields.size ?? 0),
    contentType: contentType as EvidenceType, uploadedAt: fields.uploadedAt ?? "",
  };
}

/**
 * Stores one payroll proof in the private bucket. The caller has checked staff permission and the binding
 * values. `ifGenerationMatch: 0` means an existing object is never overwritten.
 */
export async function savePayrollEvidence(actor: Actor, month: string, memberId: string, proofId: string, bytes: Buffer, originalName: string | null): Promise<PayrollEvidenceFile> {
  if (bytes.length === 0) throw invalid("The file is empty.");
  if (bytes.length > MAX_PAYROLL_EVIDENCE_BYTES) throw new ApiError(413, "file_too_large", `Attach a file of ${MAX_UPLOAD_LABEL} or less.`);
  const contentType = detectEvidenceType(bytes);
  if (!contentType) throw invalid("Attach a JPEG, PNG or PDF file.");
  const meta: PayrollEvidenceFile = {
    proofId, month, memberId, uploaderId: actor.userId, fileName: displayName(originalName, TYPES[contentType]), size: bytes.length, contentType, uploadedAt: nowIso(),
  };
  await bucket().file(payrollEvidencePath(month, memberId, proofId)).save(bytes, {
    contentType, resumable: false, preconditionOpts: { ifGenerationMatch: 0 },
    metadata: { metadata: { proofId, month, memberId, uploaderId: actor.userId, fileName: meta.fileName, size: String(meta.size), uploadedAt: meta.uploadedAt } },
  });
  return meta;
}

/** Looks up one payroll proof's binding without downloading it. Null when no such proof exists at that month and leader. */
export async function statPayrollEvidence(month: string, memberId: string, proofId: string): Promise<PayrollEvidenceFile | null> {
  try {
    const [raw] = await bucket().file(payrollEvidencePath(month, memberId, proofId)).getMetadata();
    const meta = payrollEvidenceOf(raw.metadata as Record<string, string | undefined> | undefined, raw.contentType);
    return meta && meta.proofId === proofId && meta.month === month && meta.memberId === memberId ? meta : null;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

/** Streams one payroll proof after the caller has checked permission and binding. */
export async function downloadPayrollEvidence(month: string, memberId: string, proofId: string): Promise<{ bytes: Buffer; meta: PayrollEvidenceFile }> {
  const meta = await statPayrollEvidence(month, memberId, proofId);
  if (!meta) throw notFound("Payroll proof");
  try {
    const [bytes] = await bucket().file(payrollEvidencePath(month, memberId, proofId)).download();
    return { bytes, meta };
  } catch (error) {
    if ((error as { code?: number }).code === 404) throw notFound("Payroll proof");
    throw error;
  }
}

/** Removes a payroll proof object, used only to undo an upload whose audit entry failed. */
export async function deletePayrollEvidence(month: string, memberId: string, proofId: string): Promise<void> {
  await bucket().file(payrollEvidencePath(month, memberId, proofId)).delete().catch(() => undefined);
}

// ---------------------------------------------------------------- member portal pictures
/** Stores one member picture, already re-encoded to WebP, in the private bucket. */
export async function writePortalPhoto(accessId: string, webp: Buffer): Promise<{ fileId: string; storagePath: string }> {
  const fileId = randomUUID();
  const storagePath = `portal/${accessId}/photo/${fileId}.webp`;
  await bucket().file(storagePath).save(webp, { contentType: "image/webp", resumable: false });
  return { fileId, storagePath };
}

/** Stores a member's photo of one paper receipt. It belongs to the receipt, not to the app access, so staff can still check it after a transfer. */
export async function writeReceiptPhoto(receiptId: string, webp: Buffer): Promise<string> {
  const storagePath = `portal-receipts/${receiptId}/${randomUUID()}.webp`;
  await bucket().file(storagePath).save(webp, { contentType: "image/webp", resumable: false });
  return storagePath;
}

export async function readPortalPhoto(storagePath: string): Promise<Buffer> {
  try {
    const [bytes] = await bucket().file(storagePath).download();
    return bytes;
  } catch (error) {
    if ((error as { code?: number }).code === 404) throw notFound("Picture");
    throw error;
  }
}

/** Removes one member picture, retries once, and reports whether it is gone. One left behind is logged: no record points to it any more. */
export async function deletePortalPhoto(storagePath: string | null): Promise<boolean> {
  if (!storagePath) return true;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await bucket().file(storagePath).delete();
      return true;
    } catch (error) {
      if ((error as { code?: number }).code === 404) return true;
    }
  }
  console.error("[portal] a member picture could not be deleted:", storagePath);
  return false;
}

/**
 * Removes everything stored for one app access, also a picture its row no longer names. Never throws: the caller has already
 * committed, and a failure is logged and reported.
 */
export const deletePortalFolder = (accessId: string) => deletePictures(`portal/${accessId}/`);
/** By folder, not by the saved path: a photo that arrived while the receipt was being deleted goes too. */
export const deleteReceiptFolder = (receiptId: string) => deletePictures(`portal-receipts/${receiptId}/`);

async function deletePictures(prefix: string): Promise<{ removed: number; failed: number }> {
  try {
    const [files] = await bucket().getFiles({ prefix });
    const results = await Promise.all(files.map((file) => deletePortalPhoto(file.name)));
    return { removed: results.filter(Boolean).length, failed: results.filter((done) => !done).length };
  } catch (error) {
    console.error("[portal] member pictures could not be deleted:", prefix, error instanceof Error ? error.message : "unknown error");
    return { removed: 0, failed: 1 };
  }
}
