// @vitest-environment node
import { expect, it, vi } from "vitest";
import type { Actor } from "@/server/auth/actor";
import { changeAccountRole } from "@/server/services/role-approval";

const { dbRead, transact } = vi.hoisted(() => ({ dbRead: vi.fn(), transact: vi.fn() }));
vi.mock("@/server/db", async (importOriginal) => ({ ...await importOriginal<typeof import("@/server/db")>(), dbRead, listAll: vi.fn().mockResolvedValue([]) }));
vi.mock("@/server/repositories/organization", async (importOriginal) => ({ ...await importOriginal<typeof import("@/server/repositories/organization")>(), loadAccount: vi.fn().mockResolvedValue({ id: "target", roleIds: [], status: "active" }) }));
vi.mock("@/server/services/common", async (importOriginal) => ({ ...await importOriginal<typeof import("@/server/services/common")>(), transact }));

const superAdmin: Actor = {
  userId: "super", portal: "admin", accountStatus: "active",
  identity: { id: "super", displayName: "Approver", roles: ["super_admin"], status: "active", memberId: null, branchId: null },
};

it("inserts a new assignment rather than overwriting an assignment that appears before the write", async () => {
  dbRead.mockImplementation((query: string) => {
    if (query.includes("roleAssignments")) return { roleAssignments: [] };
    if (query.includes("systemRoleAccesses")) return { systemRoleAccesses: [] };
    throw new Error("Unexpected read");
  });
  transact.mockResolvedValue(undefined);
  await expect(changeAccountRole(superAdmin, "target", "hr", "assign")).resolves.toMatchObject({ pendingApproval: false });
  expect(transact.mock.lastCall?.[1].fields).toMatch(/assignment: roleAssignment_insert\b/);
});

it("compares and advances the observed version when reactivating an assignment", async () => {
  dbRead.mockImplementation((query: string) => {
    if (query.includes("roleAssignments")) return { roleAssignments: [{ role: "hr", status: "inactive", version: 7 }] };
    if (query.includes("systemRoleAccesses")) return { systemRoleAccesses: [] };
    throw new Error("Unexpected read");
  });
  await changeAccountRole(superAdmin, "target", "hr", "assign");
  const write = transact.mock.lastCall?.[1];
  expect(write.fields).toMatch(/roleAssignment_updateMany\(where: [^\n]+version: \{ eq: \$assignmentVersion \}[^\n]+version_update: \{ inc: 1 \}[^\n]+STALE_ROLE_ASSIGNMENT/);
  expect(write.variables.assignmentVersion).toBe(7);
});
