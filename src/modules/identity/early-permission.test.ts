import { describe, expect, it } from "vitest";
import type { DevIdentity, DevRole } from "./types";
import { getDelegableGrants, getGrantedOperations, hasOperationPermission } from "./permissions";

const identity = (roles: DevRole[], departmentRoleModuleIds: string[] = []): DevIdentity => ({
  id: "u", displayName: "Test", roles, memberId: null, branchId: null, status: "active", departmentRoleModuleIds,
});

describe("commission.payout.early (owner decision 2026-12-08)", () => {
  it("is held by Finance, Administrator and Super Administrator, and by no other system role", () => {
    for (const role of ["finance", "admin", "super_admin"] as const) expect(hasOperationPermission(identity([role]), "commission.payout.early")).toBe(true);
    for (const role of ["clerk", "hr", "gsd", "svd", "ssm", "sm", "ost"] as const) expect(hasOperationPermission(identity([role]), "commission.payout.early")).toBe(false);
  });

  it("can be granted to a department role one by one, through the role's grant list", () => {
    expect(hasOperationPermission(identity(["clerk"], ["customers", "op:commission.payout.early"]), "commission.payout.early")).toBe(true);
    expect(hasOperationPermission(identity(["clerk"], ["customers"]), "commission.payout.early")).toBe(false);
  });

  it("gives a department role nothing else: other operations and look-alike ids stay inert, and module checks ignore it", () => {
    const granted = getGrantedOperations(identity(["clerk"], ["op:commission.payout.early", "op:finance.refund", "commission.payout.early"]));
    expect(granted.has("commission.payout.early")).toBe(true);
    expect(granted.has("finance.refund")).toBe(false);
    expect(getDelegableGrants(["op:commission.payout.early", "customers"])).toEqual(["customers"]);
  });

  it("gives nothing to an account that is not active", () => {
    expect(getGrantedOperations({ ...identity(["finance"], ["op:commission.payout.early"]), status: "suspended" }).size).toBe(0);
  });
});
