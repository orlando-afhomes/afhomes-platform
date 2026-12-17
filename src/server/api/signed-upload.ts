import "server-only";
import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { ApiError } from "@/server/api/errors";

/** Reads the multipart signed agreement upload shared by the record, attach and replace routes. */
export async function readSignedAgreementUpload(request: NextRequest): Promise<{ bytes: Buffer; fileName: string | null; reason: string | null }> {
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError(422, "file_required", "Attach the signed agreement PDF.");
  const reason = form.get("reason");
  return {
    bytes: Buffer.from(await file.arrayBuffer()),
    fileName: file.name || null,
    reason: typeof reason === "string" ? reason : null,
  };
}

/** Replay-guard body hash: the file bytes plus any replacement reason. */
export function signedAgreementUploadHash(bytes: Buffer, reason: string | null): string {
  const hash = createHash("sha256").update(bytes);
  if (reason) hash.update(`:${reason}`);
  return hash.digest("hex");
}
