// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  failRoleRead: false,
  roleReads: 0,
  role: "super_admin",
  customRoles: [] as Array<{ id: string; name: string; status: string; grants: unknown }>,
}));

vi.mock("@/server/db", () => ({
  dbRead: vi.fn(async (query: string) => {
    if (query.includes("systemRoleAccesses")) {
      state.roleReads += 1;
      if (state.failRoleRead) throw new Error("role read failed");
      return { systemRoleAccesses: [] };
    }
    if (query.includes("customRoles")) {
      return { customRoles: state.customRoles };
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
          roleAssignments_on_user: [{ role: state.role, status: "active" }],
        },
      ],
    };
  }),
}));

import { hasOperationPermission } from "@/modules/identity/permissions";
import { loadActorByUid } from "./actor";

describe("actor role access fallback", () => {
  beforeEach(() => {
    state.failRoleRead = false;
    state.roleReads = 0;
    state.role = "super_admin";
    state.customRoles = [];
  });

  it("reloads active Custom role grants fresh on each load for an ordinary account", async () => {
    const customId = "a".repeat(32);
    state.role = `custom:${customId}`;
    state.customRoles = [{ id: customId, name: "Printer", status: "active", grants: ["op:vip-documents.print"] }];
    const canPrint = async () => hasOperationPermission((await loadActorByUid("uid-1"))!.identity, "vip-documents.print");

    expect(await canPrint()).toBe(true);
    state.customRoles = [{ id: customId, name: "Printer", status: "deactivated", grants: ["op:vip-documents.print"] }];
    expect(await canPrint()).toBe(false);
    state.customRoles = [{ id: customId, name: "Printer", status: "active", grants: [] }];
    expect(await canPrint()).toBe(false);
  });

  it("still signs in as Super Admin but marks non-Super access unavailable when saved role access cannot be read", async () => {
    state.failRoleRead = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const actor = await loadActorByUid("uid-1");
    expect(actor?.identity.roles).toEqual(["super_admin"]);
    expect(actor?.identity.roleAccess).toEqual({});
    expect(actor?.identity.roleAccessUnavailable).toBe(true);
    expect(state.roleReads).toBe(1);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
