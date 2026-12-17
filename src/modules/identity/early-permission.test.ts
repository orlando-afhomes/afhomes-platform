import { describe, expect, it } from "vitest";
import type { DevIdentity, DevRole } from "./types";
import { getGrantedOperations, hasOperationPermission } from "./permissions";

const customId = "a".repeat(32);
const identity = (roles: DevRole[], customGrants: string[] = []): DevIdentity => ({
  id: "u", displayName: "Test", roles, memberId: null, branchId: null, status: "active",
  customRoles: customGrants.length > 0 ? [{ id: customId, status: "active", grants: customGrants }] : [],
});

describe("commission.payout.early (owner decision 2026-12-08)", () => {
  it("is held by Finance, Administrator and Super Administrator, and by no other system role", () => {
    for (const role of ["finance", "admin", "super_admin"] as const) expect(hasOperationPermission(identity([role]), "commission.payout.early")).toBe(true);
    for (const role of ["clerk", "hr", "gsd", "svd", "ssm", "sm", "ost"] as const) expect(hasOperationPermission(identity([role]), "commission.payout.early")).toBe(false);
  });

  it("can be granted through an assigned Custom role's grant list", () => {
    expect(hasOperationPermission(identity(["clerk"], ["crud:customers:view", "op:commission.payout.early"]), "commission.payout.early")).toBe(true);
    expect(hasOperationPermission(identity(["clerk"], ["crud:customers:view"]), "commission.payout.early")).toBe(false);
  });

  it("accepts supported editable operations while ignoring look-alike ids and never granting Super-only operations", () => {
    const granted = getGrantedOperations(identity(["clerk"], ["op:commission.payout.early", "op:finance.refund", "op:data.purge", "commission.payout.early"]));
    expect(granted.has("commission.payout.early")).toBe(true);
    expect(granted.has("finance.refund")).toBe(true);
    expect(granted.has("data.purge")).toBe(false);
  });

  it("gives nothing to an account that is not active", () => {
    expect(getGrantedOperations({ ...identity(["finance"], ["op:commission.payout.early"]), status: "suspended" }).size).toBe(0);
  });
});
