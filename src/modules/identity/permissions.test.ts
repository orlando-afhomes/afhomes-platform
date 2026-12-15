import { describe, expect, it } from "vitest";
import { getDevIdentity } from "@/data/seed/dev-identities";
import { getAdminAreaTabAccess, getRoleAwareAdminNavigation as getNav } from "@/panels/admin/navigation";
import {
  getGrantedModuleIds,
  getGrantedOperations,
  hasModuleAction,
  hasOperationPermission,
  isModuleGranted,
  normalizeAccessGrants,
} from "@/modules/identity/permissions";

describe("role-aware permissions", () => {
  it("denies inactive accounts", () => {
    const identity = getDevIdentity("dev-inactive");
    expect(getGrantedModuleIds(identity).size).toBe(0);
    expect(getGrantedOperations(identity).size).toBe(0);
    expect(getNav(identity)).toEqual([]);
  });

  it("denies unknown or empty roles", () => {
    const identity = { ...getDevIdentity("dev-admin"), roles: [] as never };
    expect(getGrantedModuleIds(identity).size).toBe(0);
  });

  it("unions multiple active roles", () => {
    const identity = getDevIdentity("dev-multi-role");
    const granted = getGrantedModuleIds(identity);
    expect(granted.has("dashboard")).toBe(true);
    expect(granted.has("sales-network")).toBe(true);
  });

  it("excludes inactive role assignments", () => {
    const identity = getDevIdentity("dev-multi-role");
    const granted = getGrantedModuleIds(identity);
    // admin assignment is inactive in the fixture
    expect(granted.has("accounts")).toBe(false);
    expect(granted.has("departments")).toBe(false);
  });

  it("treats Dashboard, Reports and Audit Logs as view-only for every role", () => {
    const identity = {
      ...getDevIdentity("dev-clerk"),
      roleAccess: {
        clerk: [
          "crud:dashboard:view", "crud:dashboard:edit", "crud:dashboard:delete",
          "crud:reports:view", "crud:reports:create", "crud:reports:edit",
          "crud:audit-logs:view", "crud:audit-logs:delete",
        ],
      },
    };
    expect(hasModuleAction(identity, "dashboard", "view")).toBe(true);
    expect(hasModuleAction(identity, "dashboard", "edit")).toBe(false);
    expect(hasModuleAction(identity, "reports", "create")).toBe(false);
    expect(hasModuleAction(identity, "audit-logs", "delete")).toBe(false);
    expect(normalizeAccessGrants(identity.roleAccess.clerk)).toEqual([
      "crud:dashboard:view",
      "crud:reports:view",
      "crud:audit-logs:view",
    ]);
  });

  it("limits HR to departments and staff, not roles", () => {
    const identity = getDevIdentity("dev-hr");
    const granted = getGrantedModuleIds(identity);
    expect(granted.has("dashboard")).toBe(true);
    expect(granted.has("departments")).toBe(true);
    expect(granted.has("staff")).toBe(true);
    expect(granted.has("roles")).toBe(false);
    expect(granted.has("organization")).toBe(false);
    expect(granted.has("accounts")).toBe(false);
    expect(granted.has("finance")).toBe(false);
    expect(granted.has("sales-network")).toBe(false);
    expect(hasOperationPermission(identity, "organization.staff.manage")).toBe(true);
    expect(hasOperationPermission(identity, "organization.roles.manage")).toBe(false);
  });

  it("lets an ordinary action box satisfy its legacy operation without opening special paths", () => {
    const clerk = getDevIdentity("dev-clerk");
    const staffCreate = { ...clerk, roleAccess: { clerk: ["crud:dashboard:view", "crud:staff:view", "crud:staff:create"] } };
    expect(hasOperationPermission(staffCreate, "organization.staff.manage")).toBe(true);
    const experiencesCreate = { ...clerk, roleAccess: { clerk: ["crud:dashboard:view", "crud:experiences:view", "crud:experiences:create"] } };
    expect(hasOperationPermission(experiencesCreate, "experiences.manage")).toBe(true);
    const seller = getDevIdentity("dev-ost-a1");
    expect(hasOperationPermission(seller, "customers.manage")).toBe(false);
    const payoutDelete = { ...clerk, roleAccess: { clerk: ["crud:dashboard:view", "crud:commissions:view", "crud:commissions:delete"] } };
    expect(hasOperationPermission(payoutDelete, "commission.payout")).toBe(false);
    const ratesEdit = { ...clerk, roleAccess: { clerk: ["crud:dashboard:view", "crud:commissions:view", "crud:commissions:edit"] } };
    expect(hasOperationPermission(ratesEdit, "commission.rates.manage")).toBe(true);
  });

  it("limits finance to finance module and operations", () => {
    const identity = getDevIdentity("dev-finance");
    const granted = getGrantedModuleIds(identity);
    expect(granted.has("dashboard")).toBe(true);
    expect(granted.has("finance")).toBe(true);
    expect(granted.has("organization")).toBe(false);
    expect(granted.has("sales-network")).toBe(false);
    expect(hasOperationPermission(identity, "finance.verify")).toBe(true);
    expect(hasOperationPermission(identity, "commission.approve")).toBe(true);
    expect(hasOperationPermission(identity, "organization.staff.manage")).toBe(false);
  });

  it("limits sales roles to sales network", () => {
    const identity = getDevIdentity("dev-ost-a1");
    const granted = getGrantedModuleIds(identity);
    expect(granted.has("dashboard")).toBe(true);
    expect(granted.has("sales-network")).toBe(true);
    expect(granted.has("finance")).toBe(false);
    expect(granted.has("departments")).toBe(false);
    expect(granted.has("roles")).toBe(false);
    expect(hasOperationPermission(identity, "sales.viewOwn")).toBe(true);
    expect(hasOperationPermission(identity, "commission.viewOwn")).toBe(true);
    expect(hasOperationPermission(identity, "finance.verify")).toBe(false);
  });

  it("filters navigation by grants", () => {
    const identity = getDevIdentity("dev-hr");
    const items = getNav(identity);
    expect(items.map((item) => item.href)).toEqual(["/admin", "/admin/organization", "/admin/activity"]);
    expect(getAdminAreaTabAccess("organization", getGrantedModuleIds(identity), getGrantedOperations(identity))).toEqual({
      staff: true,
      departments: true,
      roles: false,
    });
    // Lists moved to the Settings area (UI15); HR still cannot manage it.
    expect(getAdminAreaTabAccess("vip-products", getGrantedModuleIds(identity), getGrantedOperations(identity)).lists).toBe(false);
  });

  it("grants admin departments, roles, accounts and vip products", () => {
    const identity = getDevIdentity("dev-admin");
    expect(isModuleGranted(identity, "departments")).toBe(true);
    expect(isModuleGranted(identity, "roles")).toBe(true);
    expect(isModuleGranted(identity, "accounts")).toBe(true);
    expect(isModuleGranted(identity, "vip-products")).toBe(true);
    // Day-one CRUD defaults follow the approved role action map: the Administrator's
    // receipt and refund operations tick Finance boxes, so Finance View is implied.
    expect(isModuleGranted(identity, "finance")).toBe(true);
    expect(isModuleGranted(identity, "organization")).toBe(false);
    expect(hasOperationPermission(identity, "vip-products.manage")).toBe(true);
    expect(hasOperationPermission(identity, "finance.verify")).toBe(true);
  });

  it("keeps parent and unresolved scopes denied while business modules follow the interim grants", () => {
    const admin = getDevIdentity("dev-super-admin");
    expect(isModuleGranted(admin, "accreditation")).toBe(false);
    expect(isModuleGranted(admin, "organization")).toBe(false);
    for (const moduleId of ["customers", "sales", "commissions", "membership", "stay-points", "reports", "audit-logs"] as const) {
      expect(isModuleGranted(admin, moduleId)).toBe(true);
    }
    const hr = getDevIdentity("dev-hr");
    expect(isModuleGranted(hr, "customers")).toBe(false);
    expect(isModuleGranted(hr, "audit-logs")).toBe(false);
    const ost = getDevIdentity("dev-ost-a1");
    expect(isModuleGranted(ost, "audit-logs")).toBe(false);
    expect(isModuleGranted(ost, "finance")).toBe(false);
    expect(hasOperationPermission(ost, "customers.manage")).toBe(false);
    // Slip upload is proof only (doc 07 5.1): sellers neither enter receipts nor prepare contracts.
    expect(hasOperationPermission(ost, "payments.submit")).toBe(false);
    expect(hasOperationPermission(getDevIdentity("dev-admin"), "finance.verify")).toBe(true);
  });

  it.each(["dev-admin", "dev-super-admin"])("denies built-in VIP document print access to %s", (id) => {
    const identity = getDevIdentity(id);
    expect(getGrantedOperations(identity)).not.toContain("vip-documents.print");
    expect(getGrantedOperations({
      ...identity,
      staffId: "staff-1",
      activeDepartmentRoleCode: "IMS/SMD",
      roleAccess: { admin: ["op:vip-documents.print"], super_admin: ["op:vip-documents.print"] },
    })).not.toContain("vip-documents.print");
  });

  it.each(["dev-clerk", "dev-admin", "dev-super-admin"])("requires both an IMS/SMD staff role and its explicit print grant for %s", (id) => {
    const identity = {
      ...getDevIdentity(id),
      staffId: "staff-1",
      activeDepartmentRoleCode: "IMS/SMD",
      departmentRoleModuleIds: ["op:vip-documents.print"],
    };
    expect(hasOperationPermission(identity, "vip-documents.print")).toBe(true);
    expect(getGrantedOperations(identity)).toContain("vip-documents.print");
    for (const overrides of [
      { activeDepartmentRoleCode: "SSD" },
      { activeDepartmentRoleCode: null },
      { staffId: null },
      { departmentRoleModuleIds: ["crud:sales:edit"] },
      { status: "suspended" as const },
    ]) {
      expect(hasOperationPermission({ ...identity, ...overrides }, "vip-documents.print")).toBe(false);
    }
  });

  it("grants super admin protected operations", () => {
    const identity = getDevIdentity("dev-super-admin");
    expect(hasOperationPermission(identity, "admin.protected")).toBe(true);
    expect(hasOperationPermission(identity, "organization.roles.manage")).toBe(true);
  });

  it("lets sellers start a draft only: no submit, receipts, or contracts", () => {
    for (const id of ["dev-svd-a", "dev-ssm-a", "dev-sm-a", "dev-ost-a1"]) {
      const seller = getDevIdentity(id);
      expect(hasOperationPermission(seller, "customers.draft")).toBe(true);
      for (const operation of ["customers.manage", "payments.submit", "contracts.prepare", "finance.verify"] as const) {
        expect(hasOperationPermission(seller, operation)).toBe(false);
      }
    }
  });

  it("limits customer registration approval to the Administrator and Super Administrator", () => {
    for (const id of ["dev-admin", "dev-super-admin"]) expect(hasOperationPermission(getDevIdentity(id), "customers.approve")).toBe(true);
    for (const id of ["dev-clerk", "dev-finance", "dev-hr", "dev-svd-a", "dev-ost-a1"]) expect(hasOperationPermission(getDevIdentity(id), "customers.approve")).toBe(false);
  });

  it("lets the Clerk, Administrator and Super Administrator enter a seller, but not later manage one", () => {
    for (const id of ["dev-clerk", "dev-admin", "dev-super-admin"]) {
      expect(isModuleGranted(getDevIdentity(id), "sales-network")).toBe(true);
      expect(hasOperationPermission(getDevIdentity(id), "sales-network.create")).toBe(true);
    }
    expect(hasOperationPermission(getDevIdentity("dev-clerk"), "sales-network.manage")).toBe(false);
    for (const id of ["dev-finance", "dev-hr", "dev-svd-a", "dev-ssm-a", "dev-sm-a", "dev-ost-a1"]) {
      expect(hasOperationPermission(getDevIdentity(id), "sales-network.create")).toBe(false);
    }
  });

  it("lets the Clerk enter and complete but never approve", () => {
    const clerk = getDevIdentity("dev-clerk");
    for (const operation of ["customers.manage", "customers.draft", "contracts.prepare", "payments.submit"] as const) {
      expect(hasOperationPermission(clerk, operation)).toBe(true);
    }
    for (const operation of ["finance.verify", "contracts.approve", "membership.activate", "organization.staff.manage", "audit.read", "customers.approve"] as const) {
      expect(hasOperationPermission(clerk, operation)).toBe(false);
    }
  });

  it("limits Experiences content to the Administrator and Super Administrator", () => {
    for (const id of ["dev-admin", "dev-super-admin"]) {
      expect(isModuleGranted(getDevIdentity(id), "experiences")).toBe(true);
      expect(hasOperationPermission(getDevIdentity(id), "experiences.manage")).toBe(true);
    }
    for (const id of ["dev-clerk", "dev-finance", "dev-hr", "dev-gsd", "dev-svd-a", "dev-ost-a1"]) {
      expect(isModuleGranted(getDevIdentity(id), "experiences")).toBe(false);
      expect(hasOperationPermission(getDevIdentity(id), "experiences.manage")).toBe(false);
    }
  });

  it("limits VIP product approval to the Super Administrator", () => {
    expect(hasOperationPermission(getDevIdentity("dev-super-admin"), "vip-products.approve")).toBe(true);
    for (const id of ["dev-admin", "dev-clerk", "dev-finance", "dev-hr", "dev-gsd", "dev-svd-a", "dev-ost-a1"]) {
      expect(hasOperationPermission(getDevIdentity(id), "vip-products.approve")).toBe(false);
    }
  });

  it("limits reconciliation to the right roles", () => {
    const can = (id: string) => hasOperationPermission(getDevIdentity(id), "reconciliation.manage");
    for (const id of ["dev-admin", "dev-super-admin", "dev-finance"]) expect(can(id)).toBe(true);
    for (const id of ["dev-clerk", "dev-hr", "dev-svd-a", "dev-ost-a1"]) expect(can(id)).toBe(false);
  });
});
