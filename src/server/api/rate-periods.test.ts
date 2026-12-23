// @vitest-environment node
// Rate period API: validation, permissions, audit, overlap, gaps, expired lock and removal.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { call, configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

describe.skipIf(!up)("commission rate period API (emulators)", () => {
  let session: typeof import("@/app/api/v1/session/route");
  let createRoute: typeof import("@/app/api/v1/commissions/rate-periods/route");
  let editRoute: typeof import("@/app/api/v1/commissions/rate-periods/[id]/edit/route");
  let removeRoute: typeof import("@/app/api/v1/commissions/rate-periods/[id]/remove/route");
  let ratesRoute: typeof import("@/app/api/v1/commissions/rates/route");
  let removeRateRoute: typeof import("@/app/api/v1/commissions/rates/remove/route");
  let db: typeof import("@/server/db");
  const cookies: Record<string, string> = {};
  const cleanupPeriodIds: string[] = [];
  const cleanupAuditIds: string[] = [];

  const adminCall = (handler: Parameters<typeof call>[0], init: Parameters<typeof call>[1]) =>
    call(handler, { ...init, cookie: cookies["sample-admin"] });

  const directory = async () => {
    const response = await adminCall(ratesRoute.GET as never, { path: "/api/v1/commissions/rates" });
    expect(response.status).toBe(200);
    return response.body as { periods: Json[]; rates: Json[] };
  };

  beforeAll(async () => {
    session = await import("@/app/api/v1/session/route");
    createRoute = await import("@/app/api/v1/commissions/rate-periods/route");
    editRoute = await import("@/app/api/v1/commissions/rate-periods/[id]/edit/route");
    removeRoute = await import("@/app/api/v1/commissions/rate-periods/[id]/remove/route");
    ratesRoute = await import("@/app/api/v1/commissions/rates/route");
    removeRateRoute = await import("@/app/api/v1/commissions/rates/remove/route");
    db = await import("@/server/db");
    for (const identity of ["sample-admin", "sample-clerk"]) {
      cookies[identity] = await sessionCookieFor(session.POST, account(identity).email, account(identity).password);
    }
  }, 90_000);

  afterAll(async () => {
    if (!db) return;
    for (const id of cleanupPeriodIds) await db.dbWrite(`mutation($id: UUID!) { commissionRatePeriod_delete(id: $id) }`, { id }).catch(() => undefined);
    for (const id of cleanupAuditIds) await db.dbWrite(`mutation($id: String!) { auditEvent_deleteMany(where: { entityId: { eq: $id } }) }`, { id }).catch(() => undefined);
  });

  it("saves and removes a DSC and DRI pair together, or not at all", async () => {
    const editPair = await import("@/app/api/v1/commissions/rate-periods/pair/edit/route");
    const removePair = await import("@/app/api/v1/commissions/rate-periods/pair/remove/route");
    const post = (handler: unknown, path: string, body: unknown) =>
      adminCall(handler as never, { path: `/api/v1/commissions/rate-periods${path}`, method: "POST", body });
    // The seeded pair is open-ended, so end it through the pair save to make room for a later period; restored below.
    const seeded = (await directory()).periods.filter((item) => item.product === "IGP" && item.designation === "SM" && item.effectiveUntil === null);
    expect(seeded).toHaveLength(2);
    const saveSeeded = async (effectiveUntil: string | null, versionStep: number) => {
      const response = await post(editPair.POST, "/pair/edit", {
        periods: seeded.map(({ id, version, rateBp }) => ({ id, version: version + versionStep, rateBp })), effectiveFrom: seeded[0].effectiveFrom, effectiveUntil,
      });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
    };
    await saveSeeded("2096-12-31", 0);
    cleanupAuditIds.push(...seeded.map((item) => item.id));
    const made: Json[] = [];
    for (const role of ["DSC", "DRI"]) {
      const response = await post(createRoute.POST, "", { product: "IGP", designation: "SM", role, rateBp: 400, effectiveFrom: "2097-01-01", effectiveUntil: "2097-12-31" });
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      const created = response.body?.period as Json;
      made.push(created);
      cleanupPeriodIds.push(created.id);
      cleanupAuditIds.push(created.id);
    }
    const saved = async () => (await directory()).periods.filter((item) => made.some((period) => period.id === item.id));
    const refs = made.map(({ id, version }) => ({ id, version }));

    // A stale second version must leave the first period untouched too.
    const stale = await post(editPair.POST, "/pair/edit", {
      periods: [{ ...refs[0], rateBp: 700 }, { id: refs[1].id, version: 9, rateBp: 700 }], effectiveFrom: "2097-01-01", effectiveUntil: null,
    });
    expect(stale.status).toBe(409);
    expect((await saved()).map((item) => item.rateBp)).toEqual([400, 400]);

    const edited = await post(editPair.POST, "/pair/edit", {
      periods: [{ ...refs[0], rateBp: 700 }, { ...refs[1], rateBp: 300 }], effectiveFrom: "2097-02-01", effectiveUntil: null,
    });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    expect((await saved()).map((item) => [item.role, item.rateBp, item.effectiveFrom, item.effectiveUntil]).sort())
      .toEqual([["DRI", 300, "2097-02-01", null], ["DSC", 700, "2097-02-01", null]]);

    const removed = await post(removePair.POST, "/pair/remove", { periods: (await saved()).map(({ id, version }) => ({ id, version })) });
    expect(removed.status, JSON.stringify(removed.body)).toBe(200);
    expect(await saved()).toEqual([]);
    await saveSeeded(null, 1);
  }, 60_000);

  it("validates, audits and protects rate period changes over HTTP", async () => {
    const before = await directory();
    const sample = before.periods.find((item) => item.product === "VIP" && item.designation === "OST" && item.role === "DSC" && item.effectiveUntil === null);
    if (!sample) throw new Error("Sample VIP OST DSC rate period is missing.");

    const narrowedResponse = await adminCall(editRoute.POST as never, {
      path: `/api/v1/commissions/rate-periods/${sample.id}/edit`, method: "POST", params: { id: sample.id },
      body: {
        product: sample.product, designation: sample.designation, role: sample.role, rateBp: sample.rateBp,
        effectiveFrom: sample.effectiveFrom, effectiveUntil: "2096-12-31", version: sample.version, reason: "API test narrow",
      },
    });
    expect(narrowedResponse.status, JSON.stringify(narrowedResponse.body)).toBe(200);
    try {
      // Clerk cannot view or change the schedule.
      expect((await call(ratesRoute.GET as never, { path: "/api/v1/commissions/rates", cookie: cookies["sample-clerk"] })).status).toBe(403);
      const forbiddenCreate = await call(createRoute.POST as never, {
        path: "/api/v1/commissions/rate-periods", method: "POST", cookie: cookies["sample-clerk"],
        body: { product: "VIP", designation: "OST", role: "DSC", rateBp: 800, effectiveFrom: "2097-01-01", effectiveUntil: null },
      });
      expect(forbiddenCreate.status).toBe(403);

      // Schema validation refuses a rate above 100% before any write.
      const invalid = await adminCall(createRoute.POST as never, {
        path: "/api/v1/commissions/rate-periods", method: "POST",
        body: { product: "VIP", designation: "OST", role: "DSC", rateBp: 10_001, effectiveFrom: "2097-01-01", effectiveUntil: null },
      });
      expect(invalid.status).toBe(422);
      expect(invalid.body?.error.code).toBe("validation_failed");

      // A gap after the narrowed sample is allowed; the period saves and appears in the directory.
      const createdResponse = await adminCall(createRoute.POST as never, {
        path: "/api/v1/commissions/rate-periods", method: "POST",
        body: {
          product: "VIP", designation: "OST", role: "DSC", rateBp: 650,
          effectiveFrom: "2097-02-01", effectiveUntil: "2097-12-31", reason: "API test create",
        },
      });
      expect(createdResponse.status, JSON.stringify(createdResponse.body)).toBe(201);
      const created = createdResponse.body.period as Json;
      cleanupPeriodIds.push(created.id as string);
      cleanupAuditIds.push(created.id as string);
      expect(created).toMatchObject({ rateBp: 650, effectiveFrom: "2097-02-01", effectiveUntil: "2097-12-31", version: 1 });
      expect((await directory()).periods.some((item) => item.id === created.id)).toBe(true);

      // Overlap is refused with 409 and does not create another period or audit row.
      const overlap = await adminCall(createRoute.POST as never, {
        path: "/api/v1/commissions/rate-periods", method: "POST",
        body: { product: "VIP", designation: "OST", role: "DSC", rateBp: 700, effectiveFrom: "2097-06-01", effectiveUntil: null },
      });
      expect(overlap.status).toBe(409);
      expect(overlap.body?.error.code).toBe("rate_period_overlap");
      expect((await directory()).periods.filter((item) => item.product === "VIP" && item.designation === "OST" && item.role === "DSC" && item.effectiveFrom === "2097-06-01")).toHaveLength(0);

      // Edit updates the version and writes old -> new audit values.
      const editedResponse = await adminCall(editRoute.POST as never, {
        path: `/api/v1/commissions/rate-periods/${created.id}/edit`, method: "POST", params: { id: created.id },
        body: {
          product: "VIP", designation: "OST", role: "DSC", rateBp: 675,
          effectiveFrom: "2097-02-01", effectiveUntil: "2097-12-31", version: 1, reason: "API test edit",
        },
      });
      expect(editedResponse.status, JSON.stringify(editedResponse.body)).toBe(200);
      expect(editedResponse.body.period).toMatchObject({ rateBp: 675, version: 2 });

      // A stale version is refused and does not change the saved row.
      const stale = await adminCall(editRoute.POST as never, {
        path: `/api/v1/commissions/rate-periods/${created.id}/edit`, method: "POST", params: { id: created.id },
        body: {
          product: "VIP", designation: "OST", role: "DSC", rateBp: 700,
          effectiveFrom: "2097-02-01", effectiveUntil: "2097-12-31", version: 1, reason: "API test stale",
        },
      });
      expect(stale.status).toBe(409);
      expect(stale.body?.error.code).toBe("rate_period_changed");
      expect((await directory()).periods.find((item) => item.id === created.id)).toMatchObject({ rateBp: 675, version: 2 });

      // Remove succeeds with a reason and deletes the row.
      const removed = await adminCall(removeRoute.POST as never, {
        path: `/api/v1/commissions/rate-periods/${created.id}/remove`, method: "POST", params: { id: created.id },
        body: { version: 2, reason: "API test remove" },
      });
      expect(removed.status, JSON.stringify(removed.body)).toBe(200);
      cleanupPeriodIds.splice(cleanupPeriodIds.indexOf(created.id), 1);
      expect((await directory()).periods.some((item) => item.id === created.id)).toBe(false);

      const audit = await db.dbRead<{ auditEvents: Array<{ action: string; actor: { id: string } | null; details: Record<string, unknown> | null }> }>(
        `query($id: String!) { auditEvents(where: { entityId: { eq: $id } }) { action actor { id } details } }`,
        { id: created.id },
      );
      expect(audit.auditEvents.map((event) => event.action).sort()).toEqual([
        "COMMISSION_RATE_PERIOD_CREATED", "COMMISSION_RATE_PERIOD_REMOVED", "COMMISSION_RATE_PERIOD_UPDATED",
      ]);
      const createdAudit = audit.auditEvents.find((event) => event.action === "COMMISSION_RATE_PERIOD_CREATED");
      expect(createdAudit?.actor?.id).toBeTruthy();
      expect(createdAudit?.details).toMatchObject({
        module: "commissions",
        newValue: "VIP OST DSC: 650bp, 2097-02-01 to 2097-12-31",
        reason: "API test create",
      });
      expect(audit.auditEvents.find((event) => event.action === "COMMISSION_RATE_PERIOD_UPDATED")?.details).toMatchObject({
        previousValue: "VIP OST DSC: 650bp, 2097-02-01 to 2097-12-31",
        newValue: "VIP OST DSC: 675bp, 2097-02-01 to 2097-12-31",
        reason: "API test edit",
      });
      expect(audit.auditEvents.find((event) => event.action === "COMMISSION_RATE_PERIOD_REMOVED")?.details).toMatchObject({
        previousValue: "VIP OST DSC: 675bp, 2097-02-01 to 2097-12-31",
        reason: "API test remove",
      });

      // Expired periods are read-only through the API too.
      const expiredResponse = await adminCall(createRoute.POST as never, {
        path: "/api/v1/commissions/rate-periods", method: "POST",
        body: {
          product: "IGP", designation: "OST", role: "DSC", rateBp: 250,
          effectiveFrom: "2001-01-01", effectiveUntil: "2001-12-31", reason: "API test expired",
        },
      });
      expect(expiredResponse.status, JSON.stringify(expiredResponse.body)).toBe(201);
      const expired = expiredResponse.body.period as Json;
      cleanupPeriodIds.push(expired.id as string);
      cleanupAuditIds.push(expired.id as string);
      const expiredEdit = await adminCall(editRoute.POST as never, {
        path: `/api/v1/commissions/rate-periods/${expired.id}/edit`, method: "POST", params: { id: expired.id },
        body: {
          product: "IGP", designation: "OST", role: "DSC", rateBp: 300,
          effectiveFrom: "2001-01-01", effectiveUntil: "2001-12-31", version: 1, reason: "Should be refused",
        },
      });
      expect(expiredEdit.status).toBe(409);
      expect(expiredEdit.body?.error.code).toBe("rate_period_expired");
      const expiredRemove = await adminCall(removeRoute.POST as never, {
        path: `/api/v1/commissions/rate-periods/${expired.id}/remove`, method: "POST", params: { id: expired.id },
        body: { version: 1, reason: "Should be refused" },
      });
      expect(expiredRemove.status).toBe(409);
      expect(expiredRemove.body?.error.code).toBe("rate_period_expired");
    } finally {
      // The narrowed sample is expired and locked by design; reopen the disposable fixture directly.
      await db.dbWrite(`mutation($id: UUID!) { commissionRatePeriod_updateMany(where: { id: { eq: $id } }, data: { effectiveUntil: null }) }`, { id: sample.id }).catch(() => undefined);
      expect((await directory()).periods.find((item) => item.id === sample.id)?.effectiveUntil).toBeNull();
    }
  });

  it("removes a seller override over HTTP with audit and refuses non-admin", async () => {
    const memberName = `Rate API Test ${Date.now()}`;
    let targetId: string | null = null;
    try {
      await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, {
        d: { displayName: memberName, designation: "OST", branchId: "branch-a", status: "active" },
      });
      const inserted = await db.dbRead<{ members: Array<{ id: string }> }>(
        `query($name: String!) { members(where: { displayName: { eq: $name } }) { id } }`,
        { name: memberName },
      );
      targetId = inserted.members[0]?.id ?? null;
      if (!targetId) throw new Error("Could not read the test member after insert.");
      const input = { memberId: targetId, product: "IGP", role: "DRI" };
      const forbidden = await call(removeRateRoute.POST as never, {
        path: "/api/v1/commissions/rates/remove", method: "POST", cookie: cookies["sample-clerk"], body: input,
      });
      expect(forbidden.status).toBe(403);

      const saved = await adminCall(ratesRoute.POST as never, {
        path: "/api/v1/commissions/rates", method: "POST", body: { ...input, rateBp: 333, reason: "API override setup" },
      });
      expect(saved.status, JSON.stringify(saved.body)).toBe(201);
      expect((await directory()).rates).toContainEqual(expect.objectContaining({ ...input, rateBp: 333 }));

      const removed = await adminCall(removeRateRoute.POST as never, {
        path: "/api/v1/commissions/rates/remove", method: "POST", body: { ...input, reason: "API override removal" },
      });
      expect(removed.status, JSON.stringify(removed.body)).toBe(201);
      expect((await directory()).rates.some((item) => item.memberId === targetId && item.product === "IGP" && item.role === "DRI")).toBe(false);

      const audit = await db.dbRead<{ auditEvents: Array<{ action: string; details: Record<string, unknown> | null }> }>(
        `query($id: String!) { auditEvents(where: { entityId: { eq: $id }, action: { in: ["COMMISSION_RATE_SET", "COMMISSION_RATE_REMOVED"] } }) { action details } }`,
        { id: targetId },
      );
      const removedAudit = audit.auditEvents.find((event) => event.action === "COMMISSION_RATE_REMOVED" && event.details?.reason === "API override removal");
      expect(removedAudit?.details).toMatchObject({
        module: "commissions",
        previousValue: "IGP DRI: 333bp",
        newValue: "removed; follows the position schedule",
        reason: "API override removal",
      });
    } finally {
      if (targetId) {
        await db.dbWrite(`mutation($m: UUID!) { commissionRateSetting_deleteMany(where: { member: { id: { eq: $m } } }) }`, { m: targetId }).catch(() => undefined);
        await db.dbWrite(`mutation($id: String!) { auditEvent_deleteMany(where: { entityId: { eq: $id } }) }`, { id: targetId }).catch(() => undefined);
        await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: targetId }).catch(() => undefined);
      }
    }
  });
});
