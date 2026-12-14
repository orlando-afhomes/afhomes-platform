// @vitest-environment node
// Runs against the DISPOSABLE test emulators (npm run emulators:test, then npm run db:seed:test).
// Skipped automatically when they are not running. Every row it writes uses a unique TEST- month key.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@/server/auth/actor";
import { configureEmulatorEnv, emulatorsUp } from "@/server/testing/emulator";
import type { CommissionEffects } from "./commissions";

configureEmulatorEnv();
const up = await emulatorsUp();

describe.skipIf(!up)("payroll store (emulators)", () => {
  const month = `TEST-${randomUUID().slice(0, 8)}`;
  let db: typeof import("@/server/db");
  let store: typeof import("./payroll-store");
  let actor: Actor;

  beforeAll(async () => {
    db = await import("@/server/db");
    store = await import("./payroll-store");
    const { getDevIdentity } = await import("@/data/seed/dev-identities");
    const { account } = await import("@/server/testing/sample-accounts");
    const { userAccounts } = await db.dbRead<{ userAccounts: Array<{ id: string }> }>(
      "query($email: String!) { userAccounts(where: { email: { eq: $email } }, limit: 1) { id } }",
      { email: account("sample-admin").email },
    );
    actor = { userId: userAccounts[0].id, identity: getDevIdentity("sample-admin"), portal: "admin", accountStatus: "active" };
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    await db.dbWrite(
      "mutation($m: String!, $id: String!) @transaction { payroll: leaderPayroll_deleteMany(where: { month: { eq: $m } }) audit: auditEvent_deleteMany(where: { entityId: { eq: $id } }) }",
      { m: month, id: month },
    );
  });

  const auditRows = async () => {
    const { auditEvents } = await db.dbRead<{ auditEvents: Array<{ action: string; details: { module?: string } }> }>(
      "query($id: String!) { auditEvents(where: { entityId: { eq: $id } }) { action details } }",
      { id: month },
    );
    return auditEvents;
  };

  it("inserts a new month once and rejects a duplicate insert with retry", async () => {
    await store.writePayroll(actor, month, undefined, { rows: 1 }, "save");
    const read = await store.readPayroll<{ rows: number }>(month);
    expect(read).toEqual({ version: 0, state: { rows: 1 } });

    await expect(store.writePayroll(actor, month, undefined, { rows: 2 }, "save")).rejects.toMatchObject({ status: 409, code: "retry" });
    expect((await store.readPayroll<{ rows: number }>(month))?.state).toEqual({ rows: 1 });
  });

  it("applies a compare-and-swap update only when the version matches", async () => {
    await store.writePayroll(actor, month, 0, { rows: 2 }, "save");
    expect(await store.readPayroll(month)).toMatchObject({ version: 1, state: { rows: 2 } });

    // Stale version 0 must fail and must not change the row.
    await expect(store.writePayroll(actor, month, 0, { rows: 3 }, "save")).rejects.toMatchObject({ status: 409, code: "retry" });
    expect(await store.readPayroll(month)).toMatchObject({ version: 1, state: { rows: 2 } });
  });

  it("lists the months whose figures are closed", async () => {
    const closed = await store.readClosedPayrollMonths();
    expect(Array.isArray(closed)).toBe(true);
    for (const value of closed) expect(value).toMatch(/^\d{4}-(0[1-9]|1[0-2])$/);
  });

  it("lets only one of two concurrent updates on the same version win", async () => {
    const outcomes = await Promise.allSettled([
      store.writePayroll(actor, month, 1, { rows: 10 }, "approve"),
      store.writePayroll(actor, month, 1, { rows: 20 }, "approve"),
    ]);
    expect(outcomes.map((o) => o.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await store.readPayroll(month)).toMatchObject({ version: 2 });
  });

  it("writes exactly one audit row per successful change and none for a rejected one", async () => {
    const before = (await auditRows()).length;
    await expect(store.writePayroll(actor, month, 0, { rows: 99 }, "save")).rejects.toMatchObject({ code: "retry" });
    expect((await auditRows()).length).toBe(before);

    await store.writePayroll(actor, month, 2, { rows: 30 }, "close-month", "rel-1");
    const rows = await auditRows();
    expect(rows.length).toBe(before + 1);
    expect(rows.map((row) => row.action)).toContain("LEADER_PAYROLL_CLOSE_MONTH");
    expect(rows.find((row) => row.action === "LEADER_PAYROLL_CLOSE_MONTH")?.details).toMatchObject({ module: "commissions", relatedId: "rel-1" });
  });

  it("commits extra effects and their audit with the snapshot, or neither", async () => {
    const effects: CommissionEffects = {
      definitions: ["$fxTag: String!"],
      fields: [],
      variables: { fxTag: "effect" },
      audits: [{ action: "LEADER_PAYROLL_EFFECT_TEST", entityType: "leader_payroll", entityId: month, details: { module: "commissions" } }],
    };
    const before = (await auditRows()).length;
    await store.writePayroll(actor, month, 3, { rows: 40 }, "save", undefined, effects);
    const rows = await auditRows();
    expect(rows.length).toBe(before + 2);
    expect(rows.map((row) => row.action)).toEqual(expect.arrayContaining(["LEADER_PAYROLL_SAVE", "LEADER_PAYROLL_EFFECT_TEST"]));

    // A stale snapshot with effects must roll the effect audit back too.
    const staleEffects: CommissionEffects = { ...effects, audits: [{ ...effects.audits[0], action: "LEADER_PAYROLL_EFFECT_STALE" }] };
    await expect(store.writePayroll(actor, month, 0, { rows: 50 }, "save", undefined, staleEffects)).rejects.toMatchObject({ code: "retry" });
    expect((await auditRows()).map((row) => row.action)).not.toContain("LEADER_PAYROLL_EFFECT_STALE");
  });

  it("reads a missing month lock as null", async () => {
    expect(await store.readPayrollMonthLock(month)).toBeNull();
  });
});
