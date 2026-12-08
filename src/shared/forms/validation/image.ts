import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/shared/lib/file-data";

/** Profile pictures: images only, 10 MB or smaller (same rule as the staff My Account picture). */
export const PROFILE_IMAGE_MAX_BYTES = MAX_UPLOAD_BYTES;

/** Checks a picked file before it is read. */
export function validateProfileImageFile(file: { type: string; size: number }): string | null {
  if (!file.type.startsWith("image/")) return "Unsupported image format.";
  if (file.size > PROFILE_IMAGE_MAX_BYTES) return `Image must be ${MAX_UPLOAD_LABEL} or smaller.`;
  return null;
}

/** True for a non-empty, correctly padded base64 body; scans characters so a large image cannot overflow the regex stack. */
function isBase64Body(body: string): boolean {
  if (body.length === 0 || body.length % 4 !== 0) return false;
  let padding = 0;
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    if (char === "=") {
      padding += 1;
      if (padding > 2) return false;
      continue;
    }
    if (padding > 0) return false;
    const code = body.charCodeAt(index);
    const isBase64 = (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || (code >= 48 && code <= 57) || code === 43 || code === 47;
    if (!isBase64) return false;
  }
  return true;
}

/** Re-checks a stored data URL at the repository boundary; the file size is the base64 body length times 3/4, minus its "=" padding. */
export function validateProfileImageDataUrl(dataUrl: string): string | null {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return "Unsupported image format.";
  const header = dataUrl.slice(0, comma);
  const body = dataUrl.slice(comma + 1);
  if (!/^data:image\/[a-z0-9.+-]+;base64$/i.test(header)) return "Unsupported image format.";
  if (!isBase64Body(body)) return "Unsupported image format.";
  const padding = body.endsWith("==") ? 2 : body.endsWith("=") ? 1 : 0;
  if (Math.floor((body.length * 3) / 4) - padding > PROFILE_IMAGE_MAX_BYTES) return `Image must be ${MAX_UPLOAD_LABEL} or smaller.`;
  return null;
}
