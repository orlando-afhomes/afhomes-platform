import "server-only";
import { ApiError } from "@/server/api/errors";
import { notFound } from "@/server/services/common";

const STAGING_PROJECT = "afhomes-staging";
const STAGING_BUCKET = "afhomes-staging-receipts";

function unavailable() {
  return new ApiError(503, "receipt_storage_unavailable", "Receipt storage is unavailable. Try again later.");
}

/** The server owns the credential and never redirects the browser to Supabase. */
export function supabaseReceiptFile(path: string) {
  const { FIREBASE_PROJECT_ID, FIREBASE_AUTH_EMULATOR_HOST, DATA_CONNECT_EMULATOR_HOST,
    FIREBASE_STORAGE_EMULATOR_HOST, SUPABASE_URL, SUPABASE_RECEIPT_BUCKET, SUPABASE_SECRET_KEY } = process.env;
  if (FIREBASE_PROJECT_ID !== STAGING_PROJECT || FIREBASE_AUTH_EMULATOR_HOST || DATA_CONNECT_EMULATOR_HOST
    || FIREBASE_STORAGE_EMULATOR_HOST || !SUPABASE_URL || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(SUPABASE_URL)
    || SUPABASE_RECEIPT_BUCKET !== STAGING_BUCKET || !SUPABASE_SECRET_KEY?.startsWith("sb_secret_")) {
    throw unavailable();
  }
  const base = new URL("/storage/v1/object", SUPABASE_URL).href;
  const object = `${STAGING_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`;

  async function request(resource: string, init: RequestInit) {
    const headers = new Headers(init.headers);
    headers.set("apikey", SUPABASE_SECRET_KEY!);
    const response = await fetch(`${base}/${resource}`, {
      ...init, headers, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15_000),
    }).catch(() => { throw unavailable(); });
    if (response.status === 404 && init.method === "GET") throw notFound("Receipt file");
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
      await request(STAGING_BUCKET, {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: [path] }),
      });
    },
  };
}
