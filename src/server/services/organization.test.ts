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
  let roleId: string | null = null;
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
      await db.dbWrite(`mutation($id: UUID!) { userAccount_delete(id: $id) }`, { id: accountId }).catch(() => undefined);
    }
    if (staffId) await db.dbWrite(`mutation($id: UUID!) { staffMember_delete(id: $id) }`, { id: staffId }).catch(() => undefined);
    if (roleId) await db.dbWrite(`mutation($id: UUID!) { departmentRole_delete(id: $id) }`, { id: roleId }).catch(() => undefined);
    if (departmentId) await db.dbWrite(`mutation($id: UUID!) { department_delete(id: $id) }`, { id: departmentId }).catch(() => undefined);
    const { getAuth } = await import("firebase-admin/auth");
    const { getAdminApp } = await import("@/server/firebase-admin");
    await getAuth(getAdminApp()).getUserByEmail(email).then((user) => getAuth(getAdminApp()).deleteUser(user.uid)).catch(() => undefined);
  });

  it("lets the Super Admin create a department, role, staff member and pending account, then activate it", async () => {
    const department = await org.createDepartment(superAdmin, { name: `F1 Test Department ${suffix}`, description: "Created by the F1 test." });
    departmentId = department.id;
    expect(department.code).toMatch(/^[A-Z0-9-]+$/);

    const role = await org.createDepartmentRole(superAdmin, { name: `F1 Test Role ${suffix}`, departmentId: department.id, moduleIds: ["dashboard", "experiences"] });
    roleId = role.id;
    expect(role.moduleIds).toEqual(["crud:dashboard:view", "crud:experiences:view"]);

    const options = await org.listRoleOptions(superAdmin);
    expect(options.find((item) => item.id === role.id)).toMatchObject({ manageable: true, assignable: true });

    const staff = await org.createStaff(superAdmin, {
      displayName: "F1 Test Employee",
      position: "Tester",
      departmentId: department.id,
      departmentRoleId: role.id,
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

    // Exit scenario: the new account signs in and receives the department-role module it
    // lacks from its system role. The Admin SDK password stands in for the reset email.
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
    expect(modules.has("experiences")).toBe(true);
  }, 60_000);

  it("lets an Administrator designate an IMS/SMD role without holding print access and revoke it from staff", async () => {
    const { hasOperationPermission } = await import("@/modules/identity/permissions");
    const existingDepartment = (await org.listDepartments(admin)).find(({ code }) => code === "IMS/SMD");
    const department = existingDepartment ?? await org.createDepartment(admin, { name: `IMS/SMD Test ${suffix}`, code: "IMS/SMD" });
    const grant = "op:vip-documents.print";
    let printRoleId: string | undefined;
    try {
      expect(hasOperationPermission(admin.identity, "vip-documents.print")).toBe(false);
      const role = await org.createDepartmentRole(admin, { name: `Designated VIP Printer ${suffix}`, departmentId: department.id, moduleIds: ["dashboard", grant] });
      printRoleId = role.id;
      expect((await org.listRoleOptions(admin)).find(({ id }) => id === role.id)).toMatchObject({ manageable: true, assignable: true });
      await org.updateStaff(admin, staffId!, { departmentId: department.id, departmentRoleId: role.id });
      const { getAuth } = await import("firebase-admin/auth");
      const { getAdminApp } = await import("@/server/firebase-admin");
      const { uid } = await getAuth(getAdminApp()).getUserByEmail(email);
      const canPrint = async () => hasOperationPermission((await auth.loadActorByUid(uid))!.identity, "vip-documents.print");
      expect(await canPrint()).toBe(true);
      await org.updateDepartmentRole(admin, role.id, { moduleIds: ["dashboard"] });
      expect(await canPrint()).toBe(false);
      await org.updateDepartmentRole(admin, role.id, { moduleIds: ["dashboard", grant] });
      expect(await canPrint()).toBe(true);
      await org.updateStaff(admin, staffId!, { departmentRoleId: null });
      expect(await canPrint()).toBe(false);
    } finally {
      await org.updateStaff(superAdmin, staffId!, { departmentId: departmentId!, departmentRoleId: roleId! });
      if (printRoleId) await db.dbWrite("mutation($id: UUID!) { departmentRole_delete(id: $id) }", { id: printRoleId });
      if (!existingDepartment) await db.dbWrite("mutation($id: UUID!) { department_delete(id: $id) }", { id: department.id });
    }
  }, 60_000);

  it("checks staff and account email duplicates case-insensitively with a targeted lookup", async () => {
    const staffEmail = `F1_Email_${suffix}@Afhomes.Local`;
    const base = { position: "Tester", departmentId: departmentId!, departmentRoleId: roleId! };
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
    expect(roleId).toBeTruthy();
    await expect(org.createStaff(superAdmin, {
      displayName: "Invalid ID Employee",
      position: "Tester",
      departmentId: departmentId!,
      departmentRoleId: roleId!,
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

  it("allows HR to reset their own password but denies role creation and resetting another account", async () => {
    const staff = await org.listStaff(hr);
    expect(staff.length).toBeGreaterThan(0);
    expect(departmentId).toBeTruthy();
    await expect(org.createDepartmentRole(hr, { name: `HR Attempt ${suffix}`, departmentId: departmentId!, moduleIds: ["dashboard"] })).rejects.toMatchObject({ status: 403 });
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
    expect(departmentId).toBeTruthy();
    await expect(org.createDepartmentRole(admin, { name: `Parent Scope ${suffix}`, departmentId: departmentId!, moduleIds: ["sales-group"] })).rejects.toMatchObject({ status: 422 });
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
