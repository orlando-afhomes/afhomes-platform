// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ failRoleRead: false, roleReads: 0 }));

vi.mock("@/server/db", () => ({
  dbRead: vi.fn(async (query: string) => {
    if (query.includes("systemRoleAccesses")) {
      state.roleReads += 1;
      if (state.failRoleRead) throw new Error("role read failed");
      return { systemRoleAccesses: [] };
    }
    return {
      userAccounts: [
        {
          id: "user-1",
          email: "owner@example.test",
          displayName: "Owner",
          status: "active",
          portal: "admin",
          member: null,
          staff: null,
          roleAssignments_on_user: [{ role: "super_admin", status: "active" }],
        },
      ],
    };
  }),
}));

import { loadActorByUid } from "./actor";

describe("actor role access fallback", () => {
  beforeEach(() => {
    state.failRoleRead = false;
    state.roleReads = 0;
  });

  it("still signs in with code defaults when saved role access cannot be read", async () => {
    state.failRoleRead = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const actor = await loadActorByUid("uid-1");
    expect(actor?.identity.roles).toEqual(["super_admin"]);
    expect(actor?.identity.roleAccess).toEqual({});
    expect(state.roleReads).toBe(1);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
