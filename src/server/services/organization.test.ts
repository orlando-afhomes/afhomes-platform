// @vitest-environment node
// Organization slice (F1): departments, delegable roles, staff provisioning and accounts on the local emulators.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor, storageEmulatorUp } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const storageUp = await storageEmulatorUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("organization services (emulators)", () => {
  let org: typeof import("@/server/services/organization");
  let db: typeof import("@/server/db");
  let auth: typeof import("@/server/auth/actor");
  let sessionRoute: typeof import("@/app/api/v1/session/route");
  let superAdmin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let admin: typeof superAdmin;
  let hr: typeof superAdmin;
  let departmentId: string | null = null;
  const customRoleIds: string[] = [];
  let staffId: string | null = null;
  let accountId: string | null = null;
  const email = `f1-test-${Date.now()}@afhomes.local`;
  const suffix = Date.now();

  beforeAll(async () => {
    org = await import("@/server/services/organization");
    db = await import("@/server/db");
    auth = await import("@/server/auth/actor");
    sessionRoute = await import("@/app/api/v1/session/route");
    const superCookie = await sessionCookieFor(sessionRoute.POST, account("sample-super-orlando").email, account("sample-super-orlando").password);
    const adminCookie = await sessionCookieFor(sessionRoute.POST, account("sample-admin").email, account("sample-admin").password);
    const hrCookie = await sessionCookieFor(sessionRoute.POST, account("sample-hr").email, account("sample-hr").password);
    superAdmin = (await auth.resolveActorFromSessionCookie(superCookie))!;
    admin = (await auth.resolveActorFromSessionCookie(adminCookie))!;
    hr = (await auth.resolveActorFromSessionCookie(hrCookie))!;
  }, 60_000);

  afterAll(async () => {
    if (accountId) {
      await db.dbWrite(`mutation($id: UUID!) { accountStatusEvent_deleteMany(where: { accountId: { eq: $id } }) }`, { id: accountId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { roleAssignment_deleteMany(where: { userId: { eq: $id } }) }`, { id: accountId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { userRoleApproval_deleteMany(where: { userId: { eq: $id } }) }`, { id: accountId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { userAccount_delete(id: $id) }`, { id: accountId }).catch(() => undefined);
    }
    for (const roleId of customRoleIds) {
      await db.dbWrite(`mutation($id: UUID!) { customRole_delete(id: $id) }`, { id: roleId }).catch(() => undefined);
    }
    if (staffId) await db.dbWrite(`mutation($id: UUID!) { staffMember_delete(id: $id) }`, { id: staffId }).catch(() => undefined);
    if (departmentId) await db.dbWrite(`mutation($id: UUID!) { department_delete(id: $id) }`, { id: departmentId }).catch(() => undefined);
    const { getAuth } = await import("firebase-admin/auth");
    const { getAdminApp } = await import("@/server/firebase-admin");
    await getAuth(getAdminApp()).getUserByEmail(email).then((user) => getAuth(getAdminApp()).deleteUser(user.uid)).catch(() => undefined);
  });

  it("lets the Super Admin create a department, staff member and pending account, then activate it", async () => {
    const department = await org.createDepartment(superAdmin, { name: `F1 Test Department ${suffix}`, description: "Created by the F1 test." });
    departmentId = department.id;
    expect(department.code).toMatch(/^[A-Z0-9-]+$/);

    const staff = await org.createStaff(superAdmin, {
      displayName: "F1 Test Employee",
      position: "Tester",
      departmentId: department.id,
      email,
      provisionPendingAccount: true,
      systemRoleIds: ["clerk"],
      dateOfBirth: "1990-01-02",
      gender: "Female",
      civilStatus: "Single",
      mobileNumber: "09171234567",
      street: "1 Example Street",
      province: "Laguna",
      city: "Calamba",
      barangay: "Banlic",
      postalCode: "4027",
    });
    staffId = staff.id;
    accountId = staff.accountId;
    expect(accountId).toBeTruthy();

    const accounts = await org.listAccounts(superAdmin);
    const pending = accounts.find((item) => item.id === staff.accountId)!;
    expect(pending).toMatchObject({ status: "pending", roleIds: ["clerk"] });

    const activated = await org.updateAccountStatus(superAdmin, pending.id, "active");
    expect(activated.status).toBe("active");

    // The new account signs in with the Clerk grants from its System role. The Admin SDK
    // password stands in for the reset email.
    const { getAuth } = await import("firebase-admin/auth");
    const { getAdminApp } = await import("@/server/firebase-admin");
    const firebaseUser = await getAuth(getAdminApp()).getUserByEmail(email);
    await getAuth(getAdminApp()).updateUser(firebaseUser.uid, { password: "Reset@12345" });
    const cookie = await sessionCookieFor(sessionRoute.POST, email, "Reset@12345");
    const signedIn = (await auth.resolveActorFromSessionCookie(cookie))!;
    expect(signedIn.identity.status).toBe("active");
    // My Account reads the linked staff record after the new employee signs in.
    expect(await org.getStaffSelf(signedIn)).toMatchObject({ staff: {
      id: staff.id, dateOfBirth: "1990-01-02", gender: "Female", civilStatus: "Single", mobileNumber: "09171234567",
      street: "1 Example Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
    } });
    const modules = (await import("@/modules/identity/permissions")).getGrantedModuleIds(signedIn.identity);
    expect(modules.has("customers")).toBe(true);
    expect(modules.has("experiences")).toBe(false);
  }, 60_000);

  it("lets a Super Administrator assign and revoke Custom role print access", async () => {
    const { hasOperationPermission } = await import("@/modules/identity/permissions");
    const { createCustomRole, deleteCustomRole } = await import("@/server/services/custom-roles");
    const grant = "op:vip-documents.print";
    const role = await createCustomRole(superAdmin, { name: `Designated VIP Printer ${suffix}`, grants: ["crud:dashboard:view", grant] });
    customRoleIds.push(role.id);
    const roleKey = `custom:${role.id}`;
    try {
      expect(role.grants).toEqual(["crud:dashboard:view", grant]);
      const { getAuth } = await import("firebase-admin/auth");
      const { getAdminApp } = await import("@/server/firebase-admin");
      const { uid } = await getAuth(getAdminApp()).getUserByEmail(email);
      const canPrint = async () => hasOperationPermission((await auth.loadActorByUid(uid))!.identity, "vip-documents.print");
      await org.assignAccountRole(superAdmin, accountId!, roleKey);
      expect(await canPrint()).toBe(true);
      await deleteCustomRole(superAdmin, role.id);
      expect(await canPrint()).toBe(false);
      await org.revokeAccountRole(superAdmin, accountId!, roleKey);
    } finally {
      await org.revokeAccountRole(superAdmin, accountId!, roleKey).catch(() => undefined);
    }
  }, 60_000);

  it("queues initial staff-account roles for Super Administrator approval when a non-Super provisions the account", async () => {
    const setupEmail = `f1-setup-${suffix}@afhomes.local`;
    let setupStaffId: string | null = null;
    let setupAccountId: string | null = null;
    try {
      const created = await org.createStaff(admin, {
        displayName: "F1 Setup Employee",
        position: "Tester",
        departmentId: departmentId!,
        email: setupEmail,
        provisionPendingAccount: true,
        systemRoleIds: ["clerk"],
      });
      setupStaffId = created.id;
      setupAccountId = created.accountId;
      expect(setupAccountId).toBeTruthy();
      expect((await org.getAccount(superAdmin, setupAccountId!)).roleIds).toEqual([]);
      const rows = await db.dbRead<{ userRoleApprovals: Array<{ id: string; role: string; action: string; status: string; source: string; requestedById: string }> }>(
        `query($id: String!) { userRoleApprovals(where: { userId: { eq: $id } }) { id role action status source requestedById } }`,
        { id: setupAccountId },
      );
      expect(rows.userRoleApprovals).toEqual([expect.objectContaining({
        role: "clerk", action: "assign", status: "pending", source: "workflow", requestedById: admin.userId,
      })]);
      const { decideRoleApproval } = await import("@/server/services/role-approval");
      await decideRoleApproval(superAdmin, rows.userRoleApprovals[0].id, "approve");
      expect((await org.getAccount(superAdmin, setupAccountId!)).roleIds).toEqual(["clerk"]);
    } finally {
      if (setupAccountId) {
        await db.dbWrite(`mutation($id: UUID!) { roleAssignment_deleteMany(where: { userId: { eq: $id } }) }`, { id: setupAccountId }).catch(() => undefined);
        await db.dbWrite(`mutation($id: UUID!) { userRoleApproval_deleteMany(where: { userId: { eq: $id } }) }`, { id: setupAccountId }).catch(() => undefined);
        await db.dbWrite(`mutation($id: UUID!) { accountStatusEvent_deleteMany(where: { accountId: { eq: $id } }) }`, { id: setupAccountId }).catch(() => undefined);
        await db.dbWrite(`mutation($id: UUID!) { userAccount_delete(id: $id) }`, { id: setupAccountId }).catch(() => undefined);
      }
      if (setupStaffId) await db.dbWrite(`mutation($id: UUID!) { staffMember_delete(id: $id) }`, { id: setupStaffId }).catch(() => undefined);
      const { getAuth } = await import("firebase-admin/auth");
      const { getAdminApp } = await import("@/server/firebase-admin");
      await getAuth(getAdminApp()).getUserByEmail(setupEmail).then((user) => getAuth(getAdminApp()).deleteUser(user.uid)).catch(() => undefined);
    }
  }, 60_000);

  it("queues initial System and Custom roles on direct account creation for approval, and assigns them after approval", async () => {
    const setupEmail = `f1-direct-setup-${suffix}@afhomes.local`;
    const { createCustomRole } = await import("@/server/services/custom-roles");
    const { decideRoleApproval } = await import("@/server/services/role-approval");
    const customRole = await createCustomRole(superAdmin, { name: `Initial Setup Custom ${suffix}`, grants: ["crud:dashboard:view"] });
    customRoleIds.push(customRole.id);
    let setupAccountId: string | null = null;
    try {
      const customKey = `custom:${customRole.id}`;
      const created = await org.createAccount(admin, { displayName: "Direct Setup", email: setupEmail, roleIds: ["clerk", customKey] });
      setupAccountId = created.id;
      expect(created.roleIds).toEqual([]);
      const rows = await db.dbRead<{ userRoleApprovals: Array<{ id: string; role: string; status: string; source: string }> }>(
        `query($id: String!) { userRoleApprovals(where: { userId: { eq: $id } }, orderBy: [{ role: ASC }]) { id role status source } }`,
        { id: setupAccountId },
      );
      expect(rows.userRoleApprovals).toEqual([
        expect.objectContaining({ role: "clerk", status: "pending", source: "workflow" }),
        expect.objectContaining({ role: customKey, status: "pending", source: "workflow" }),
      ]);
      for (const approval of rows.userRoleApprovals) await decideRoleApproval(superAdmin, approval.id, "approve");
      expect((await org.getAccount(superAdmin, setupAccountId)).roleIds.sort()).toEqual(["clerk", customKey].sort());
    } finally {
      if (setupAccountId) {
        await db.dbWrite(`mutation($id: UUID!) { roleAssignment_deleteMany(where: { userId: { eq: $id } }) }`, { id: setupAccountId }).catch(() => undefined);
        await db.dbWrite(`mutation($id: UUID!) { userRoleApproval_deleteMany(where: { userId: { eq: $id } }) }`, { id: setupAccountId }).catch(() => undefined);
        await db.dbWrite(`mutation($id: UUID!) { accountStatusEvent_deleteMany(where: { accountId: { eq: $id } }) }`, { id: setupAccountId }).catch(() => undefined);
        await db.dbWrite(`mutation($id: UUID!) { userAccount_delete(id: $id) }`, { id: setupAccountId }).catch(() => undefined);
      }
      const { getAuth } = await import("firebase-admin/auth");
      const { getAdminApp } = await import("@/server/firebase-admin");
      await getAuth(getAdminApp()).getUserByEmail(setupEmail).then((user) => getAuth(getAdminApp()).deleteUser(user.uid)).catch(() => undefined);
    }
  }, 60_000);

  it("checks staff and account email duplicates case-insensitively with a targeted lookup", async () => {
    const staffEmail = `F1_Email_${suffix}@Afhomes.Local`;
    const base = { position: "Tester", departmentId: departmentId! };
    const first = await org.createStaff(superAdmin, { ...base, displayName: "Email Case Employee", email: staffEmail });
    try {
      // Another case of the same address is a duplicate; an underscore in the address is not a wildcard.
      await expect(org.createStaff(superAdmin, { ...base, displayName: "Duplicate Case", email: staffEmail.toLowerCase() })).rejects.toMatchObject({ status: 409, code: "staff_email_exists" });
      const lookalike = await org.createStaff(superAdmin, { ...base, displayName: "Lookalike Employee", email: `F1xEmail_${suffix}@afhomes.local` });
      await db.dbWrite("mutation($id: UUID!) { staffMember_delete(id: $id) }", { id: lookalike.id });
      // An account email in another case is a duplicate too.
      await expect(org.createStaff(superAdmin, { ...base, displayName: "Duplicate Account", email: account("sample-admin").email.toUpperCase() })).rejects.toMatchObject({ status: 409 });
    } finally {
      await db.dbWrite("mutation($id: UUID!) { staffMember_delete(id: $id) }", { id: first.id }).catch(() => undefined);
    }
  });

  it("rejects a staff ID number that is invalid for its selected type", async () => {
    expect(departmentId).toBeTruthy();
    await expect(org.createStaff(superAdmin, {
      displayName: "Invalid ID Employee",
      position: "Tester",
      departmentId: departmentId!,
      email: `f1-invalid-id-${suffix}@afhomes.local`,
      provisionPendingAccount: true,
      systemRoleIds: ["clerk"],
      governmentIdType: "Digital National ID",
      governmentIdNumber: "AB12CD",
    })).rejects.toMatchObject({ status: 422 });
  });

  it("keeps a legacy Digital National ID saveable while another field changes", async () => {
    expect(staffId).toBeTruthy();
    const storage = await import("@/server/storage");
    // An older release stored the six-character digital code; write one directly to represent that record.
    const profile = (await storage.loadStaffProfile(staffId!)) ?? {};
    await db.dbWrite("mutation($id: UUID!, $profile: Any!) { staffMember_update(id: $id, data: { profile: $profile }) }", {
      id: staffId,
      profile: { ...profile, governmentIdType: "Digital National ID", governmentIdNumber: "AB12CD" },
    });
    const updated = await org.updateStaff(superAdmin, staffId!, { displayName: "F1 Test Employee Renamed" });
    expect(updated.governmentIdNumber).toBe("AB12CD");
    // The current format still applies the moment the ID itself changes.
    await expect(org.updateStaff(superAdmin, staffId!, { governmentIdNumber: "AB1234" })).rejects.toMatchObject({ status: 422 });
  });

  it.skipIf(!storageUp)("keeps the private avatar across profile saves and removes it with the record", async () => {
    expect(staffId).toBeTruthy();
    const storage = await import("@/server/storage");
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=", "base64");
    const first = await org.uploadStaffAvatar(superAdmin, staffId!, png, "first.png");
    const firstId = first.avatarUrl.split("/").at(-1)!;
    // An ordinary profile save must keep the server-owned private file reference.
    await org.updateStaff(superAdmin, staffId!, { displayName: "F1 Test Employee Renamed" });
    expect(storage.staffAvatarFileOf(await storage.loadStaffProfile(staffId!))?.fileId).toBe(firstId);
    expect((await org.downloadStaffAvatarImage(superAdmin, staffId!, firstId)).bytes.equals(png)).toBe(true);
    // Replacing the photo retires the previous object, and removal retires the current one.
    const second = await org.uploadStaffAvatar(superAdmin, staffId!, png, "second.png");
    const secondId = second.avatarUrl.split("/").at(-1)!;
    expect(secondId).not.toBe(firstId);
    await expect(org.downloadStaffAvatarImage(superAdmin, staffId!, firstId)).rejects.toMatchObject({ status: 404 });
    await org.updateStaff(superAdmin, staffId!, { avatarUrl: null });
    const cleared = await storage.loadStaffProfile(staffId!);
    expect(cleared?.avatarFile ?? null).toBeNull();
    expect(cleared?.avatarUrl ?? null).toBeNull();
    await expect(org.downloadStaffAvatarImage(superAdmin, staffId!, secondId)).rejects.toMatchObject({ status: 404 });
  });

  it("records the activation in account status history and audit", async () => {
    expect(accountId).toBeTruthy();
    const events = await db.dbRead<{ accountStatusEvents: Array<{ previousStatus: string; newStatus: string }> }>(
      `query($id: UUID!) { accountStatusEvents(where: { accountId: { eq: $id } }) { previousStatus newStatus } }`,
      { id: accountId },
    );
    expect(events.accountStatusEvents).toContainEqual({ previousStatus: "pending", newStatus: "active" });
    const audits = await db.dbRead<{ auditEvents: Array<{ action: string; entityId: string }> }>(
      `query($id: String!) { auditEvents(where: { action: { eq: "ACCOUNT_STATUS_CHANGED" }, entityId: { eq: $id } }) { action entityId } }`,
      { id: accountId },
    );
    expect(audits.auditEvents.length).toBeGreaterThan(0);
  });

  it("allows HR to reset their own password but denies account management and resetting another account", async () => {
    const staff = await org.listStaff(hr);
    expect(staff.length).toBeGreaterThan(0);
    await expect(org.createAccount(hr, { displayName: "HR Attempt", email: `hr-attempt-${suffix}@afhomes.local`, roleIds: [] })).rejects.toMatchObject({ status: 403 });
    await expect(org.requestPasswordReset(hr, admin.userId)).rejects.toMatchObject({ status: 403 });
    // Authority is checked before the target lookup, so a nonexistent id cannot be probed for existence.
    await expect(org.requestPasswordReset(hr, "00000000000000000000000000000000")).rejects.toMatchObject({ status: 403 });
    const own = await org.requestPasswordReset(hr, hr.userId);
    expect(own.email).toBe(account("sample-hr").email);
  });

  it("keeps the protected Super Administrator account out of an Administrator's reach", async () => {
    const accounts = await org.listAccounts(admin);
    const protectedAccount = accounts.find((item) => item.roleIds.includes("super_admin") && item.status === "active")!;
    expect(protectedAccount).toBeTruthy();
    await expect(org.updateAccountStatus(admin, protectedAccount.id, "suspended")).rejects.toMatchObject({ status: 403 });
    await expect(org.requestPasswordReset(admin, protectedAccount.id)).rejects.toMatchObject({ status: 403 });
    await expect(org.assignAccountRole(admin, protectedAccount.id, "super_admin")).rejects.toMatchObject({ status: 403 });
  });

  it("refuses to delegate parent navigation scopes", async () => {
    const { createCustomRole } = await import("@/server/services/custom-roles");
    await expect(createCustomRole(superAdmin, { name: `Parent Scope ${suffix}`, grants: ["sales-group"] })).rejects.toMatchObject({ status: 422 });
  });

  it("protects the last active Super Administrator from deactivation", async () => {
    const accounts = await org.listAccounts(superAdmin);
    const primary = accounts.find((item) => item.email === account("sample-super-orlando").email)!;
    const secondary = accounts.find((item) => item.email === account("sample-super-claud").email)!;
    expect(primary.roleIds).toContain("super_admin");
    expect(secondary.roleIds).toContain("super_admin");
    expect(secondary.status).toBe("active");
    const setSecondary = (status: string) => db.dbWrite(
      `mutation($id: UUID!, $status: String!) { userAccount_update(id: $id, data: { status: $status }) }`, { id: secondary.id, status });
    try {
      await setSecondary("deactivated");
      const active = (await org.listAccounts(superAdmin)).filter((item) => item.roleIds.includes("super_admin") && item.status === "active");
      expect(active.map(({ id }) => id)).toEqual([primary.id]);
      await expect(org.updateAccountStatus(superAdmin, primary.id, "deactivated")).rejects.toMatchObject({ status: 409 });
    } finally {
      await setSecondary("active");
    }
  });

  it("keeps an active Super Administrator when two maintenance changes overlap", async () => {
    const secondary = (await org.listAccounts(superAdmin)).find((item) => item.email === account("sample-super-claud").email)!;
    try {
      const changes = await Promise.allSettled([
        org.updateAccountStatus(superAdmin, secondary.id, "deactivated"),
        org.revokeAccountRole(superAdmin, superAdmin.userId, "super_admin"),
      ]);
      expect(changes.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
      expect(changes.find(({ status }) => status === "rejected")).toMatchObject({ reason: { status: 409, code: expect.stringMatching(/^(last_super_admin|stale_role_assignment)$/) } });
      const active = (await org.listAccounts(superAdmin)).filter((item) => item.roleIds.includes("super_admin") && item.status === "active");
      expect(active).toHaveLength(1);
    } finally {
      await db.dbWrite("mutation($primary: UUID!, $secondary: UUID!) @transaction { primary: roleAssignment_upsert(data: { userId: $primary, role: \"super_admin\", status: \"active\" }) secondary: userAccount_update(id: $secondary, data: { status: \"active\" }) }", { primary: superAdmin.userId, secondary: secondary.id });
    }
  });

  it("requests a password reset without storing or auditing credential material", async () => {
    const hrId = hr.userId;
    const result = await org.requestPasswordReset(admin, hrId);
    expect(result.email).toBe(account("sample-hr").email);
    const audits = await db.dbRead<{ auditEvents: Array<{ details: Record<string, unknown> | null }> }>(
      `query($id: String!) { auditEvents(where: { action: { eq: "ACCOUNT_PASSWORD_RESET" }, entityId: { eq: $id } }) { details } }`,
      { id: hrId },
    );
    expect(audits.auditEvents.length).toBeGreaterThan(0);
    for (const event of audits.auditEvents) {
      const text = JSON.stringify(event.details ?? {});
      expect(text).not.toMatch(/resetLink|password|oobCode/i);
    }
  });
});
