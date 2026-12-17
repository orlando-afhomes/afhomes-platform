// @vitest-environment node
// Manual and workflow account role changes with persistent Super Administrator approval (emulators).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("account role approvals (emulators)", () => {
  let org: typeof import("@/server/services/organization");
  let approvals: typeof import("@/server/services/role-approval");
  let common: typeof import("@/server/services/common");
  let auditTypes: typeof import("@/modules/audit/types");
  let db: typeof import("@/server/db");
  let auth: typeof import("@/server/auth/actor");
  let sessionRoute: typeof import("@/app/api/v1/session/route");
  let superAdmin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let admin: typeof superAdmin;
  let clerk: typeof superAdmin;
  let targetId: string;
  const customRoleIds: string[] = [];
  const suffix = Date.now();
  const customKey = (id: string) => `custom:${id}`;

  const signIn = async (identityId: string) => {
    const cookie = await sessionCookieFor(sessionRoute.POST, account(identityId).email, account(identityId).password);
    return (await auth.resolveActorFromSessionCookie(cookie))!;
  };

  beforeAll(async () => {
    org = await import("@/server/services/organization");
    approvals = await import("@/server/services/role-approval");
    common = await import("@/server/services/common");
    auditTypes = await import("@/modules/audit/types");
    db = await import("@/server/db");
    auth = await import("@/server/auth/actor");
    sessionRoute = await import("@/app/api/v1/session/route");
    [superAdmin, admin, clerk] = await Promise.all([
      signIn("sample-super-orlando"),
      signIn("sample-admin"),
      signIn("sample-clerk"),
    ]);
    targetId = common.newId();
    const email = `role-approval-${suffix}@afhomes.local`;
    await db.dbWrite(
      "mutation($d: UserAccount_Data!) { userAccount_insert(data: $d) }",
      { d: { id: targetId, email, displayName: "Role Approval Target", status: "active", portal: "staff" } },
    );
    await db.dbWrite("mutation($id: UUID!) { userRoleApproval_deleteMany(where: { userId: { eq: $id } }) }", { id: targetId }).catch(() => undefined);
    await db.dbWrite("mutation($id: UUID!) { roleAssignment_deleteMany(where: { userId: { eq: $id } }) }", { id: targetId }).catch(() => undefined);
  }, 60_000);

  afterAll(async () => {
    if (targetId) {
      await db.dbWrite("mutation($id: UUID!) { accountStatusEvent_deleteMany(where: { accountId: { eq: $id } }) }", { id: targetId }).catch(() => undefined);
      await db.dbWrite("mutation($id: UUID!) { userRoleApproval_deleteMany(where: { userId: { eq: $id } }) }", { id: targetId }).catch(() => undefined);
      await db.dbWrite("mutation($id: UUID!) { roleAssignment_deleteMany(where: { userId: { eq: $id } }) }", { id: targetId }).catch(() => undefined);
      await db.dbWrite("mutation($id: UUID!) { userAccount_delete(id: $id) }", { id: targetId }).catch(() => undefined);
    }
    for (const id of customRoleIds) {
      await db.dbWrite("mutation($id: UUID!) { customRole_delete(id: $id) }", { id }).catch(() => undefined);
    }
  });

  it("holds a manual system role assignment and removal for Super Administrator approval", async () => {
    await expect(org.assignAccountRole(clerk, targetId, "hr")).rejects.toMatchObject({ status: 403 });

    const pending = await org.assignAccountRole(admin, targetId, "hr");
    expect(pending.pendingApproval).toBe(true);
    expect(pending.approval).toMatchObject({
      userId: targetId,
      role: "hr",
      action: "assign",
      status: "pending",
      source: "manual",
      baseStatus: null,
      baseRoleVersion: expect.any(Number),
      requestedById: admin.userId,
    });
    expect(pending.account.roleIds).not.toContain("hr");

    const board = await approvals.getRoleApprovalBoard(superAdmin);
    expect(board.isSuperAdmin).toBe(true);
    expect(board.approvals.some((item) => item.id === pending.approval?.id && item.status === "pending")).toBe(true);
    expect((await approvals.getRoleApprovalBoard(admin)).canRequest).toBe(true);

    await expect(org.assignAccountRole(admin, targetId, "hr")).rejects.toMatchObject({ status: 409, code: "pending_request_exists" });
    await expect(approvals.decideRoleApproval(admin, pending.approval!.id, "approve")).rejects.toMatchObject({ status: 403 });

    const approved = await approvals.decideRoleApproval(superAdmin, pending.approval!.id, "approve");
    expect(approved).toMatchObject({ status: "approved", decidedById: superAdmin.userId });
    expect((await org.getAccount(superAdmin, targetId)).roleIds).toContain("hr");

    const audits = await db.dbRead<{ auditEvents: Array<{ action: string }> }>(
      "query($id: String!) { auditEvents(where: { entityId: { eq: $id } }) { action } }",
      { id: targetId },
    );
    expect(audits.auditEvents.map((event) => event.action)).toEqual(expect.arrayContaining([
      auditTypes.AUDIT_ACTIONS.ACCOUNT_ROLE_CHANGE_REQUESTED,
      auditTypes.AUDIT_ACTIONS.ACCOUNT_ROLE_CHANGE_APPROVED,
      auditTypes.AUDIT_ACTIONS.ACCOUNT_ROLE_ASSIGNED,
    ]));

    const removal = await org.revokeAccountRole(admin, targetId, "hr");
    expect(removal.pendingApproval).toBe(true);
    expect(removal.approval).toMatchObject({ action: "remove", baseStatus: "active", status: "pending" });
    expect((await org.getAccount(superAdmin, targetId)).roleIds).toContain("hr");
    await approvals.decideRoleApproval(superAdmin, removal.approval!.id, "approve");
    expect((await org.getAccount(superAdmin, targetId)).roleIds).not.toContain("hr");
  });

  it("refuses an old removal after revocation and reassignment restore the same status", async () => {
    await org.assignAccountRole(superAdmin, targetId, "hr");
    const pending = await org.revokeAccountRole(admin, targetId, "hr");
    await org.revokeAccountRole(superAdmin, targetId, "hr");
    await org.assignAccountRole(superAdmin, targetId, "hr");
    try {
      await expect(approvals.decideRoleApproval(superAdmin, pending.approval!.id, "approve"))
        .rejects.toMatchObject({ code: "stale_role_assignment" });
      expect((await org.getAccount(superAdmin, targetId)).roleIds).toContain("hr");
      await expect(approvals.decideRoleApproval(superAdmin, pending.approval!.id, "reject"))
        .resolves.toMatchObject({ status: "rejected" });
    } finally {
      if ((await org.getAccount(superAdmin, targetId)).roleIds.includes("hr")) await org.revokeAccountRole(superAdmin, targetId, "hr");
    }
  });

  it("handles custom role requests and refuses approval after the custom role version changes", async () => {
    const roleId = common.newId();
    customRoleIds.push(roleId);
    const name = `Role Approval Custom ${suffix}`;
    await db.dbWrite(
      "mutation($d: CustomRole_Data!) { customRole_insert(data: $d) }",
      { d: { id: roleId, name, grants: ["crud:dashboard:view"], status: "active", version: 1, createdById: superAdmin.userId, updatedById: superAdmin.userId } },
    );
    const roleKey = customKey(roleId);

    const pending = await org.assignAccountRole(admin, targetId, roleKey);
    expect(pending.pendingApproval).toBe(true);
    expect(pending.approval).toMatchObject({ role: roleKey, roleName: name, source: "manual", baseRoleVersion: 1, baseStatus: null });

    await db.dbWrite(
      "mutation($id: UUID!, $d: CustomRole_Data!) { customRole_updateMany(where: { id: { eq: $id } }, data: $d) }",
      { id: roleId, d: { version: 2, grants: ["crud:dashboard:view"], updatedById: superAdmin.userId, updatedAt: common.nowIso() } },
    );
    await expect(approvals.decideRoleApproval(superAdmin, pending.approval!.id, "approve")).rejects.toMatchObject({ status: 409, code: "stale_role_assignment" });
    const rejected = await approvals.decideRoleApproval(superAdmin, pending.approval!.id, "reject");
    expect(rejected.status).toBe("rejected");

    const fresh = await org.assignAccountRole(admin, targetId, roleKey);
    expect(fresh.approval).toMatchObject({ baseRoleVersion: 2 });
    await approvals.decideRoleApproval(superAdmin, fresh.approval!.id, "approve");
    const accountAfter = await org.getAccount(superAdmin, targetId);
    expect(accountAfter.roleIds).toContain(roleKey);

    // Super Administrator changes apply directly for custom roles too.
    const directRemove = await org.revokeAccountRole(superAdmin, targetId, roleKey);
    expect(directRemove.pendingApproval).toBe(false);
    expect((await org.getAccount(superAdmin, targetId)).roleIds).not.toContain(roleKey);
    const directAssign = await org.assignAccountRole(superAdmin, targetId, roleKey);
    expect(directAssign.pendingApproval).toBe(false);
    expect((await org.getAccount(superAdmin, targetId)).roleIds).toContain(roleKey);
    await org.revokeAccountRole(superAdmin, targetId, roleKey);
  });

  it("requires a fresh request after the saved System role version changes", async () => {
    const pending = await org.assignAccountRole(admin, targetId, "hr");
    const stored = await db.dbRead<{ systemRoleAccesses: Array<{ id: string; version: number }> }>(
      'query { systemRoleAccesses(where: { role: { eq: "hr" } }) { id version } }',
    );
    const previous = stored.systemRoleAccesses[0];
    const id = previous?.id ?? common.newId();
    try {
      if (previous) {
        await db.dbWrite('mutation($id: UUID!, $v: Int!) { systemRoleAccess_update(id: $id, data: { version: $v }) }', { id, v: previous.version + 1 });
      } else {
        await db.dbWrite('mutation($id: UUID!) { systemRoleAccess_insert(data: { id: $id, role: "hr", grants: [], version: 1 }) }', { id });
      }
      await expect(approvals.decideRoleApproval(superAdmin, pending.approval!.id, "approve")).rejects.toMatchObject({ code: "stale_role_assignment" });
      expect((await org.getAccount(superAdmin, targetId)).roleIds).not.toContain("hr");
    } finally {
      if (previous) {
        await db.dbWrite('mutation($id: UUID!, $v: Int!) { systemRoleAccess_update(id: $id, data: { version: $v }) }', { id, v: previous.version });
      } else {
        await db.dbWrite('mutation($id: UUID!) { systemRoleAccess_delete(id: $id) }', { id });
      }
    }
  });

  it("allows rejecting but not approving a legacy manual request without an assignment version", async () => {
    const id = common.newId();
    const snapshot = await approvals.loadSystemSnapshot("clerk", admin);
    await db.dbWrite("mutation($d: UserRoleApproval_Data!) { userRoleApproval_insert(data: $d) }", {
      d: { id, userId: targetId, role: "clerk", action: "assign", source: "manual", baseRoleVersion: snapshot.version, baseRoleGrants: snapshot.grants, requestedById: admin.userId },
    });
    await expect(approvals.decideRoleApproval(superAdmin, id, "approve")).rejects.toMatchObject({ code: "stale_role_assignment" });
    await expect(approvals.decideRoleApproval(superAdmin, id, "reject")).resolves.toMatchObject({ status: "rejected" });
  });

  it("leaves a legacy workflow request pending until it is explicitly rejected", async () => {
    const id = common.newId();
    await db.dbWrite("mutation($d: UserRoleApproval_Data!) { userRoleApproval_insert(data: $d) }", {
      d: { id, userId: targetId, role: "clerk", action: "assign", source: "workflow", requestedById: admin.userId },
    });
    await expect(approvals.decideRoleApproval(superAdmin, id, "approve")).rejects.toMatchObject({ code: "requester_ineligible" });
    expect((await org.getAccount(superAdmin, targetId)).roleIds).not.toContain("clerk");
    await expect(approvals.decideRoleApproval(superAdmin, id, "reject")).resolves.toMatchObject({ status: "rejected" });
  });

  it("advances the assignment versions when account removal ends its roles", async () => {
    await org.assignAccountRole(superAdmin, targetId, "hr");
    const read = () => db.dbRead<{ roleAssignments: Array<{ status: string; version: number }> }>(
      'query($id: UUID!) { roleAssignments(where: { userId: { eq: $id }, role: { eq: "hr" } }) { status version } }', { id: targetId },
    );
    const { roleAssignments: [original] } = await read();
    await org.deleteAccount(superAdmin, targetId);
    expect((await read()).roleAssignments).toEqual([{ status: "inactive", version: original.version + 1 }]);
  });
});
