// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const verifySessionCookie = vi.fn();
const dbRead = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("firebase-admin/auth", () => ({ getAuth: () => ({ verifySessionCookie }) }));
vi.mock("@/server/firebase-admin", () => ({ getAdminApp: () => ({}) }));
vi.mock("@/server/db", () => ({
  dbRead,
  listAll: async () => [],
}));

const { loadActorByUid, requireActor } = await import("@/server/auth/actor");

const account = { id: "u1", email: "a@b.ph", displayName: "A", status: "active", portal: "sales", member: null, staff: null, roleAssignments_on_user: [] };

beforeEach(() => {
  dbRead.mockReset().mockResolvedValue({ userAccounts: [account] });
});

it("reads current account status, member, staff grants and roles in one query", async () => {
  dbRead.mockResolvedValue({ userAccounts: [{
    ...account,
    status: "suspended",
    member: { id: "m1", branchId: "b1" },
    staff: { id: "s1", status: "active", departmentRole: { id: "r1", status: "active", moduleIds: ["customers"], department: { id: "d1", status: "active" } } },
    roleAssignments_on_user: [{ role: "admin", status: "inactive" }, { role: "sm", status: "active" }, { role: "unknown", status: "active" }],
  }] });

  await expect(loadActorByUid("f1")).resolves.toMatchObject({
    accountStatus: "suspended",
    identity: {
      status: "suspended", memberId: "m1", branchId: "b1", staffId: "s1", departmentRoleModuleIds: ["customers"],
      roles: ["admin", "sm"], roleAssignments: [{ role: "admin", status: "inactive" }, { role: "sm", status: "active" }],
    },
  });
  expect(dbRead).toHaveBeenCalledOnce();
});

describe("requireActor with a starting password", () => {
  beforeEach(() => verifySessionCookie.mockReset());

  it("refuses every request until the password is changed", async () => {
    verifySessionCookie.mockResolvedValue({ uid: "f1", mustChangePassword: true });
    await expect(requireActor("cookie")).rejects.toMatchObject({ status: 403, code: "password_change_required" });
  });

  it("lets the session read and the change route through", async () => {
    verifySessionCookie.mockResolvedValue({ uid: "f1", mustChangePassword: true });
    await expect(requireActor("cookie", { allowPasswordChange: true })).resolves.toMatchObject({ mustChangePassword: true, email: "a@b.ph" });
  });

  it("does not block a normal sign-in", async () => {
    verifySessionCookie.mockResolvedValue({ uid: "f1" });
    await expect(requireActor("cookie")).resolves.toMatchObject({ userId: "u1" });
  });
});
