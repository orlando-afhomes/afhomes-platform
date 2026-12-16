// @vitest-environment node
import { describe, expect, it } from "vitest";
import { customRoleAssignment, isCustomRoleAssignment, ROLE_ASSIGN_REQUEST_OPERATION } from "./role-approval";

describe("account role approval helpers", () => {
  const id = "0123456789abcdef0123456789abcdef";

  it("canonicalizes custom role assignments as custom:<32hex id>", () => {
    expect(customRoleAssignment(`custom:${id}`)).toBe(`custom:${id}`);
    expect(customRoleAssignment(`custom:${id.toUpperCase()}`)).toBe(`custom:${id}`);
    expect(isCustomRoleAssignment(`custom:${id}`)).toBe(true);
  });

  it("rejects malformed custom role values", () => {
    expect(customRoleAssignment("custom:short")).toBeNull();
    expect(customRoleAssignment(`custom:${id}f`)).toBeNull();
    expect(customRoleAssignment("clerk")).toBeNull();
    expect(isCustomRoleAssignment("custom:not-a-role")).toBe(false);
  });

  it("uses the planned request operation key", () => {
    expect(ROLE_ASSIGN_REQUEST_OPERATION).toBe("organization.roles.assign.request");
  });
});
