// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { DevIdentity, DevRole } from "@/modules/identity/types";
import type { Actor } from "@/server/auth/actor";
import { assertCanDelegate, assertCanManageRoleGrants } from "@/server/auth/guards";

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
