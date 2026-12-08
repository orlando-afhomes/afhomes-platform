/**
 * Shared upload limit and data-URL reader. MAX_UPLOAD_BYTES is the one cap for
 * photo and file uploads; next.config.ts keeps the proxy body limit above it.
 */

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_UPLOAD_LABEL = "10 MB";

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the selected file."));
    reader.readAsDataURL(file);
  });
}

/** True when the stored data URL is an image the in-app viewer can render. */
export function isImageDataUrl(value: string | null | undefined): value is string {
  return typeof value === "string" && value.startsWith("data:image/");
}

/** True when the stored data URL is a PDF that opens in a new tab. */
export function isPdfDataUrl(value: string | null | undefined): value is string {
  return typeof value === "string" && value.startsWith("data:application/pdf");
}
