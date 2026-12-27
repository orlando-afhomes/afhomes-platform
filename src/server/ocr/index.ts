import "server-only";
/**
 * Salin PH ID reader (TypeScript port, tesseract.js). One call: scan(bytes, mime, { enabled }).
 * Runs in this server process: no network, no disk writes, no logging of images, text or values.
 * The result is a set of suggestions for staff to check; it is never identity verification.
 */
import * as pipeline from "./pipeline";
import type { ScanResult } from "@/modules/ocr/types";

export { ImageError, LIMIT, FORMATS } from "./image";
export { warmUp, shutdown } from "./engine";

/**
 * `enabled`: card profile flags (ph.national_id.front, ph.drivers_license.front, ph.passport).
 * `probe`: a camera frame's quick read, which skips the OSD orientation call and the boosted
 * fallback re-scan (see pipeline ScanOptions). Leave it off for a photo that is saved or uploaded.
 */
export type ScanOptions = { enabled?: Iterable<string> | null; probe?: boolean };

/** Read one ID photo (JPEG/PNG/WebP, at most 10 MiB). Throws ImageError for an unacceptable image. */
export async function scan(bytes: Uint8Array, mime: string, opts: ScanOptions = {}): Promise<ScanResult> {
  return (await pipeline.scan(bytes, mime, opts.enabled ?? null, undefined, { probe: opts.probe === true })) as unknown as ScanResult;
}
