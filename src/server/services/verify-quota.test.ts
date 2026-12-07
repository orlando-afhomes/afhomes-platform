// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDevIdentity } from "@/data/seed/dev-identities";
import type { Actor } from "@/server/auth/actor";

const db = vi.hoisted(() => ({ dbRead: vi.fn(), dbWrite: vi.fn() }));
vi.mock("@/server/db", () => ({ dbRead: db.dbRead, dbWrite: db.dbWrite, uniqueViolation: () => undefined }));

const { consumePublicQuota, consumeVerifySearch, updateVerifyLimit, REGISTRATION_LIMIT } = await import("./verify-quota");

const actorFor = (identityId: string): Actor => ({ identity: getDevIdentity(identityId), userId: "u1", portal: "admin", accountStatus: "active" });
const T0 = Date.parse("2026-12-02T00:00:00.000Z");

/** A tiny in-memory stand-in for the two tables the service reads. */
function fakeDatabase(settings: { maxSearches: number; resetHours: number } | null) {
  const quotas: Array<{ id: string; key: string; windowStartedAt: string; searches: number }> = [];
  db.dbRead.mockImplementation(async (query: string, variables?: { keys?: string[] }) => {
    if (query.includes("publicSecuritySettingss")) return { publicSecuritySettingss: settings ? [{ id: "s1", verifyMaxSearches: settings.maxSearches, verifyResetHours: settings.resetHours }] : [] };
    return { verifySearchQuotas: quotas.filter((row) => variables?.keys?.includes(row.key)) };
  });
  db.dbWrite.mockImplementation(async (mutation: string, variables: Record<string, unknown>) => {
    if (!mutation.includes("verifySearchQuota_")) return {};
    for (const index of [0, 1]) {
      const data = variables[`d${index}`] as Record<string, unknown> | undefined;
      if (!data) continue;
      const existing = quotas.find((row) => row.id === variables[`id${index}`]);
      if (existing) Object.assign(existing, data);
      else quotas.push(data as (typeof quotas)[number]);
    }
    return {};
  });
  return quotas;
}

describe("consumeVerifySearch", () => {
  beforeEach(() => {
    db.dbRead.mockReset();
    db.dbWrite.mockReset();
    vi.spyOn(Math, "random").mockReturnValue(0.99);
  });

  it("allows three searches, blocks the fourth, and stores only the hashed keys", async () => {
    const quotas = fakeDatabase(null);
    for (const remaining of [2, 1, 0]) expect(await consumeVerifySearch("device-hash", "ip-hash", T0)).toMatchObject({ remaining });
    await expect(consumeVerifySearch("device-hash", "ip-hash", T0 + 1000)).rejects.toMatchObject({ status: 429, code: "verify_limit_reached", fields: { resetAt: new Date(T0 + 24 * 3_600_000).toISOString() } });
    expect(quotas.map((row) => row.key).sort()).toEqual(["device-hash", "ip-hash"]);
  });

  it("follows the saved limit and gives every try back after the reset time", async () => {
    fakeDatabase({ maxSearches: 1, resetHours: 72 });
    await consumeVerifySearch("d", null, T0);
    await expect(consumeVerifySearch("d", null, T0 + 71 * 3_600_000)).rejects.toMatchObject({ status: 429 });
    expect(await consumeVerifySearch("d", null, T0 + 72 * 3_600_000)).toMatchObject({ remaining: 0 });
  });

  it("counts only the device when the internet address is unknown", async () => {
    const quotas = fakeDatabase(null);
    await consumeVerifySearch("d", null, T0);
    expect(quotas.map((row) => row.key)).toEqual(["d"]);
  });
});

describe("updateVerifyLimit", () => {
  beforeEach(() => {
    db.dbRead.mockReset();
    db.dbWrite.mockReset();
    fakeDatabase(null);
  });

  it("is for the Super Administrator only", async () => {
    await expect(updateVerifyLimit(actorFor("dev-admin"), { maxSearches: 5, resetHours: 72, reason: "Busy week" })).rejects.toMatchObject({ status: 403 });
    expect(db.dbWrite).not.toHaveBeenCalled();
  });

  it("needs a reason and an allowed value", async () => {
    const actor = actorFor("dev-super-admin");
    await expect(updateVerifyLimit(actor, { maxSearches: 5, resetHours: 72, reason: "  " })).rejects.toMatchObject({ status: 422 });
    await expect(updateVerifyLimit(actor, { maxSearches: 99, resetHours: 72, reason: "x" })).rejects.toMatchObject({ status: 422 });
    await expect(updateVerifyLimit(actor, { maxSearches: 5, resetHours: 10, reason: "x" })).rejects.toMatchObject({ status: 422 });
    expect(db.dbWrite).not.toHaveBeenCalled();
  });

  it("saves the change with its audit entry in one mutation", async () => {
    const saved = await updateVerifyLimit(actorFor("dev-super-admin"), { maxSearches: 5, resetHours: 168, reason: "Owner request" });
    expect(saved).toEqual({ maxSearches: 5, resetHours: 168 });
    const [mutation, variables] = db.dbWrite.mock.calls[0];
    expect(mutation).toContain("publicSecuritySettings_insert");
    expect(mutation).toContain("auditEvent_insert");
    expect(variables.audit0.action).toBe("VERIFY_LIMIT_CHANGED");
    expect(variables.audit0.details).toMatchObject({ previousValue: "3 tries, reset after 24 hours", newValue: "5 tries, reset after 1 week", reason: "Owner request" });
  });
});

describe("consumePublicQuota", () => {
  beforeEach(() => {
    db.dbRead.mockReset();
    db.dbWrite.mockReset();
    vi.spyOn(Math, "random").mockReturnValue(0.99);
  });

  it("stops a device after its registration limit and uses its own error code", async () => {
    fakeDatabase(null);
    for (let used = 0; used < REGISTRATION_LIMIT.maxSearches; used += 1) await consumePublicQuota("registration", "reg-device", null, T0);
    await expect(consumePublicQuota("registration", "reg-device", null, T0)).rejects.toMatchObject({ status: 429, code: "request_limit_reached" });
    // Another key (another device) and the AA search counters are unaffected.
    await expect(consumePublicQuota("registration", "other-device", null, T0)).resolves.toBeDefined();
    await expect(consumeVerifySearch("verify-device", null, T0)).resolves.toBeDefined();
  });
});
