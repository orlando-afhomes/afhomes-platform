// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Account, AccountStatus } from "@/modules/accounts/types";
import type { DevRole } from "@/modules/identity/types";
import type { StaffMember } from "@/modules/organization/types";
import type { Actor } from "@/server/auth/actor";
import { getAccountPolicies, listStaffPolicies, updateAccount, updateAccountStatus, updateLinkedAccountStatus, updateStaff } from "@/server/services/organization";

const { loadAccount, loadAccounts, loadStaff, loadStaffMember, loadStaffForAccount, loadStaffProfile, listAll, transact } = vi.hoisted(() => ({
  loadAccount: vi.fn(), loadAccounts: vi.fn(), loadStaff: vi.fn(), loadStaffMember: vi.fn(), loadStaffForAccount: vi.fn(),
  loadStaffProfile: vi.fn(), listAll: vi.fn(), transact: vi.fn(),
}));
vi.mock("@/server/repositories/organization", async (original) => ({
  ...await original<typeof import("@/server/repositories/organization")>(),
  loadAccount, loadAccounts, loadStaff, loadStaffMember, loadStaffForAccount,
}));
vi.mock("@/server/db", async (original) => ({ ...await original<typeof import("@/server/db")>(), listAll }));
vi.mock("@/server/storage", async (original) => ({ ...await original<typeof import("@/server/storage")>(), loadStaffProfile }));
vi.mock("@/server/services/common", async (original) => ({ ...await original<typeof import("@/server/services/common")>(), transact }));

const account: Account = {
  id: "login", displayName: "Employee", email: "employee@example.test", roleIds: [], status: "pending", departmentId: null, createdAt: "2026-12-16",
};
const staff: StaffMember = {
  id: "staff", displayName: account.displayName, email: account.email, position: "Clerk", status: "active", departmentId: null,
  createdAt: account.createdAt, avatarUrl: null, accountId: account.id,
};

function actor(role: DevRole): Actor {
  return {
    userId: role, portal: "staff", accountStatus: "active",
    identity: { id: role, displayName: role, roles: [role], status: "active", memberId: null, branchId: null,
      roleAccess: { [role]: ["crud:staff:edit", "crud:accounts:edit"] } },
  };
}

function fixture({ status = "pending", roleIds = [], linked = true, sellerLink = false, portal = "staff", approvedAccreditation = false }: {
  status?: AccountStatus; roleIds?: string[]; linked?: boolean; sellerLink?: boolean; portal?: string; approvedAccreditation?: boolean;
} = {}) {
  const target = { ...account, status, roleIds };
  loadAccount.mockResolvedValue(target);
  loadAccounts.mockResolvedValue([target]);
  loadStaff.mockResolvedValue(linked ? [staff] : []);
  loadStaffMember.mockResolvedValue(linked ? staff : null);
  loadStaffForAccount.mockResolvedValue(linked ? staff : null);
  loadStaffProfile.mockResolvedValue(null);
  listAll.mockImplementation(async (field: string) => {
    if (field !== "userAccounts") throw new Error(`Unexpected list ${field}`);
    return [{ id: account.id, portal, staff: linked ? { status: staff.status } : null, member: sellerLink ? { accreditations_on_member: approvedAccreditation ? [{ id: "accreditation" }] : [] } : null }];
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  fixture();
});

async function availableApprovals(role: DevRole) {
  const approver = actor(role);
  const linked = (await listStaffPolicies(approver))[staff.id]?.linkedAccount;
  const direct = (await getAccountPolicies(approver)).accounts[account.id];
  return { staff: linked?.allowedStatuses.includes("active") ?? false, accounts: direct.allowedStatuses.includes("active") };
}

describe("account activation approval policy", () => {
  it.each(["pending", "suspended", "deactivated"] as const)("does not offer approval of a %s account to an ordinary editor", async (status) => {
    fixture({ status });
    expect(await availableApprovals("clerk")).toEqual({ staff: false, accounts: false });
  });

  it.each(["admin", "super_admin", "hr"] as const)("offers office staff approval to %s", async (role) => {
    expect(await availableApprovals(role)).toEqual({ staff: true, accounts: true });
  });

  it.each([
    { roleIds: ["admin"] }, { roleIds: ["super_admin"] }, { roleIds: ["ost"] }, { sellerLink: true }, { portal: "sales" }, { portal: "admin" }, { linked: false },
  ])("does not offer HR approval for a non-office or protected account: %j", async (target) => {
    fixture(target);
    expect(await availableApprovals("hr")).toEqual({ staff: false, accounts: false });
  });

  it("only offers approval of a protected Super Administrator in Accounts to a Super Administrator", async () => {
    fixture({ roleIds: ["super_admin"] });
    expect(await availableApprovals("admin")).toEqual({ staff: false, accounts: false });
    expect(await availableApprovals("super_admin")).toEqual({ staff: false, accounts: true });
  });

  it.each(["admin", "super_admin"] as const)("does not offer %s initial approval of an unaccredited seller-only login", async (role) => {
    fixture({ sellerLink: true, portal: "sales", linked: false });
    expect(await availableApprovals(role)).toEqual({ staff: false, accounts: false });
  });

  it("allows initial approval once a linked seller has approved accreditation", async () => {
    fixture({ roleIds: ["ost"], sellerLink: true, approvedAccreditation: true });
    expect(await availableApprovals("admin")).toEqual({ staff: true, accounts: true });
    await expect(updateLinkedAccountStatus(actor("admin"), staff.id, "active")).resolves.toMatchObject({ status: "active" });
    await expect(updateAccountStatus(actor("admin"), account.id, "active")).resolves.toMatchObject({ status: "active" });
  });

  it("keeps ordinary seller reactivation separate from first-time accreditation approval", async () => {
    fixture({ status: "suspended", roleIds: ["ost"], sellerLink: true, portal: "sales", linked: false });
    expect(await availableApprovals("admin")).toEqual({ staff: false, accounts: true });
  });

  it("lets an Administrator approve office access on a mixed login", async () => {
    fixture({ roleIds: ["ost", "clerk"], sellerLink: true });
    expect(await availableApprovals("admin")).toEqual({ staff: true, accounts: true });
  });

  it("still lets an ordinary editor update profile fields without approving activation", async () => {
    const editor = actor("clerk");
    await expect(updateStaff(editor, staff.id, { position: "Office Clerk" })).resolves.toMatchObject({ position: "Office Clerk" });
    fixture({ linked: false });
    await expect(updateAccount(editor, account.id, { displayName: "New Name" })).resolves.toMatchObject({ displayName: "New Name", status: "pending" });
  });

  it.each(["pending", "suspended", "deactivated"] as const)("lets HR record an explicit approval for a %s office staff account", async (status) => {
    fixture({ status });
    await expect(updateLinkedAccountStatus(actor("hr"), staff.id, "active")).resolves.toMatchObject({ status: "active" });
    await expect(updateAccountStatus(actor("hr"), account.id, "active")).resolves.toMatchObject({ status: "active" });
  });
});
