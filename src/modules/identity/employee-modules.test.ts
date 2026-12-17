import { describe, expect, it } from "vitest";
import { resolveEmployeeEffectiveModules } from "./permissions";

describe("resolveEmployeeEffectiveModules", () => {
  it("grants nothing without an Active linked account", () => {
    for (const accountStatus of [null, "pending", "suspended", "deactivated"] as const) {
      expect(resolveEmployeeEffectiveModules({
        accountStatus,
        systemRoles: ["admin"],
        customRoles: [{ status: "active", grants: ["crud:staff:view"] }],
      })).toEqual([]);
    }
  });

  it("combines system-role grants with active Custom role grants", () => {
    const modules = resolveEmployeeEffectiveModules({
      accountStatus: "active",
      systemRoles: ["hr"],
      customRoles: [{ status: "active", grants: ["crud:roles:view"] }],
    });
    expect(modules).toEqual(expect.arrayContaining(["dashboard", "departments", "staff", "roles"]));
    expect(modules).not.toContain("accounts");
  });

  it("ignores deactivated custom roles, operations and unknown or parent-scope grants", () => {
    expect(resolveEmployeeEffectiveModules({
      accountStatus: "active",
      systemRoles: [],
      customRoles: [
        { status: "active", grants: ["op:finance.refund", "customers", "unknown", "sales-group", "crud:finance:view"] },
        { status: "deactivated", grants: ["crud:accounts:view"] },
      ],
    })).toEqual(["customers", "finance"]);
    expect(resolveEmployeeEffectiveModules({ accountStatus: "active", systemRoles: [] })).toEqual([]);
  });
});
