// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ failRoleRead: false, roleReads: 0, staff: null as unknown }));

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
          staff: state.staff,
          roleAssignments_on_user: [{ role: "super_admin", status: "active" }],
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
    state.staff = null;
  });

  it("reads the designated active staff role fresh on each load", async () => {
    const department = { id: "ims-1", code: "IMS/SMD", status: "active" };
    const departmentRole = { id: "role-1", status: "active", moduleIds: ["op:vip-documents.print"], department };
    const staff = { id: "staff-1", status: "active", department: { id: "ims-1" }, departmentRole };
    state.staff = staff;
    const canPrint = async () => hasOperationPermission((await loadActorByUid("uid-1"))!.identity, "vip-documents.print");

    expect(await canPrint()).toBe(true);
    for (const changed of [
      null,
      { ...staff, department: { id: "other" } },
      { ...staff, status: "inactive" },
      { ...staff, departmentRole: null },
      { ...staff, departmentRole: { ...departmentRole, status: "deactivated" } },
      { ...staff, departmentRole: { ...departmentRole, moduleIds: [] } },
      { ...staff, departmentRole: { ...departmentRole, department: { ...department, status: "deactivated" } } },
    ]) {
      state.staff = changed;
      expect(await canPrint()).toBe(false);
    }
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
