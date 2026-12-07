import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { ApiError } from "@/server/api/errors";

export const VERIFY_DEVICE_COOKIE = "afhomes_verify_device";
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

/** The caller's internet address: the first forwarded entry (the host overwrites it), then x-real-ip. */
export function clientIp(request: NextRequest): string | null {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || null;
}

/** The device tag from the cookie, or a new one that the response must set. */
export function deviceTag(request: NextRequest): { id: string; isNew: boolean } {
  const existing = request.cookies.get(VERIFY_DEVICE_COOKIE)?.value;
  return existing && /^[0-9a-f-]{36}$/.test(existing) ? { id: existing, isNew: false } : { id: randomUUID(), isNew: true };
}

export function setDeviceCookie(response: NextResponse, id: string): void {
  response.cookies.set(VERIFY_DEVICE_COOKIE, id, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: ONE_YEAR_SECONDS });
}

/** One-way key for a device tag or internet address, so the database never holds the raw value. */
export function quotaKey(kind: "d" | "i", value: string, scope = ""): string {
  const secret = process.env.VERIFY_QUOTA_SECRET?.trim() || (process.env.NODE_ENV === "production" ? "" : "local-development-quota-secret");
  if (!secret) throw new ApiError(503, "verify_unavailable", "Verification is not available right now. Try again later.");
  return createHmac("sha256", secret).update(`${scope}${kind}:${value}`).digest("hex");
}
