import "server-only";
import { ApiError } from "@/server/api/errors";
import { notFound } from "@/server/services/common";

const STAGING_PROJECT = "afhomes-staging";

export function supabaseReceiptFile(path: string) {
  const bucket = "afhomes-staging-receipts";
  if (process.env.SUPABASE_RECEIPT_BUCKET !== bucket) throw storageUnavailable("receipt");
  return supabaseFile(bucket, path, "receipt");
}

export function supabaseAvatarFile(path: string) {
  return supabaseFile("afhomes-staging-avatars", path, "avatar");
}

export function supabaseCustomerIdFile(path: string) {
  return supabaseFile("afhomes-staging-customer-ids", path, "identity");
}

function storageUnavailable(kind: "receipt" | "avatar" | "identity") {
  if (kind === "receipt") return new ApiError(503, "receipt_storage_unavailable", "Receipt storage is unavailable. Try again later.");
  if (kind === "avatar") return new ApiError(503, "avatar_storage_unavailable", "Profile photo storage is unavailable. Try again later or save without a new photo.");
  return new ApiError(503, "identity_storage_unavailable", "ID image storage is unavailable. Try again later or save without a new image.");
}

/** The server owns the credential and never redirects the browser to Supabase. */
function supabaseFile(bucket: string, path: string, kind: "receipt" | "avatar" | "identity") {
  const { FIREBASE_PROJECT_ID, FIREBASE_AUTH_EMULATOR_HOST, DATA_CONNECT_EMULATOR_HOST,
    FIREBASE_STORAGE_EMULATOR_HOST, SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
  const unavailable = () => storageUnavailable(kind);
  if (FIREBASE_PROJECT_ID !== STAGING_PROJECT || FIREBASE_AUTH_EMULATOR_HOST || DATA_CONNECT_EMULATOR_HOST
    || FIREBASE_STORAGE_EMULATOR_HOST || !SUPABASE_URL || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(SUPABASE_URL)
    || !SUPABASE_SECRET_KEY?.startsWith("sb_secret_")) {
    throw unavailable();
  }
  const base = new URL("/storage/v1/object", SUPABASE_URL).href;
  const object = `${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;

  async function request(resource: string, init: RequestInit) {
    const headers = new Headers(init.headers);
    headers.set("apikey", SUPABASE_SECRET_KEY!);
    const response = await fetch(`${base}/${resource}`, {
      ...init, headers, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15_000),
    }).catch(() => { throw unavailable(); });
    if (init.method === "GET") {
      const missing = kind === "receipt" ? "Receipt file" : kind === "avatar" ? "Avatar" : "Identity image";
      if (response.status === 404) throw notFound(missing);
      if (kind !== "receipt" && response.status === 400) {
        const body = await response.json().catch(() => null);
        if (body?.statusCode === "404" && body?.error === "not_found") throw notFound(missing);
      }
    }
    if (!response.ok && !(response.status === 404 && init.method === "DELETE")) throw unavailable();
    return response;
  }

  return {
    async save(bytes: Buffer, contentType: string) {
      await request(object, { method: "POST", headers: { "Content-Type": contentType }, body: new Uint8Array(bytes) });
    },
    async download() {
      const response = await request(`authenticated/${object}`, { method: "GET" });
      return Buffer.from(await response.arrayBuffer().catch(() => { throw unavailable(); }));
    },
    async delete() {
      await request(bucket, {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: [path] }),
      });
    },
  };
}
