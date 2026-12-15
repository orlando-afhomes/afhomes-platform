import "server-only";

export function vipPdfResponse(result: { bytes: Uint8Array; revision: string; label: string }): Response {
  return new Response(Uint8Array.from(result.bytes), { headers: {
    "Content-Type": "application/pdf", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    "X-Document-Revision": encodeURIComponent(result.revision), "X-Document-Label": result.label,
  } });
}
