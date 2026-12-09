import { describe, expect, it } from "vitest";
import { hasOfficeAccess } from "./mixed-account";

describe("mixed seller/staff account access", () => {
  it("keeps a login with an office system role", () => {
    expect(hasOfficeAccess({ roleIds: ["ost", "clerk"], staffStatus: null })).toBe(true);
  });

  it("keeps a login with an active department role and modules", () => {
    expect(hasOfficeAccess({
      roleIds: ["ost"],
      staffStatus: "active",
      departmentRoleStatus: "active",
      departmentStatus: "active",
      departmentModuleIds: ["customers"],
    })).toBe(true);
  });

  it("turns off a sales-only login or an inactive department role", () => {
    expect(hasOfficeAccess({ roleIds: ["ost"], staffStatus: null })).toBe(false);
    expect(hasOfficeAccess({
      roleIds: ["ost"],
      staffStatus: "active",
      departmentRoleStatus: "inactive",
      departmentStatus: "active",
      departmentModuleIds: ["customers"],
    })).toBe(false);
  });
});
