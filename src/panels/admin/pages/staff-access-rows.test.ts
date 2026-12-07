import { describe, expect, it } from "vitest";
import { createSeedStore } from "@/data/seed/store";
import type { Account, AccountActionPolicy, AccountPolicies } from "@/modules/accounts/types";
import type { StaffActionPolicy } from "@/modules/organization/types";
import { accessRowName, buildAccessRows, countPendingRows, filterAccessRows, parseAccessChip, type AccessFilters } from "./staff-access-rows";

const store = createSeedStore();
const linkedIds = new Set(store.staff.map((member) => member.accountId).filter(Boolean));

function policy(linkedToStaff: boolean): AccountActionPolicy {
  return { canEdit: true, canManageRoles: true, canResetPassword: false, assignableRoles: [], revocableRoles: [], allowedStatuses: [], restriction: null, linkedToStaff, canDelete: true, deleteRestriction: null };
}

const accountPolicies: AccountPolicies = {
  creatableRoles: [],
  accounts: Object.fromEntries(store.accounts.map((account) => [account.id, policy(linkedIds.has(account.id))])),
};

const staffPolicies: Record<string, StaffActionPolicy> = {
  "staff-1": {
    canDelete: true,
    deleteRestriction: null,
    assignmentRestriction: null,
    identityRestriction: null,
    linkedAccount: { id: "acct-hr", email: store.accounts.find((account) => account.id === "acct-hr")!.email, status: "pending", isProtected: false, allowedStatuses: [] },
  },
};

const noFilters: AccessFilters = { chip: "all", search: "", departmentId: "all", roleId: "all", status: "all" };
const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

describe("staff access rows", () => {
  it("lists each linked account once, as its employee row", () => {
    const rows = buildAccessRows(store.staff, store.accounts, accountPolicies, staffPolicies, true);
    expect(rows.filter((row) => row.kind === "employee")).toHaveLength(store.staff.length);
    expect(rows.filter((row) => row.kind === "account").map((row) => row.id)).toEqual(
      store.accounts.filter((account) => !linkedIds.has(account.id)).map((account) => account.id),
    );
    const hrRow = rows.find((row) => row.id === "staff-1");
    expect(hrRow?.kind === "employee" && hrRow.account?.id).toBe("acct-hr");
  });

  it("gives identities without the Accounts module employee rows only", () => {
    const rows = buildAccessRows(store.staff, store.accounts, accountPolicies, staffPolicies, false);
    expect(rows.every((row) => row.kind === "employee" && row.account === null)).toBe(true);
  });

  it("adds no account-only rows before account policies load", () => {
    const rows = buildAccessRows(store.staff, store.accounts, undefined, staffPolicies, true);
    expect(rows.some((row) => row.kind === "account")).toBe(false);
  });

  it("filters by chip and counts pending accounts from either source", () => {
    const rows = buildAccessRows(store.staff, store.accounts, accountPolicies, staffPolicies, true);
    expect(filterAccessRows(rows, { ...noFilters, chip: "account" }, "asc").every((row) => row.kind === "account")).toBe(true);
    expect(filterAccessRows(rows, { ...noFilters, chip: "employees" }, "asc").every((row) => row.kind === "employee")).toBe(true);
    // Seed: acct-pending is the only pending account record.
    expect(ids(filterAccessRows(rows, { ...noFilters, chip: "pending" }, "asc"))).toEqual(["acct-pending"]);
    expect(countPendingRows(rows)).toBe(1);
    // Without the full account record, the linked summary status is used.
    const hrRows = buildAccessRows(store.staff, store.accounts, undefined, staffPolicies, false);
    expect(ids(filterAccessRows(hrRows, { ...noFilters, chip: "pending" }, "asc"))).toEqual(["staff-1"]);
  });

  it("applies search, department, role, and employment filters", () => {
    const rows = buildAccessRows(store.staff, store.accounts, accountPolicies, staffPolicies, true);
    const pendingEmail = store.accounts.find((account) => account.id === "acct-pending")!.email;
    expect(ids(filterAccessRows(rows, { ...noFilters, search: pendingEmail.toUpperCase() }, "asc"))).toEqual(["acct-pending"]);
    expect(ids(filterAccessRows(rows, { ...noFilters, search: "analyst" }, "asc"))).toEqual(["staff-2"]);
    expect(ids(filterAccessRows(rows, { ...noFilters, departmentId: "dept-finance" }, "asc"))).toEqual(["staff-2"]);
    const byRole = filterAccessRows(rows, { ...noFilters, roleId: "role-ops-staff" }, "asc");
    const opsStaff = store.staff.filter((member) => member.departmentRoleId === "role-ops-staff");
    expect(ids(byRole).sort()).toEqual(["staff-3", "staff-clerk", "staff-records"]);
    expect(ids(byRole)).toEqual(opsStaff.sort((a, b) => a.displayName.localeCompare(b.displayName)).map((member) => member.id));
    expect(filterAccessRows(rows, { ...noFilters, status: "active" }, "asc").some((row) => row.kind === "account")).toBe(false);
  });

  it("hides seller-only accounts but keeps an employee who also sells", () => {
    const seller: Account = {
      ...store.accounts.find((account) => account.id === "acct-pending")!,
      id: "acct-seller",
      displayName: "Manny Seller",
      roleIds: ["sm"],
      status: "pending",
    };
    const employeeSeller: Account = {
      ...store.accounts.find((account) => account.id === "acct-hr")!,
      roleIds: ["hr", "sm"],
    };
    const accounts = [...store.accounts.filter((account) => account.id !== "acct-hr"), seller, employeeSeller];
    const policies: AccountPolicies = {
      creatableRoles: [],
      accounts: { ...accountPolicies.accounts, "acct-seller": policy(false) },
    };

    const rows = buildAccessRows(store.staff, accounts, policies, staffPolicies, true);

    // A seller-only sign-in is managed in Sales Network, so it has no staff row.
    expect(ids(rows)).not.toContain("acct-seller");
    // An ordinary account-only sign-in still shows.
    expect(ids(rows)).toContain("acct-pending");
    // An employee who also sells keeps exactly one employee row.
    expect(rows.filter((row) => row.id === "staff-1")).toHaveLength(1);
    expect(rows.find((row) => row.id === "staff-1")?.kind).toBe("employee");
    // The hidden pending seller does not inflate Pending Approvals.
    expect(countPendingRows(rows)).toBe(1);
  });

  it("keeps an account-only sign-in that holds a seller role together with another role", () => {
    const mixed: Account = {
      ...store.accounts.find((account) => account.id === "acct-pending")!,
      id: "acct-admin-seller",
      displayName: "Admin Who Sells",
      roleIds: ["admin", "sm"],
    };
    const policies: AccountPolicies = {
      creatableRoles: [],
      accounts: { ...accountPolicies.accounts, "acct-admin-seller": policy(false) },
    };

    const rows = buildAccessRows(store.staff, [...store.accounts, mixed], policies, staffPolicies, true);

    expect(ids(rows)).toContain("acct-admin-seller");
  });

  it("sorts by display name in either direction", () => {
    const rows = buildAccessRows(store.staff, store.accounts, accountPolicies, staffPolicies, true);
    const asc = filterAccessRows(rows, noFilters, "asc");
    const desc = filterAccessRows(rows, noFilters, "desc");
    // Compare names: rows with the same display name keep their relative order in both directions.
    const names = (list: typeof rows) => list.map(accessRowName);
    expect(names(asc)).toEqual([...names(asc)].sort((a, b) => a.localeCompare(b)));
    expect(names(desc)).toEqual(names(asc).reverse());
  });
});

describe("parseAccessChip", () => {
  it("accepts the four directory views and falls back to all", () => {
    for (const value of ["all", "employees", "account", "pending"] as const) expect(parseAccessChip(value)).toBe(value);
    for (const value of [null, "", "accounts", "ACCOUNT", "pending ", "x"]) expect(parseAccessChip(value)).toBe("all");
  });
});
