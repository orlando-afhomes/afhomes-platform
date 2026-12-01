// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { verifyTurnstile } from "./turnstile";

const TOKEN = "token-0123456789";

function answer(body: unknown, ok = true) {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok, json: async () => body })));
}

describe("verifyTurnstile", () => {
  beforeEach(() => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    vi.stubEnv("TURNSTILE_TEST_PASS", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("passes when Cloudflare says success for the same action", async () => {
    answer({ success: true, action: "verify" });
    await expect(verifyTurnstile(TOKEN, "1.2.3.4", "verify")).resolves.toBeUndefined();
  });

  it("fails closed on a failed check, a wrong action or a missing token", async () => {
    answer({ success: false });
    await expect(verifyTurnstile(TOKEN, null, "login")).rejects.toMatchObject({ status: 400, code: "robot_check_failed" });
    answer({ success: true, action: "login" });
    await expect(verifyTurnstile(TOKEN, null, "verify")).rejects.toMatchObject({ status: 400, code: "robot_check_failed" });
    await expect(verifyTurnstile(undefined, null, "verify")).rejects.toMatchObject({ status: 400, code: "robot_check_failed" });
  });

  it("answers 503 when the secret is missing or Cloudflare cannot be reached", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    await expect(verifyTurnstile(TOKEN, null, "verify")).rejects.toMatchObject({ status: 503, code: "robot_check_unavailable" });
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    await expect(verifyTurnstile(TOKEN, null, "verify")).rejects.toMatchObject({ status: 503 });
    answer({}, false);
    await expect(verifyTurnstile(TOKEN, null, "verify")).rejects.toMatchObject({ status: 503 });
  });
});
