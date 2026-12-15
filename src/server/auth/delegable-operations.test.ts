// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { DevIdentity, DevRole } from "@/modules/identity/types";
import type { Actor } from "@/server/auth/actor";
import { getDelegableOperations, hasOperationPermission, normalizeAccessGrants } from "@/modules/identity/permissions";
import { assertCanDelegate, assertCanDelegateAccess, assertCanManageRoleGrants } from "@/server/auth/guards";

const actor = (roles: DevRole[]): Actor => ({
  userId: "u", identity: { id: "u", displayName: "T", roles, memberId: null, branchId: null, status: "active", departmentRoleModuleIds: [] } satisfies DevIdentity,
}) as unknown as Actor;

describe("delegating the early payout permission", () => {
  it("lets an account that holds it hand it to a role, and refuses one that does not", () => {
    expect(() => assertCanDelegate(actor(["admin"]), ["op:commission.payout.early", "customers"])).not.toThrow();
    expect(() => assertCanDelegate(actor(["hr"]), ["op:commission.payout.early"])).toThrowError(/outside the acting account/);
  });

  it("never delegates other operations through a role", () => {
    expect(() => assertCanDelegate(actor(["super_admin"]), ["op:finance.refund"])).toThrowError(/cannot be delegated/);
  });

  it("needs the permission to manage or assign a role that carries it", () => {
    const role = { moduleIds: ["op:commission.payout.early"] };
    expect(() => assertCanManageRoleGrants(actor(["admin"]), role)).not.toThrow();
    expect(() => assertCanManageRoleGrants(actor(["hr"]), role)).toThrow();
  });
});

describe("designating VIP document printing", () => {
  const grant = "op:vip-documents.print";

  it("offers and preserves the special permission for department roles", () => {
    expect(getDelegableOperations([grant])).toEqual(["vip-documents.print"]);
    expect(normalizeAccessGrants([grant])).toEqual([grant]);
  });

  it.each(["admin", "super_admin"] as const)("lets %s manage a designated department role without print access", (systemRole) => {
    const manager = actor([systemRole]);
    expect(hasOperationPermission(manager.identity, "vip-documents.print")).toBe(false);
    expect(() => assertCanManageRoleGrants(manager, { moduleIds: [grant] })).not.toThrow();
    expect(() => assertCanDelegate(manager, [grant])).not.toThrow();
  });

  it("does not let HR or a print-only assignee designate others", () => {
    const printer = actor(["clerk"]);
    Object.assign(printer.identity, { staffId: "staff-1", activeDepartmentRoleCode: "IMS/SMD", departmentRoleModuleIds: [grant] });
    expect(hasOperationPermission(printer.identity, "vip-documents.print")).toBe(true);
    for (const other of [actor(["hr"]), printer]) {
      expect(() => assertCanManageRoleGrants(other, { moduleIds: [grant] })).toThrowError(/outside the acting account/);
      expect(() => assertCanDelegate(other, [grant])).toThrowError(/outside the acting account/);
    }
  });

  it("rejects a built-in role grant even for a designated Super Administrator", () => {
    const manager = actor(["super_admin"]);
    Object.assign(manager.identity, { staffId: "staff-1", activeDepartmentRoleCode: "IMS/SMD", departmentRoleModuleIds: [grant] });
    expect(() => assertCanDelegateAccess(manager, [grant])).toThrowError(/department role/);
  });
});
