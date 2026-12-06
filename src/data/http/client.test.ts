// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { ApiRequestError, apiFetch, SESSION_EXPIRED_EVENT } from "./client";

afterEach(() => vi.unstubAllGlobals());

it("announces a 401 so the session provider can clear protected data and sign the person out", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ error: { code: "unauthenticated", message: "Sign in to continue." } }), { status: 401, headers: { "Content-Type": "application/json" } })),
  );
  const listener = vi.fn();
  window.addEventListener(SESSION_EXPIRED_EVENT, listener);
  await expect(apiFetch("/contracts")).rejects.toBeInstanceOf(ApiRequestError);
  expect(listener).toHaveBeenCalledTimes(1);
  window.removeEventListener(SESSION_EXPIRED_EVENT, listener);
});

it("turns a non-JSON error page into an ApiRequestError with the real status", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>Bad gateway</html>", { status: 502 })));
  await expect(apiFetch("/contracts")).rejects.toMatchObject({ name: "ApiRequestError", status: 502, code: "request_failed" });
});

it("refuses an unreadable body on a successful status", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("not json", { status: 200 })));
  await expect(apiFetch("/contracts")).rejects.toMatchObject({ name: "ApiRequestError", status: 200, code: "invalid_response" });
});

it("still returns the parsed body for a normal reply and null for an empty one", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })));
  await expect(apiFetch("/contracts")).resolves.toEqual({ ok: true });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
  await expect(apiFetch("/contracts")).resolves.toBeNull();
});
