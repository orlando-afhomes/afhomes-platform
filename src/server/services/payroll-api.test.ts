// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { call, configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const path = "/api/v1/commissions/payroll-settings";

// Only use the disposable emulator and this test's newly created seller; do not change global terms.
describe.skipIf(!up)("payroll settings API", () => {
  const memberId = randomUUID().replaceAll("-", "");
  let db: typeof import("@/server/db");
  let route: typeof import("@/app/api/v1/commissions/payroll-settings/route");
  let admin: string;
  let finance: string;
  const input = { kind: "profile", memberId, version: 0, reason: "Test service terms", appointmentDate: "2026-09-01", engagementEndDate: null, suspensionPeriods: [], overrides: { ba: 0, pa: null, pbRateBp: 200 } };

  beforeAll(async () => {
    db = await import("@/server/db");
    route = await import("@/app/api/v1/commissions/payroll-settings/route");
    const { POST } = await import("@/app/api/v1/session/route");
    const { account } = await import("@/server/testing/sample-accounts");
    const signIn = (id: string) => sessionCookieFor(POST, account(id).email, account(id).password);
    [admin, finance] = await Promise.all([signIn("sample-admin"), signIn("sample-finance")]);
    await db.dbWrite("mutation($d: Member_Data!) { member_insert(data: $d) }", { d: { id: memberId, displayName: "Payroll API test leader", designation: "SM", branchId: "branch-a", status: "active" } });
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    await db.dbWrite("mutation($m: UUID!, $id: String!) @transaction { profile: payrollProfile_deleteMany(where: { memberId: { eq: $m } }) member: member_delete(id: $m) audit: auditEvent_deleteMany(where: { entityId: { eq: $id } }) }", { m: memberId, id: memberId });
  });

  it("rejects Finance and unexpected totals through the API", async () => {
    expect((await call(route.GET, { path, cookie: finance })).status).toBe(403);
    expect((await call(route.POST, { path, method: "POST", body: input, cookie: finance })).status).toBe(403);
    expect((await call(route.POST, { path, method: "POST", body: { ...input, totalCentavos: 500 }, cookie: admin })).status).toBe(422);
  });

  it("persists versioned settings, replays duplicates, and audits only winning writes", async () => {
    const put = (body: typeof input, key?: string) => call(route.POST, { path, method: "POST", cookie: admin, body, key });
    const key = randomUUID();
    expect(await put(input, key)).toMatchObject({ status: 200, body: { profile: { memberId, version: 1, overrides: { ba: 0 } } } });
    const duplicate = await put(input, key);
    expect(duplicate.status).toBe(200);
    expect(duplicate.headers.get("idempotent-replay")).toBe("true");
    expect((await put(input)).status).toBe(409);

    const outcomes = await Promise.all([
      put({ ...input, version: 1, appointmentDate: "2026-09-02" }),
      put({ ...input, version: 1, appointmentDate: "2026-09-03" }),
    ]);
    expect(outcomes.map((result) => result.status).sort()).toEqual([200, 409]);
    const read = await call(route.GET, { path, cookie: admin });
    expect(read.status).toBe(200);
    expect(read.body.profiles).toContainEqual(outcomes.find((result) => result.status === 200)?.body.profile);
    const { auditEvents } = await db.dbRead<{ auditEvents: unknown[] }>("query($id: String!) { auditEvents(where: { entityId: { eq: $id }, action: { eq: \"PAYROLL_PROFILE_SAVED\" } }) { id } }", { id: memberId });
    expect(auditEvents).toHaveLength(2);
  }, 30_000);
});
