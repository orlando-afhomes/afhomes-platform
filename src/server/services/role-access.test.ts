// @vitest-environment node
// Phase 4: built-in role grids, action gates, safe deletes, delegation and audit on the disposable emulators.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("role access by action (emulators)", () => {
  let auth: typeof import("@/server/auth/actor");
  let org: typeof import("@/server/services/organization");
  let roleAccess: typeof import("@/server/services/role-access");
  let customers: typeof import("@/server/services/customers");
  let catalog: typeof import("@/server/services/catalog-admin");
  let db: typeof import("@/server/db");
  let sessionRoute: typeof import("@/app/api/v1/session/route");
  let superAdmin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let admin: typeof superAdmin;
  const editedRoles: string[] = [];
  let departmentId: string | null = null;
  let tierId: string | null = null;

  const uidFor = async (email: string) => {
    const result = await db.dbRead<{ userAccounts: Array<{ firebaseUid: string | null }> }>(
      `query($email: String!) { userAccounts(where: { email: { eq: $email } }, limit: 1) { firebaseUid } }`,
      { email },
    );
    const uid = result.userAccounts[0]?.firebaseUid;
    if (!uid) throw new Error(`No Firebase uid for ${email}`);
    return uid;
  };

  beforeAll(async () => {
    auth = await import("@/server/auth/actor");
    org = await import("@/server/services/organization");
    roleAccess = await import("@/server/services/role-access");
    customers = await import("@/server/services/customers");
    catalog = await import("@/server/services/catalog-admin");
    db = await import("@/server/db");
    sessionRoute = await import("@/app/api/v1/session/route");
    await db.dbWrite(`mutation { roleAccessRequest_deleteMany(where: { status: { ne: "none" } }) }`).catch(() => undefined);
    await db.dbWrite(`mutation { systemRoleAccess_deleteMany(where: { role: { ne: "" } }) }`).catch(() => undefined);
    await db.dbWrite(`mutation { roleAccessVersion_deleteMany(where: { key: { ne: "" } }) }`).catch(() => undefined);
    const superCookie = await sessionCookieFor(sessionRoute.POST, account("sample-super-orlando").email, account("sample-super-orlando").password);
    const adminCookie = await sessionCookieFor(sessionRoute.POST, account("sample-admin").email, account("sample-admin").password);
    superAdmin = (await auth.resolveActorFromSessionCookie(superCookie))!;
    admin = (await auth.resolveActorFromSessionCookie(adminCookie))!;
  }, 60_000);

  afterAll(async () => {
    if (editedRoles.length > 0) {
      await db.dbWrite(`mutation($roles: [String!]!) { systemRoleAccess_deleteMany(where: { role: { in: $roles } }) }`, { roles: editedRoles }).catch(() => undefined);
    }
    if (tierId) await db.dbWrite(`mutation($key: String!) { tierLevel_deleteMany(where: { key: { eq: $key } }) }`, { key: tierId }).catch(() => undefined);
    if (departmentId) await db.dbWrite(`mutation($id: UUID!) { department_delete(id: $id) }`, { id: departmentId }).catch(() => undefined);
    await db.dbWrite(`mutation { roleAccessRequest_deleteMany(where: { requestedById: { ne: "none" } }) }`).catch(() => undefined);
    await db.dbWrite(`mutation { roleAccessVersion_deleteMany(where: { key: { eq: "role-access" } }) }`).catch(() => undefined);
  });

  it("shows day-one defaults until a built-in grid is saved", async () => {
    const list = await roleAccess.listBuiltInRoleAccess(superAdmin);
    const hr = list.roles.find((role) => role.role === "hr")!;
    expect(hr.saved).toBe(false);
    expect(hr.version).toBe(0);
    expect(hr.grants).toContain("crud:staff:create");
    expect(hr.grants).toContain("op:organization.staff.manage");
    expect(list.roles.find((role) => role.role === "super_admin")?.locked).toBe(true);
  });

  it("applies a saved built-in role on the next request and writes the old and new boxes to audit", async () => {
    const before = await roleAccess.listBuiltInRoleAccess(superAdmin);
    const hr = before.roles.find((role) => role.role === "hr")!;
    const saved = await roleAccess.saveBuiltInRoleAccess(superAdmin, "hr", {
      grants: ["crud:dashboard:view", "crud:staff:view"],
      version: hr.version,
    });
    editedRoles.push("hr");
    expect(saved.saved).toBe(true);
    expect(saved.version).toBe(1);

    const reloaded = await auth.loadActorByUid(await uidFor(account("sample-hr").email));
    expect(reloaded).not.toBeNull();
    expect(roleAccess.canEditBuiltInRole(reloaded!, "hr")).toBe(false);
    await expect(org.createStaff(reloaded!, {
      displayName: "Blocked HR Employee", position: "Tester", email: `blocked-hr-${Date.now()}@afhomes.local`,
    })).rejects.toMatchObject({ status: 403 });

    const audits = await db.dbRead<{ auditEvents: Array<{ module: string; action: string; details: Record<string, string> | null }> }>(
      `query { auditEvents(where: { action: { eq: "ROLE_UPDATED" }, entityType: { eq: "system-role" }, entityId: { eq: "hr" } }) { module action details } }`,
    );
    const savedEvent = audits.auditEvents.find((event) => event.details?.newValue === "crud:dashboard:view,crud:staff:view");
    expect(savedEvent).toBeTruthy();
    // The audit module must be a real AuditModule; "roles" (the module id) is not one
    // and crashed the notification shell when the page refetched the event.
    expect(savedEvent?.module).toBe("organization");
    expect(savedEvent?.details?.previousValue).toContain("crud:staff:create");
  });

  it("gives a View-only role 403 on create, edit and delete even when the old operation is still held", async () => {
    const before = await roleAccess.listBuiltInRoleAccess(superAdmin);
    const current = before.roles.find((role) => role.role === "clerk")!;
    await roleAccess.saveBuiltInRoleAccess(superAdmin, "clerk", {
      // Keep the old operation so only the new box can refuse the action.
      grants: ["crud:dashboard:view", "crud:customers:view", "op:customers.draft"],
      version: current.version,
    });
    editedRoles.push("clerk");

    const reloaded = (await auth.loadActorByUid(await uidFor(account("sample-clerk").email)))!;
    expect(reloaded.identity.roleAccess?.clerk).toContain("crud:customers:view");
    await expect(customers.createCustomerDraft(reloaded, {} as never)).rejects.toMatchObject({ status: 403 });
    await expect(customers.updateCustomerDraft(reloaded, "00000000000000000000000000000000", {} as never)).rejects.toMatchObject({ status: 403 });
    await expect(customers.discardCustomerDraft(reloaded, "00000000000000000000000000000000")).rejects.toMatchObject({ status: 403 });
  });

  it("lets a granted Departments Create box pass the legacy CRUD operation", async () => {
    const before = await roleAccess.listBuiltInRoleAccess(superAdmin);
    const current = before.roles.find((role) => role.role === "clerk")!;
    await roleAccess.saveBuiltInRoleAccess(superAdmin, "clerk", {
      grants: ["crud:dashboard:view", "crud:departments:view", "crud:departments:create"],
      version: current.version,
    });
    editedRoles.push("clerk");

    const reloaded = (await auth.loadActorByUid(await uidFor(account("sample-clerk").email)))!;
    const department = await org.createDepartment(reloaded, { name: `Phase 4 Delegated ${Date.now()}` });
    departmentId = department.id;
    expect(department.id).toBeTruthy();
  });

  it("lets a granted Staff Create box pass the ordinary action", async () => {
    const before = await roleAccess.listBuiltInRoleAccess(superAdmin);
    const current = before.roles.find((role) => role.role === "clerk")!;
    await roleAccess.saveBuiltInRoleAccess(superAdmin, "clerk", {
      grants: ["crud:dashboard:view", "crud:staff:view", "crud:staff:create"],
      version: current.version,
    });
    editedRoles.push("clerk");

    const reloaded = (await auth.loadActorByUid(await uidFor(account("sample-clerk").email)))!;
    const email = `phase4-staff-${Date.now()}@afhomes.local`;
    const staff = await org.createStaff(reloaded, { displayName: "Phase 4 Staff", position: "Tester", email });
    expect(staff.id).toBeTruthy();
    await db.dbWrite(`mutation($email: String!) { staffMember_deleteMany(where: { email: { eq: $email } }) }`, { email });
  });

  it("keeps the Administrator out of the Super Administrator and Administrator grids", async () => {
    const before = await roleAccess.listBuiltInRoleAccess(superAdmin);
    const finance = before.roles.find((role) => role.role === "finance")!;
    await expect(roleAccess.saveBuiltInRoleAccess(admin, "super_admin", { grants: [], version: 0 })).rejects.toMatchObject({ status: 403 });
    await expect(roleAccess.saveBuiltInRoleAccess(admin, "admin", { grants: [], version: 0 })).rejects.toMatchObject({ status: 403 });
    await expect(roleAccess.saveBuiltInRoleAccess(admin, "finance", {
      grants: [...finance.grants, "op:vip-products.approve"],
      version: finance.version,
    })).rejects.toMatchObject({ status: 403 });
  });

  it("refuses an Administrator without delegated role-access authority", async () => {
    const before = await roleAccess.listBuiltInRoleAccess(superAdmin);
    const finance = before.roles.find((role) => role.role === "finance")!;
    expect(finance.grants).toContain("op:finance.reconcile");
    await expect(roleAccess.saveBuiltInRoleAccess(admin, "finance", {
      grants: [...finance.grants, "crud:departments:view"],
      version: finance.version,
    })).rejects.toMatchObject({ status: 403 });
  });

  it("turns the Delete box into safe archive actions, never a hard delete", async () => {
    const department = await org.createDepartment(superAdmin, { name: `Phase 4 Safe Delete ${Date.now()}`, description: "Temporary" });
    departmentId = department.id;

    await org.deleteDepartment(superAdmin, department.id);
    const deletedDepartment = await db.dbRead<{ department: { status: string } | null }>(`query($id: UUID!) { department(id: $id) { status } }`, { id: department.id });
    expect(deletedDepartment.department?.status).toBe("deactivated");

    const level = await catalog.createTierLevel(superAdmin, { name: `Phase 4 Level ${Date.now()}`, colorKey: "neutral" });
    tierId = level.id;
    await catalog.deleteTierLevel(superAdmin, level.id);
    const deletedLevel = await db.dbRead<{ tierLevels: Array<{ status: string }> }>(`query($key: String!) { tierLevels(where: { key: { eq: $key } }) { status } }`, { key: level.id });
    expect(deletedLevel.tierLevels[0]?.status).toBe("inactive");
  });

  it("refuses simultaneous removals that would leave no approval holder", async () => {
    const before = await roleAccess.listBuiltInRoleAccess(superAdmin);
    const finance = before.roles.find((role) => role.role === "finance")!;
    const staffAdmin = before.roles.find((role) => role.role === "admin")!;
    const results = await Promise.allSettled([
      roleAccess.saveBuiltInRoleAccess(superAdmin, "finance", {
        grants: finance.grants.filter((grant) => grant !== "op:finance.verify"),
        version: finance.version,
      }),
      roleAccess.saveBuiltInRoleAccess(superAdmin, "admin", {
        grants: staffAdmin.grants.filter((grant) => grant !== "op:finance.verify"),
        version: staffAdmin.version,
      }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ status: 409 });
    const after = await roleAccess.listBuiltInRoleAccess(superAdmin);
    const holders = after.roles.filter((role) => (role.role === "finance" || role.role === "admin") && role.grants.includes("op:finance.verify"));
    expect(holders.length).toBeGreaterThanOrEqual(1);
    await db.dbWrite(`mutation($roles: [String!]!) { systemRoleAccess_deleteMany(where: { role: { in: $roles } }) }`, { roles: ["finance", "admin"] });
  });

  it("refuses one of two simultaneous saves to the same role", async () => {
    const before = await roleAccess.listBuiltInRoleAccess(superAdmin);
    const finance = before.roles.find((role) => role.role === "finance")!;
    const results = await Promise.allSettled([
      roleAccess.saveBuiltInRoleAccess(superAdmin, "finance", {
        grants: [...finance.grants, "crud:departments:view"],
        version: finance.version,
      }),
      roleAccess.saveBuiltInRoleAccess(superAdmin, "finance", {
        grants: [...finance.grants, "crud:roles:view"],
        version: finance.version,
      }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ status: 409, code: "stale_role_access" });
    editedRoles.push("finance");
  });

  it("keeps a delegated editor's role change pending until a Super Administrator approves it", async () => {
    const before = await roleAccess.listBuiltInRoleAccess(superAdmin);
    const finance = before.roles.find((role) => role.role === "finance")!;
    await roleAccess.saveBuiltInRoleAccess(superAdmin, "finance", {
      grants: [...finance.grants, "op:organization.roles.access.manage", "op:sales.viewAll"],
      version: finance.version,
    });
    editedRoles.push("finance");
    const editor = (await auth.loadActorByUid(await uidFor(account("sample-finance").email)))!;
    const clerk = (await roleAccess.listBuiltInRoleAccess(editor)).roles.find((role) => role.role === "clerk")!;
    const proposed = [...clerk.grants, "op:commission.payout.early"];
    const pending = await roleAccess.saveBuiltInRoleAccess(editor, "clerk", {
      grants: proposed,
      version: clerk.version,
    });
    editedRoles.push("clerk");
    expect(pending.pendingApproval).toBe(true);
    const stillCurrent = (await roleAccess.listBuiltInRoleAccess(superAdmin)).roles.find((role) => role.role === "clerk")!;
    expect(stillCurrent.saved).toBe(clerk.saved);
    expect(stillCurrent.grants).not.toContain("op:commission.payout.early");
    const requests = (await roleAccess.listBuiltInRoleAccess(superAdmin)).requests;
    const request = requests.find((item) => item.targetId === "clerk" && item.status === "pending")!;
    expect(request.requestedById).toBe(editor.userId);
    await roleAccess.decideRoleAccessRequest(superAdmin, request.id, "approve");
    const applied = (await roleAccess.listBuiltInRoleAccess(superAdmin)).roles.find((role) => role.role === "clerk")!;
    expect(applied.grants).toContain("op:commission.payout.early");
    expect((await roleAccess.listBuiltInRoleAccess(superAdmin)).requests.find((item) => item.id === request.id)?.status).toBe("approved");
  });

  it("refuses a pending request once the target role or requester's authority has changed", async () => {
    const before = await roleAccess.listBuiltInRoleAccess(superAdmin);
    const finance = before.roles.find((role) => role.role === "finance")!;
    const editor = (await auth.loadActorByUid(await uidFor(account("sample-finance").email)))!;
    if (!editor.identity.roleAccess?.finance?.includes("op:organization.roles.access.manage")) {
      await roleAccess.saveBuiltInRoleAccess(superAdmin, "finance", {
        grants: [...finance.grants, "op:organization.roles.access.manage", "op:sales.viewAll"],
        version: finance.version,
      });
      editedRoles.push("finance");
    }
    const editorReloaded = (await auth.loadActorByUid(await uidFor(account("sample-finance").email)))!;
    const hr = (await roleAccess.listBuiltInRoleAccess(editorReloaded)).roles.find((role) => role.role === "hr")!;
    await roleAccess.saveBuiltInRoleAccess(editorReloaded, "hr", {
      grants: [...hr.grants, "op:commission.payout.early"],
      version: hr.version,
    });
    const pending = (await roleAccess.listBuiltInRoleAccess(superAdmin)).requests.find((item) => item.targetId === "hr" && item.status === "pending")!;
    const latestHr = (await roleAccess.listBuiltInRoleAccess(superAdmin)).roles.find((role) => role.role === "hr")!;
    await roleAccess.saveBuiltInRoleAccess(superAdmin, "hr", {
      grants: [...latestHr.grants, "crud:staff:delete"],
      version: latestHr.version,
    });
    editedRoles.push("hr");
    await expect(roleAccess.decideRoleAccessRequest(superAdmin, pending.id, "approve")).rejects.toMatchObject({ status: 409 });
    expect(await roleAccess.decideRoleAccessRequest(superAdmin, pending.id, "reject")).toMatchObject({ status: "rejected" });
  });

  it("does not let delegated editors change their own role or grant management authority", async () => {
    const before = await roleAccess.listBuiltInRoleAccess(superAdmin);
    const finance = before.roles.find((role) => role.role === "finance")!;
    const editor = (await auth.loadActorByUid(await uidFor(account("sample-finance").email)))!;
    await expect(roleAccess.saveBuiltInRoleAccess(editor, "finance", {
      grants: finance.grants,
      version: finance.version,
    })).rejects.toMatchObject({ status: 403 });
    const staffAdmin = before.roles.find((role) => role.role === "admin")!;
    await expect(roleAccess.saveBuiltInRoleAccess(editor, "admin", {
      grants: staffAdmin.grants,
      version: staffAdmin.version,
    })).rejects.toMatchObject({ status: 403 });
    const clerk = before.roles.find((role) => role.role === "clerk")!;
    await expect(roleAccess.saveBuiltInRoleAccess(editor, "clerk", {
      grants: [...clerk.grants, "op:organization.roles.scope.manage"],
      version: clerk.version,
    })).rejects.toMatchObject({ status: 403 });
    await expect(roleAccess.saveBuiltInRoleAccess(editor, "clerk", {
      grants: [...clerk.grants, "op:contracts.approve"],
      version: clerk.version,
    })).rejects.toMatchObject({ status: 403 });
    await expect(roleAccess.saveBuiltInRoleAccess(editor, "clerk", {
      grants: [...clerk.grants, "op:sales.viewTeam"],
      version: clerk.version,
    })).rejects.toMatchObject({ status: 403 });
  });

  it("refuses approval after the requester loses role-access authority", async () => {
    const before = await roleAccess.listBuiltInRoleAccess(superAdmin);
    const finance = before.roles.find((item) => item.role === "finance")!;
    if (!finance.grants.includes("op:organization.roles.access.manage")) {
      await roleAccess.saveBuiltInRoleAccess(superAdmin, "finance", {
        grants: [...finance.grants, "op:organization.roles.access.manage"],
        version: finance.version,
      });
    }
    const editor = (await auth.loadActorByUid(await uidFor(account("sample-finance").email)))!;
    const clerk = (await roleAccess.listBuiltInRoleAccess(editor)).roles.find((role) => role.role === "clerk")!;
    await roleAccess.saveBuiltInRoleAccess(editor, "clerk", {
      grants: [...clerk.grants, "op:finance.reports.view"],
      version: clerk.version,
    });
    const pending = (await roleAccess.listBuiltInRoleAccess(superAdmin)).requests.find((item) => item.targetId === "clerk" && item.status === "pending")!;
    const latestFinance = (await roleAccess.listBuiltInRoleAccess(superAdmin)).roles.find((item) => item.role === "finance")!;
    await roleAccess.saveBuiltInRoleAccess(superAdmin, "finance", {
      grants: latestFinance.grants.filter((grantId) => grantId !== "op:organization.roles.access.manage"),
      version: latestFinance.version,
    });
    editedRoles.push("finance", "clerk");
    await expect(roleAccess.decideRoleAccessRequest(superAdmin, pending.id, "approve")).rejects.toMatchObject({ status: 409, code: "requester_ineligible" });
    expect(await roleAccess.decideRoleAccessRequest(superAdmin, pending.id, "reject")).toMatchObject({ status: "rejected" });
  });

  it("warns before leaving a rule-required approval with no active holder", async () => {
    const before = await roleAccess.listBuiltInRoleAccess(superAdmin);
    const finance = before.roles.find((role) => role.role === "finance")!;
    const staffAdmin = before.roles.find((role) => role.role === "admin")!;

    // Finance loses receipt verification first; the Administrator still holds it, so this save is clean.
    await roleAccess.saveBuiltInRoleAccess(superAdmin, "finance", {
      grants: finance.grants.filter((grant) => grant !== "op:finance.verify"),
      version: finance.version,
    });
    editedRoles.push("finance");

    // Removing it from the Administrator leaves no active non-Super-Administrator holder.
    await expect(roleAccess.saveBuiltInRoleAccess(superAdmin, "admin", {
      grants: staffAdmin.grants.filter((grant) => grant !== "op:finance.verify"),
      version: staffAdmin.version,
    })).rejects.toMatchObject({ status: 409, code: "rule_required_holder" });

    const saved = await roleAccess.saveBuiltInRoleAccess(superAdmin, "admin", {
      grants: staffAdmin.grants.filter((grant) => grant !== "op:finance.verify"),
      version: staffAdmin.version,
      confirmNoHolder: true,
    });
    editedRoles.push("admin");
    expect(saved.saved).toBe(true);
    const audits = await db.dbRead<{ auditEvents: Array<{ details: Record<string, string> | null }> }>(
      `query { auditEvents(where: { entityType: { eq: "system-role" }, entityId: { eq: "admin" } }) { details } }`,
    );
    expect(audits.auditEvents.some((event) => event.details?.warningConfirmed?.includes("finance.verify"))).toBe(true);
  });
});
