import { describe, expect, it } from "vitest";
import { buildAccounts, buildBaselineDepartments, buildDepartments, buildStaff } from "./organization";

describe("clean organization baseline", () => {
  it("contains the ten approved departments with unique codes", () => {
    const departments = buildBaselineDepartments();
    expect(departments.map(({ code }) => code)).toEqual([
      "SSD", "FAD", "IMS/SMD", "SOD", "DCD", "KITCHEN", "TEPANYAKKI", "SOD/HRAD", "GSD-R", "GSD-U",
    ]);
    expect(new Set(departments.map(({ code }) => code)).size).toBe(10);
  });
});

describe("Super Admin seed organization", () => {
  it("places the Super Admin in Smart System Department without a department-role link", () => {
    const departments = buildDepartments();
    const staff = buildStaff();
    const accounts = buildAccounts();

    const department = departments.find((item) => item.name === "Smart System Department");
    expect(department).toBeTruthy();

    const superStaff = staff.find((item) => item.accountId === "acct-super-admin");
    expect(superStaff).toMatchObject({ departmentId: department!.id });
    expect(superStaff).not.toHaveProperty("departmentRoleId");

    const superAccount = accounts.find((item) => item.id === "acct-super-admin");
    expect(superAccount?.departmentId).toBe(department!.id);
    expect(superAccount?.roleIds).toContain("super_admin");
  });
});
