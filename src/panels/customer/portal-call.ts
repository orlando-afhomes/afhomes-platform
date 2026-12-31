export type PortalFailure = "offline" | "refused" | "weak" | "busy" | "robot" | "failed";
export type PortalReply<T> = { ok: true; data: T } | { ok: false; reason: PortalFailure; code?: string; fields?: Record<string, string> };

const REASONS: Record<number, PortalFailure> = { 401: "refused", 422: "weak", 429: "busy" };

/**
 * One call to the member API. It never throws and never repeats the server's English message: the screen picks the
 * member's own words. The staff client is not used, because its 401 handling belongs to the staff session.
 */
export async function portalCall<T = { ok: true }>(path: string, init: { method?: "POST" | "DELETE"; json?: unknown; file?: Blob } = {}): Promise<PortalReply<T>> {
  try {
    const response = await fetch(`/api/v1/portal/${path}`, {
      method: init.method ?? "POST",
      headers: init.file ? { "Content-Type": init.file.type } : init.json === undefined ? undefined : { "Content-Type": "application/json" },
      body: init.file ?? (init.json === undefined ? undefined : JSON.stringify(init.json)),
      cache: "no-store",
    });
    const body = (await response.json().catch(() => null)) as (T & { error?: { code?: string; fields?: Record<string, string> } }) | null;
    if (response.ok && body) return { ok: true, data: body };
    if (body?.error?.code?.startsWith("robot_check")) return { ok: false, reason: "robot" };
    // Two other pictures are being saved. Trying again works, so this is not "too many tries".
    if (body?.error?.code === "photo_busy") return { ok: false, reason: "failed" };
    return { ok: false, reason: REASONS[response.status] ?? "failed", code: body?.error?.code, fields: body?.error?.fields };
  } catch {
    return { ok: false, reason: "offline" };
  }
}

/** A full page load, so one member's pages never stay in memory for the next person on this phone. */
export function openPage(path: string) {
  window.location.assign(path);
}
