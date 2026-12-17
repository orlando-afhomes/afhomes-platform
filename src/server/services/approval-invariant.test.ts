// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/server/auth/actor";
import { decideRoleApproval } from "@/server/services/role-approval";
import { decideRoleAccessRequest } from "@/server/services/role-access";
import { decideCustomRoleRequest } from "@/server/services/custom-roles";

const { dbRead, dbWrite, listAll } = vi.hoisted(() => ({ dbRead: vi.fn(), dbWrite: vi.fn(), listAll: vi.fn() }));
vi.mock("@/server/db", async (original) => ({ ...await original<typeof import("@/server/db")>(), dbRead, dbWrite, listAll }));
vi.mock("@/server/repositories/organization", async (original) => ({
  ...await original<typeof import("@/server/repositories/organization")>(),
  loadAccount: vi.fn().mockResolvedValue({ id: "target", roleIds: [], status: "active" }),
}));

const approver: Actor = {
  userId: "super", portal: "admin", accountStatus: "active",
  identity: { id: "super", displayName: "Approver", roles: ["super_admin"], status: "active", memberId: null, branchId: null },
};
const helperId = "a".repeat(32);
const customId = "b".repeat(32);
const baseGrants = ["crud:dashboard:view"];
const adminGrants = [...baseGrants, "op:organization.roles.assign.request"];
const helperGrants = ["op:organization.roles.access.manage"];
const accountRow = {
  id: "requester", firebaseUid: "test-uid", displayName: "Requester", status: "active", portal: "staff", member: null, staff: null,
  roleAssignments_on_user: [{ role: "admin", status: "active" }, { role: `custom:${helperId}`, status: "active" }],
};
const systemRoleAccesses = [
  { id: "admin-grid", role: "admin", grants: adminGrants, version: 3 },
  { id: "hr-grid", role: "hr", grants: [], version: 2 },
];
const customRoles = [{ id: helperId, status: "active", grants: helperGrants, version: 4 }];
const customRole = { id: customId, name: "Target", grants: [], status: "active", version: 2 };
const accountRequest = { id: "request", userId: "target", role: "hr", action: "assign", status: "pending", source: "manual", baseStatus: null, baseAssignmentVersion: 0, baseRoleVersion: 2, baseRoleGrants: [], requestedById: "requester" };
let roleAccessRequest: Record<string, unknown>;

beforeEach(() => {
  dbWrite.mockReset().mockResolvedValue({});
  listAll.mockReset().mockImplementation((field: string) => {
    if (field === "roleAccessRequests") return [{ ...roleAccessRequest, status: "approved" }];
    if (field === "customRoles") return customRoles;
    return [];
  });
  dbRead.mockReset().mockImplementation((query: string, variables?: Record<string, unknown>) => {
    if (query.includes("userRoleApproval(")) return { userRoleApproval: accountRequest };
    if (query.includes("roleAccessRequest(")) return { roleAccessRequest };
    if (query.includes("customRole(")) return { customRole };
    if (query.includes("roleAssignments(")) return { roleAssignments: [] };
    if (query.includes("userAccount(") && query.includes("firebaseUid")) return { userAccount: accountRow, systemRoleAccesses, customRoles };
    if (query.includes("userAccounts(")) return { userAccounts: [accountRow] };
    if (query.includes("systemRoleAccesses")) return { systemRoleAccesses: variables?.role ? systemRoleAccesses.filter((row) => row.role === variables.role) : systemRoleAccesses };
    if (query.includes("customRoles(")) return { customRoles };
    if (query.includes("roleAccessVersions")) return { roleAccessVersions: [] };
    throw new Error(`Unexpected read: ${query}`);
  });
});

const paths = [
  { kind: "assignment", decide: decideRoleApproval, write: "assignment: roleAssignment_insert" },
  { kind: "system", decide: decideRoleAccessRequest, write: "access: systemRoleAccess_updateMany" },
  { kind: "custom", decide: decideCustomRoleRequest, write: "role: customRole_updateMany" },
] as const;

describe.each(paths)("$kind decision transaction", ({ kind, decide, write }) => {
  beforeEach(() => {
    roleAccessRequest = { id: "request", targetType: kind, targetId: kind === "custom" ? customId : "hr", status: "pending", proposedGrants: baseGrants, currentGrants: [], baseVersion: 2, requestedById: "requester" };
  });

  it("commits an authorized approval with guards on the current identity and grants before the write", async () => {
    await decide(approver, "request", "approve");
    const [mutation, variables] = dbWrite.mock.lastCall!;
    expect(mutation).toContain("@transaction");
    expect(mutation).toContain(write);
    for (const check of ["superAdminGuard_upsert", "APPROVER_INELIGIBLE", "REQUESTER_INELIGIBLE"]) {
      expect(mutation.indexOf(check)).toBeGreaterThan(0);
      expect(mutation.indexOf(check)).toBeLessThan(mutation.indexOf(write));
    }
    expect(mutation).toMatch(/"super_admin"[^\n]*"active"/);
    expect(mutation).toContain("roleAssignments_on_user");
    expect(mutation).toMatch(/systemRoleAccesses[\s\S]+REQUESTER_INELIGIBLE/);
    expect(mutation).toMatch(/customRoles[\s\S]+REQUESTER_INELIGIBLE/);
    expect(variables).toMatchObject({ approverId: "super", requesterId: "requester" });
  });

  it.each([ ["APPROVER_INELIGIBLE", "approver_ineligible"], ["REQUESTER_INELIGIBLE", "requester_ineligible"] ])("maps a database refusal for %s to a conflict", async (marker, code) => {
    dbWrite.mockRejectedValueOnce(new Error(`${marker} (aborted)`));
    await expect(decide(approver, "request", "approve")).rejects.toMatchObject({ status: 409, code });
    expect(dbWrite).toHaveBeenCalledTimes(1);
  });

  it("requires an active Super Administrator to reject without depending on the requester", async () => {
    dbWrite.mockRejectedValueOnce(new Error("APPROVER_INELIGIBLE (aborted)"));
    await expect(decide(approver, "request", "reject")).rejects.toMatchObject({ status: 409, code: "approver_ineligible" });
    expect(dbWrite.mock.lastCall?.[0]).toMatch(/APPROVER_INELIGIBLE[\s\S]+status: "rejected"/);
    expect(dbWrite.mock.lastCall?.[0]).not.toContain("REQUESTER_INELIGIBLE");
  });
});
