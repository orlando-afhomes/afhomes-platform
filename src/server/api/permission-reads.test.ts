// @vitest-environment node
// QA-020: a role without a module gets 403 from that module's read endpoint, not an empty 200.
import { beforeAll, describe, expect, it } from "vitest";
import { call, configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const { SEED_ACCOUNTS } = await import("@/data/seed/dev-credentials");
const account = (identityId: string) => SEED_ACCOUNTS.find((row) => row.identityId === identityId)!;

describe.skipIf(!up)("role read permissions (emulators)", () => {
  let routes: Record<string, Record<string, unknown>>;
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    routes = {
      customers: await import("@/app/api/v1/customers/route"),
      members: await import("@/app/api/v1/members/route"),
      staff: await import("@/app/api/v1/staff/route"),
      commissions: await import("@/app/api/v1/commissions/route"),
    };
    const session = await import("@/app/api/v1/session/route");
    for (const identity of ["dev-super-admin", "dev-admin", "dev-hr", "dev-clerk", "dev-finance", "dev-ost-a1"]) {
      cookies[identity] = await sessionCookieFor(session.POST, account(identity).email, account(identity).password);
    }
  }, 90_000);

  const get = (route: string, identity: string) =>
    call(routes[route].GET as never, { path: `/api/v1/${route}`, cookie: cookies[identity] });

  it("denies HR and Finance customer reads without disclosing records", async () => {
    for (const identity of ["dev-hr", "dev-finance"]) {
      const response = await get("customers", identity);
      expect(response.status).toBe(403);
      expect(response.body && Array.isArray((response.body as { items?: unknown }).items)).toBe(false);
    }
    expect((await get("customers", "dev-clerk")).status).toBe(200);
    expect((await get("customers", "dev-super-admin")).status).toBe(200);
  });

  it("denies HR and Finance sales-network reads without disclosing records", async () => {
    for (const identity of ["dev-hr", "dev-finance"]) {
      const response = await get("members", identity);
      expect(response.status).toBe(403);
      expect(response.body && Array.isArray((response.body as { items?: unknown }).items)).toBe(false);
    }
    expect((await get("members", "dev-clerk")).status).toBe(200);
    expect((await get("members", "dev-ost-a1")).status).toBe(200);
  });

  it("denies Finance and Clerk staff reads", async () => {
    for (const identity of ["dev-finance", "dev-clerk"]) {
      expect((await get("staff", identity)).status).toBe(403);
    }
    expect((await get("staff", "dev-hr")).status).toBe(200);
    expect((await get("staff", "dev-super-admin")).status).toBe(200);
  });

  it("denies Clerk commission reads while Finance and sellers keep their scope", async () => {
    expect((await get("commissions", "dev-clerk")).status).toBe(403);
    expect((await get("commissions", "dev-finance")).status).toBe(200);
    expect((await get("commissions", "dev-ost-a1")).status).toBe(200);
  });
});
