import { describe, expect, it } from "vitest";
import { hasOfficeAccess } from "./mixed-account";

describe("mixed seller/staff account access", () => {
  it("keeps a login with an office system role", () => {
    expect(hasOfficeAccess({ roleIds: ["ost", "clerk"] })).toBe(true);
  });

  it("keeps a login with an active assigned Custom role", () => {
    expect(hasOfficeAccess({ roleIds: ["ost", `custom:${"a".repeat(32)}`], activeCustomRole: true })).toBe(true);
  });

  it("turns off a sales-only login or a custom role that is not active", () => {
    expect(hasOfficeAccess({ roleIds: ["ost"] })).toBe(false);
    expect(hasOfficeAccess({ roleIds: ["ost", `custom:${"a".repeat(32)}`], activeCustomRole: false })).toBe(false);
  });
});
