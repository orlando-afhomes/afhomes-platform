// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const verifySessionCookie = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("firebase-admin/auth", () => ({ getAuth: () => ({ verifySessionCookie }) }));
vi.mock("@/server/firebase-admin", () => ({ getAdminApp: () => ({}) }));
vi.mock("@/server/db", () => ({
  dbRead: async () => ({ userAccounts: [{ id: "u1", email: "a@b.ph", displayName: "A", status: "active", portal: "sales", member: null, staff: null }] }),
  listAll: async () => [],
}));

const { requireActor } = await import("@/server/auth/actor");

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
