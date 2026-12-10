import { describe, expect, it } from "vitest";
import { getDevIdentity } from "@/data/seed/dev-identities";
import type { DevIdentity, DevRole } from "@/modules/identity/types";
import {
  crudGrant,
  getDefaultRoleGrantIds,
  getGrantedOperations,
  hasModuleAction,
  isModuleGranted,
  SYSTEM_ROLES,
  type AdminModuleId,
  type ModuleAction,
} from "@/modules/identity/permissions";

const byRole = (role: DevRole): DevIdentity => ({ ...getDevIdentity("dev-admin"), roles: [role], roleAssignments: [{ role, status: "active" }] });
const actions = (identity: DevIdentity, moduleId: AdminModuleId): ModuleAction[] =>
  (["view", "create", "edit", "delete"] as const).filter((action) => hasModuleAction(identity, moduleId, action));

describe("role access model", () => {
  it("gives every built-in role a View box for every module it holds today", () => {
    for (const role of SYSTEM_ROLES) {
      const identity = byRole(role);
      for (const moduleId of ["customers", "sales", "dashboard"] as const) {
        const expected = getDefaultRoleGrantIds(role).includes(crudGrant(moduleId, "view"));
        expect(isModuleGranted(identity, moduleId)).toBe(expected);
      }
    }
  });

  it("keeps the Super Administrator always full, except on view-only screens", () => {
    const identity = getDevIdentity("dev-super-admin");
    for (const moduleId of ["departments", "roles", "finance", "customers"] as const) {
      expect(actions(identity, moduleId)).toEqual(["view", "create", "edit", "delete"]);
    }
    expect(actions(identity, "reports")).toEqual(["view"]);
    expect(actions(identity, "dashboard")).toEqual(["view"]);
    expect(actions(identity, "audit-logs")).toEqual(["view"]);
  });

  it("gives the Super Administrator every operation and no record-scope exception", () => {
    const operations = getGrantedOperations(getDevIdentity("dev-super-admin"));
    expect(operations.has("data.purge")).toBe(true);
    expect(operations.has("commission.clawback.collect")).toBe(true);
  });

  it("matches the day-one map for HR, Finance, Clerk, SVD and OST", () => {
    const hr = byRole("hr");
    expect(actions(hr, "departments")).toEqual(["view", "create", "edit", "delete"]);
    expect(actions(hr, "staff")).toEqual(["view", "create", "edit", "delete"]);
    expect(actions(hr, "roles")).toEqual([]);
    expect(actions(hr, "accounts")).toEqual([]);

    const finance = byRole("finance");
    expect(actions(finance, "finance")).toEqual(["view", "delete"]);
    expect(actions(finance, "commissions")).toEqual(["view", "create", "delete"]);
    expect(actions(finance, "membership")).toEqual(["view", "edit"]);
    expect(actions(finance, "stay-points")).toEqual(["view", "create", "delete"]);

    const clerk = byRole("clerk");
    expect(actions(clerk, "customers")).toEqual(["view", "create", "edit", "delete"]);
    expect(actions(clerk, "sales")).toEqual(["view", "create", "edit", "delete"]);
    expect(actions(clerk, "sales-network")).toEqual(["view", "create"]);
    expect(actions(clerk, "sales-network-members")).toEqual(["view", "create"]);
    expect(actions(clerk, "accreditation-registrations")).toEqual(["view", "edit"]);
    expect(actions(clerk, "stay-points")).toEqual(["view", "create"]);

    const svd = byRole("svd");
    expect(actions(svd, "sales-network-members")).toEqual(["view", "edit", "delete"]);
    expect(actions(svd, "customers")).toEqual(["view", "create", "edit", "delete"]);
    expect(actions(svd, "sales")).toEqual(["view"]);

    const ost = byRole("ost");
    expect(actions(ost, "customers")).toEqual(["view", "create", "edit", "delete"]);
    expect(actions(ost, "sales")).toEqual(["view"]);
    expect(actions(ost, "finance")).toEqual([]);
  });

  it("gives the Administrator and Super Administrator the accounts grid", () => {
    for (const role of ["admin", "super_admin"] as const) {
      expect(actions(byRole(role), "accounts")).toEqual(["view", "create", "edit", "delete"]);
    }
  });

  it("implies View from any other box and denies an inactive account", () => {
    const identity: DevIdentity = { ...byRole("clerk"), status: "active", roleAccess: { clerk: [crudGrant("customers", "create")] } };
    expect(hasModuleAction(identity, "customers", "view")).toBe(true);
    expect(hasModuleAction({ ...identity, status: "inactive" }, "customers", "view")).toBe(false);
  });

  it("uses a saved grid instead of the default and restores record-scope flags", () => {
    const identity: DevIdentity = {
      ...byRole("svd"),
      roleAccess: { svd: [crudGrant("customers", "view")] },
    };
    expect(actions(identity, "customers")).toEqual(["view"]);
    expect(actions(identity, "sales-network")).toEqual([]);
    // Record scope is not an editable box, so it survives a saved grid.
    expect(getGrantedOperations(identity).has("sales.viewTeam")).toBe(true);
  });

  it("honours department-role crud grants while the chain is active", () => {
    const identity: DevIdentity = {
      ...getDevIdentity("dev-hr"),
      departmentRoleModuleIds: [crudGrant("experiences", "view"), crudGrant("experiences", "edit")],
    };
    expect(actions(identity, "experiences")).toEqual(["view", "edit"]);
    expect(hasModuleAction(identity, "experiences", "create")).toBe(false);
  });

  it("never offers Create, Edit or Delete on audit history", () => {
    const identity = getDevIdentity("dev-super-admin");
    expect(hasModuleAction(identity, "audit-logs", "create")).toBe(false);
    expect(hasModuleAction(identity, "audit-logs", "edit")).toBe(false);
    expect(hasModuleAction(identity, "audit-logs", "delete")).toBe(false);
  });

  it("never lets a stored row give data.purge or admin.protected to another role", () => {
    const identity: DevIdentity = {
      ...byRole("admin"),
      roleAccess: { admin: ["crud:dashboard:view", "op:data.purge", "op:admin.protected"] },
    };
    const operations = getGrantedOperations(identity);
    expect(operations.has("data.purge")).toBe(false);
    expect(operations.has("admin.protected")).toBe(false);
  });
});
