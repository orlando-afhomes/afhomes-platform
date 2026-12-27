// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { appCodeHash, newAppCode, newSalt, newSessionToken, pinHash, sameHash, sessionTokenHash } from "./portal-secret";

afterEach(() => vi.unstubAllEnvs());

describe("member portal secrets", () => {
  it("fails closed in production when the secret is missing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MEMBER_PORTAL_SECRET", "");
    expect(() => appCodeHash("a", "12345678")).toThrow(expect.objectContaining({ status: 503 }));
    await expect(pinHash("407182", newSalt())).rejects.toMatchObject({ status: 503 });
  });

  it("hashes a PIN with its salt and the secret", async () => {
    const salt = newSalt();
    const hash = await pinHash("407182", salt);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(sameHash(hash, await pinHash("407182", salt))).toBe(true);
    expect(sameHash(hash, await pinHash("407183", salt))).toBe(false);
    expect(sameHash(hash, await pinHash("407182", newSalt()))).toBe(false);
    vi.stubEnv("MEMBER_PORTAL_SECRET", "another-secret");
    expect(sameHash(hash, await pinHash("407182", salt))).toBe(false);
  });

  it("binds a code to its own access row", () => {
    expect(appCodeHash("a", "12345678")).not.toBe(appCodeHash("b", "12345678"));
    expect(sameHash("", "")).toBe(false);
  });

  it("makes 8-digit codes and long random tokens", () => {
    for (let index = 0; index < 50; index += 1) expect(newAppCode()).toMatch(/^\d{8}$/);
    const token = newSessionToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(sessionTokenHash(token)).toMatch(/^[0-9a-f]{64}$/);
  });
});
