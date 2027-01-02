// Test helpers for the LOCAL emulators only. Imported by server tests, never by app code.
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";

export const ORIGIN = "http://localhost:3000";

/**
 * The suites run against a DISPOSABLE emulator instance (npm run emulators:test, then npm run db:seed:test) on its own
 * ports, never the developer's ordinary emulators (9099, 9399, 9199). A test can then create, close and clear
 * whatever it needs without touching practice data, and a restart of the test instance gives a clean database.
 */
export const TEST_EMULATOR_HOSTS = { auth: "127.0.0.1:9296", dataconnect: "127.0.0.1:9596", storage: "127.0.0.1:9297" } as const;
const AUTH = `http://${TEST_EMULATOR_HOSTS.auth}`;
const DB = `http://${TEST_EMULATOR_HOSTS.dataconnect}/v1/projects/demo-afhomes/locations/asia-southeast1/services/afhomes`;

/** Call before any server module is imported: points the Admin SDK at the disposable test emulators. */
export function configureEmulatorEnv() {
  process.env.FIREBASE_PROJECT_ID = "demo-afhomes";
  process.env.FIREBASE_AUTH_EMULATOR_HOST = TEST_EMULATOR_HOSTS.auth;
  process.env.DATA_CONNECT_EMULATOR_HOST = TEST_EMULATOR_HOSTS.dataconnect;
  process.env.FIREBASE_STORAGE_EMULATOR_HOST = TEST_EMULATOR_HOSTS.storage;
  process.env.FIREBASE_STORAGE_BUCKET = "demo-afhomes.appspot.com";
  // Automated tests sign in without a browser, so the robot check passes. Inert outside NODE_ENV "test".
  process.env.TURNSTILE_TEST_PASS = "1";
}

async function reachable(url: string) {
  try {
    await fetch(url, { signal: AbortSignal.timeout(1500) });
    return true;
  } catch {
    return false;
  }
}
/**
 * Whether the test emulators answer. `npm run test:emulators` sets AFHOMES_REQUIRE_TEST_EMULATORS, and then a missing
 * emulator makes the suite throw instead of skipping, so a run can never pass without having run.
 */
export async function emulatorsUp() {
  const up = (await reachable(AUTH)) && (await reachable(DB));
  if (!up && process.env.AFHOMES_REQUIRE_TEST_EMULATORS === "1") {
    throw new Error("The disposable test emulators are required but not running. Start them with `npm run emulators:test` and `npm run db:seed:test`.");
  }
  return up;
}

/** The Storage emulator is only needed by the evidence tests. */
export async function storageEmulatorUp() {
  const up = await reachable(`http://${TEST_EMULATOR_HOSTS.storage}`);
  if (!up && process.env.AFHOMES_REQUIRE_TEST_EMULATORS === "1") throw new Error("The disposable test Storage emulator is required but not running.");
  return up;
}

type RouteHandler = (request: NextRequest, context: { params: Promise<Record<string, string>> }) => Promise<Response>;

/** Calls a Route Handler directly with a realistic request. A write gets a fresh Idempotency-Key unless one is given. */
export async function call(handler: RouteHandler, init: { path: string; method?: string; params?: Record<string, string>; body?: unknown; cookie?: string; memberCookie?: string; familyCookie?: string; key?: string | null; origin?: string | null }) {
  const method = init.method ?? "GET";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (init.origin !== null) headers.origin = init.origin ?? ORIGIN;
  const cookies = [init.cookie && `afhomes_session=${init.cookie}`, init.memberCookie && `afhomes_member=${init.memberCookie}`, init.familyCookie && `afhomes_family=${init.familyCookie}`].filter(Boolean);
  if (cookies.length) headers.cookie = cookies.join("; ");
  if (method !== "GET" && init.key !== null) headers["idempotency-key"] = init.key ?? randomUUID();
  const request = new NextRequest(`${ORIGIN}${init.path.startsWith("/") ? init.path : `/${init.path}`}`, { method, headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  const response = await handler(request, { params: Promise.resolve(init.params ?? {}) });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers };
}

/** Signs a sample account in through the real session route and returns its session cookie. */
export async function sessionCookieFor(sessionPost: RouteHandler, email: string, password: string): Promise<string> {
  const signIn = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const { idToken } = (await signIn.json()) as { idToken: string };
  const response = await sessionPost(
    new NextRequest(`${ORIGIN}/api/v1/session`, { method: "POST", headers: { "Content-Type": "application/json", origin: ORIGIN }, body: JSON.stringify({ idToken }) }),
    { params: Promise.resolve({}) },
  );
  const cookie = /afhomes_session=([^;]+)/.exec(response.headers.get("set-cookie") ?? "")?.[1];
  if (!cookie) throw new Error(`Sign-in for ${email} failed with ${response.status}.`);
  return cookie;
}
