// @vitest-environment node
// Custom role catalog CRUD and delegated edit approval (emulators).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("custom roles catalog (emulators)", () => {
  let auth: typeof import("@/server/auth/actor");
  let customRoles: typeof import("@/server/services/custom-roles");
  let db: typeof import("@/server/db");
  let sessionRoute: typeof import("@/app/api/v1/session/route");
  let superAdmin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let editorRoleId: string | null = null;
  let adminId: string | null = null;
  const createdIds: string[] = [];

  const uidFor = async (email: string) => {
    const result = await db.dbRead<{ userAccounts: Array<{ id: string; firebaseUid: string | null }> }>(
      `query($email: String!) { userAccounts(where: { email: { eq: $email } }, limit: 1) { id firebaseUid } }`,
      { email },
    );
    const row = result.userAccounts[0];
    if (!row?.firebaseUid) throw new Error(`No Firebase uid for ${email}`);
    adminId = adminId ?? row.id;
    return { uid: row.firebaseUid, id: row.id };
  };

  beforeAll(async () => {
    auth = await import("@/server/auth/actor");
    customRoles = await import("@/server/services/custom-roles");
    db = await import("@/server/db");
    sessionRoute = await import("@/app/api/v1/session/route");
    const superCookie = await sessionCookieFor(sessionRoute.POST, account("sample-super-orlando").email, account("sample-super-orlando").password);
    superAdmin = (await auth.resolveActorFromSessionCookie(superCookie))!;
  }, 60_000);

  afterAll(async () => {
    for (const id of createdIds) {
      await db.dbWrite("mutation($id: UUID!) { roleAccessRequest_deleteMany(where: { targetId: { eq: $id } }) }", { id }).catch(() => undefined);
    }
    if (adminId && editorRoleId) {
      await db.dbWrite("mutation($userId: UUID!, $role: String!) { roleAssignment_deleteMany(where: { userId: { eq: $userId }, role: { eq: $role } }) }", { userId: adminId, role: `custom:${editorRoleId}` }).catch(() => undefined);
    }
    for (const id of createdIds) {
      await db.dbWrite("mutation($id: UUID!) { customRole_delete(id: $id) }", { id }).catch(() => undefined);
    }
  });

  it("creates, lists, updates, and safely deletes a custom role for a Super Administrator only", async () => {
    const name = `Catalog Custom ${Date.now()}`;
    const created = await customRoles.createCustomRole(superAdmin, { name, grants: ["crud:dashboard:view", "op:commission.payout.early"] });
    createdIds.push(created.id);
    expect(created).toMatchObject({ name, grants: ["crud:dashboard:view", "op:commission.payout.early"], status: "active", version: 1 });

    await expect(customRoles.createCustomRole(superAdmin, { name, grants: ["crud:dashboard:view"] })).rejects.toMatchObject({ status: 409, code: "role_exists" });
    await expect(customRoles.createCustomRole(superAdmin, { name: `${name} X`, grants: ["op:data.purge"] })).rejects.toMatchObject({ status: 403 });

    const noAccess = { ...superAdmin, identity: { ...superAdmin.identity, roles: [], roleAssignments: [], customRoles: [] } };
    await expect(customRoles.updateCustomRole(noAccess, created.id, { version: created.version })).rejects.toMatchObject({ status: 403 });

    const catalog = await customRoles.listCustomRoles(superAdmin);
    expect(catalog.roles.find((role) => role.id === created.id)).toMatchObject({ assignedCount: 0, editable: true });

    const updated = await customRoles.updateCustomRole(superAdmin, created.id, {
      name: `${name} Renamed`,
      grants: ["crud:dashboard:view", "crud:roles:view"],
      version: 1,
    });
    expect(updated).toMatchObject({ name: `${name} Renamed`, version: 2, grants: ["crud:dashboard:view", "crud:roles:view"] });
    await expect(customRoles.updateCustomRole(superAdmin, created.id, { grants: ["crud:dashboard:view"], version: 1 })).rejects.toMatchObject({ status: 409, code: "stale_role_access" });

    await customRoles.deleteCustomRole(superAdmin, created.id);
    const deactivated = await db.dbRead<{ customRole: { status: string; version: number } | null }>("query($id: UUID!) { customRole(id: $id) { status version } }", { id: created.id });
    expect(deactivated.customRole).toMatchObject({ status: "deactivated", version: 3 });
  });

  it("keeps a delegated editor's custom-role change pending until a Super Administrator approves it", async () => {
    const target = await customRoles.createCustomRole(superAdmin, { name: `Delegated Target ${Date.now()}`, grants: ["crud:dashboard:view", "op:commission.payout.early"] });
    createdIds.push(target.id);
    const editorRole = await customRoles.createCustomRole(superAdmin, {
      name: `Editor Capability ${Date.now()}`,
      grants: ["crud:roles:view", "op:organization.roles.access.manage", "op:commission.payout.early"],
    });
    editorRoleId = editorRole.id;
    createdIds.push(editorRole.id);
    const admin = await uidFor(account("sample-admin").email);
    await db.dbWrite(
      "mutation($d: RoleAssignment_Data!) { roleAssignment_insert(data: $d) }",
      { d: { userId: admin.id, role: `custom:${editorRole.id}`, status: "active" } },
    );
    const editor = (await auth.loadActorByUid(admin.uid))!;

    await expect(customRoles.createCustomRole(editor, { name: `Blocked ${Date.now()}`, grants: ["crud:dashboard:view"] })).rejects.toMatchObject({ status: 403 });
    await expect(customRoles.updateCustomRole(editor, editorRole.id, { grants: ["crud:roles:view"], version: editorRole.version })).rejects.toMatchObject({ status: 403 });

    const proposed = ["crud:dashboard:view"];
    const pending = await customRoles.updateCustomRole(editor, target.id, { grants: proposed, version: target.version });
    expect(pending.pendingApproval).toBe(true);
    const unchanged = await db.dbRead<{ customRole: { grants: string[]; version: number } | null }>("query($id: UUID!) { customRole(id: $id) { grants version } }", { id: target.id });
    expect(unchanged.customRole).toMatchObject({ grants: ["crud:dashboard:view", "op:commission.payout.early"], version: 1 });

    const request = (await customRoles.listCustomRoles(superAdmin)).requests.find((item) => item.targetId === target.id && item.status === "pending")!;
    expect(request).toMatchObject({ targetType: "custom", requestedById: editor.userId });
    await expect(customRoles.decideCustomRoleRequest(editor, request.id, "approve")).rejects.toMatchObject({ status: 403 });
    const applied = await customRoles.decideCustomRoleRequest(superAdmin, request.id, "approve");
    expect(applied.status).toBe("approved");
    const updated = await db.dbRead<{ customRole: { grants: string[]; version: number } | null }>("query($id: UUID!) { customRole(id: $id) { grants version } }", { id: target.id });
    expect(updated.customRole).toMatchObject({ grants: proposed, version: 2 });

    const second = await customRoles.updateCustomRole(editor, target.id, { grants: ["crud:dashboard:view", "crud:roles:view"], version: 2 });
    expect(second.pendingApproval).toBe(true);
    const staleRequest = (await customRoles.listCustomRoles(superAdmin)).requests.find((item) => item.targetId === target.id && item.status === "pending")!;
    await customRoles.updateCustomRole(superAdmin, target.id, { grants: ["crud:dashboard:view", "op:commission.payout.early"], version: 2 });
    await expect(customRoles.decideCustomRoleRequest(superAdmin, staleRequest.id, "approve")).rejects.toMatchObject({ status: 409, code: "stale_role_access" });
    expect(await customRoles.decideCustomRoleRequest(superAdmin, staleRequest.id, "reject")).toMatchObject({ status: "rejected" });
  });
});
