import "server-only";
import { ApiError } from "@/server/api/errors";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import type { Actor } from "@/server/auth/actor";
import { ImageError, LIMIT, scan, shutdown } from "@/server/ocr";
import type { ScanResult } from "@/modules/ocr/types";

/** Card profiles that may prefill (owner decision 2026-12-17: all three). Every per-field safety rule still applies. */
export const OCR_PROFILES = ["ph.national_id.front", "ph.drivers_license.front", "ph.passport"] as const;

/** The customer form accepts JPEG and PNG ID photos only, up to the engine's 10 MiB limit. */
export const OCR_TYPES = ["image/jpeg", "image/png"] as const;
export const OCR_MAX_BYTES = LIMIT;

/** At most this many scans run at once on one server instance; each user gets one at a time. */
export const OCR_MAX_CONCURRENT = 2;

/** A crashed OCR worker never answers, so a read is given up after this long (Cloud Run ends the request at 300 s). */
export const OCR_TIME_LIMIT_MS = 90_000;

const running = new Set<string>();

/** The read, or a clear error once it takes too long. The workers are then dropped, and the next read starts new ones. */
async function withinTimeLimit<T>(read: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      console.error(JSON.stringify({ event: "ocr_scan_timeout", ms: OCR_TIME_LIMIT_MS }));
      // Not awaited: a worker that never started never finishes stopping either.
      void shutdown();
      reject(new ApiError(504, "scan_timeout", "Reading the ID took too long. Try again, or type the details."));
    }, OCR_TIME_LIMIT_MS);
  });
  try {
    return await Promise.race([read, limit]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * One log line per scan for tuning the reader: how the photo and the read were judged, and each
 * field's state, and whether it was a camera frame's quick probe read. It never carries a value
 * (no name, date, number, address) and no image or OCR text.
 */
export function scanDiagnostics(result: ScanResult, bytes: number, ms: number, probe = false) {
  const fields = Object.fromEntries(Object.entries(result.fields).map(([key, field]) => [key, field ? `${field.state}${field.reason ? `:${field.reason}` : ""}` : "none"]));
  return {
    event: "ocr_scan", ms, bytes, probe,
    quality: result.quality ?? [], readability: result.readability ?? null,
    mode: result.mode ?? null, profile: result.profile ? { id: result.profile.id, detected: result.profile.detected } : null,
    fallback: result.fallback ?? false, frame: result.frame ?? null, fields,
  };
}

/**
 * Reads an ID photo for the customer application form. The image stays in memory: nothing is
 * stored, and no image, text, name or number is logged. The result is suggestions only and is
 * never identity verification. Same permission as starting a customer draft.
 *
 * `probe` is the camera's quick read of a live frame: it skips the slow steps that rarely help a
 * steady, clear frame (see the reader's `probe` option). Permission, photo checks and limits are
 * exactly the same as for a full read.
 */
export async function scanIdPhoto(actor: Actor, bytes: Uint8Array, mime: string, options: { probe?: boolean } = {}): Promise<ScanResult> {
  const probe = options.probe === true;
  requireOperation(actor, "customers.draft");
  requireModuleAction(actor, "customers", "create");
  if (!(OCR_TYPES as readonly string[]).includes(mime)) throw new ApiError(415, "unsupported_image", "Use a JPEG or PNG photo of the ID.");
  if (bytes.length === 0 || bytes.length > OCR_MAX_BYTES) throw new ApiError(413, "image_too_large", "The ID photo must be smaller than 10 MB.");
  if (running.has(actor.userId)) throw new ApiError(429, "scan_in_progress", "An ID photo is already being read. Wait for it to finish.");
  if (running.size >= OCR_MAX_CONCURRENT) throw new ApiError(429, "scanner_busy", "The ID reader is busy. Try again in a few seconds.");
  running.add(actor.userId);
  try {
    const started = Date.now();
    const result = await withinTimeLimit(scan(bytes, mime, probe ? { enabled: OCR_PROFILES, probe: true } : { enabled: OCR_PROFILES }));
    console.info(JSON.stringify(scanDiagnostics(result, bytes.length, Date.now() - started, probe)));
    return result;
  } catch (error) {
    if (error instanceof ImageError) throw new ApiError(422, "unreadable_image", "This photo could not be opened. Take a new photo of the ID.");
    throw error;
  } finally {
    running.delete(actor.userId);
  }
}
