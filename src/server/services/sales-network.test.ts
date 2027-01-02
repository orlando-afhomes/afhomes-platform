// @vitest-environment node
// F2: sales network hierarchy, accreditation numbers and the OST registration flow on the local emulators.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { call, configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { manilaToday } from "@/shared/lib/dates";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");
// QA1204-002: the first SM in ID order can sit under an ended (inactive) SSM, which the eligibility guard rejects.
const activeParentSm = <T extends { id: string; designation: string; status: string; parentId?: string | null; aaNumber?: string | null }>(members: T[]): T =>
  members.find((member) => member.designation === "SM" && member.status === "active" && member.aaNumber && members.some((parent) => parent.id === member.parentId && parent.status === "active"))!;

describe.skipIf(!up)("sales network and accreditation (emulators)", () => {
  let network: typeof import("@/server/services/sales-network");
  let accreditation: typeof import("@/server/services/accreditation");
  let registrations: typeof import("@/server/services/registrations");
  let db: typeof import("@/server/db");
  let auth: typeof import("@/server/auth/actor");
  let superAdmin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let admin: typeof superAdmin;
  let clerk: typeof superAdmin;
  let hr: typeof superAdmin;
  let ost: typeof superAdmin;
  let svd: typeof superAdmin;
  const createdMemberIds: string[] = [];
  const createdAccountIds: string[] = [];
  const createdAccreditationIds: string[] = [];
  let renewedAaNumber = "";
  let sellerMemberId = "";
  let sellerAccountId = "";
  let roleTestAccountId = "";
  let applicationId: string | null = null;
  let approvedRegistrationMemberId = "";
  const suffix = Date.now();
  const email = `f2-seller-${suffix}@afhomes.local`;
  const roleTestEmail = `f2-role-${suffix}@afhomes.local`;
  const workflowLinkEmail = `f2-workflow-link-${suffix}@afhomes.local`;
  const workflowSellerEmail = `f2-workflow-seller-${suffix}@afhomes.local`;
  const leaderTargetEmail = `f2-leader-target-${suffix}@afhomes.local`;
  const applicantEmail = `f2-applicant-${suffix}@example.com`;
  const conversionEmail = `f2-convert-${suffix}@afhomes.local`;
  const clerkSellerEmail = `f2-clerk-seller-${suffix}@afhomes.local`;
  const istNoStaffEmail = `f2-ist-no-staff-${suffix}@afhomes.local`;
  const concurrentEmails = [1, 2].map((index) => `f2-concurrent-${index}-${suffix}@afhomes.local`);

  beforeAll(async () => {
    network = await import("@/server/services/sales-network");
    accreditation = await import("@/server/services/accreditation");
    registrations = await import("@/server/services/registrations");
    db = await import("@/server/db");
    auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    const cookie = async (identityId: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(identityId).email, account(identityId).password)))!;
    superAdmin = await cookie("sample-super-orlando");
    admin = await cookie("sample-admin");
    clerk = await cookie("sample-clerk");
    hr = await cookie("sample-hr");
    ost = await cookie("sample-ost");
    svd = await cookie("sample-svd");
  }, 60_000);

  afterAll(async () => {
    const { getAuth } = await import("firebase-admin/auth");
    const { getAdminApp } = await import("@/server/firebase-admin");
    if (applicationId) await db.dbWrite(`mutation($id: UUID!) { registrationApplication_delete(id: $id) }`, { id: applicationId }).catch(() => undefined);
    for (const accountId of [...createdAccountIds, roleTestAccountId].filter(Boolean)) {
      await db.dbWrite(`mutation($id: UUID!) { roleAssignment_deleteMany(where: { userId: { eq: $id } }) }`, { id: accountId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { userRoleApproval_deleteMany(where: { userId: { eq: $id } }) }`, { id: accountId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { accountStatusEvent_deleteMany(where: { accountId: { eq: $id } }) }`, { id: accountId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { userAccount_delete(id: $id) }`, { id: accountId }).catch(() => undefined);
    }
    for (const accreditationId of createdAccreditationIds) {
      await db.dbWrite(`mutation($id: UUID!) { accreditationNumber_deleteMany(where: { accreditationId: { eq: $id } }) }`, { id: accreditationId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { accreditation_delete(id: $id) }`, { id: accreditationId }).catch(() => undefined);
    }
    for (const memberId of createdMemberIds) {
      await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: memberId }).catch(() => undefined);
    }
    for (const address of [email, roleTestEmail, workflowLinkEmail, workflowSellerEmail, leaderTargetEmail, applicantEmail, conversionEmail, clerkSellerEmail, istNoStaffEmail, ...concurrentEmails]) {
      await getAuth(getAdminApp()).getUserByEmail(address).then((user) => getAuth(getAdminApp()).deleteUser(user.uid)).catch(() => undefined);
    }
  });

  it("reserves different AA numbers for two simultaneous seller saves in the same month", async () => {
    const parent = activeParentSm(await network.listMembers(admin));
    const results = await Promise.allSettled(concurrentEmails.map(async (email, index) => {
      const seller = await network.commitAccreditedSeller(superAdmin, {
        mode: "OST", sellerIdentity: "new", designation: "OST", parentId: parent.id,
        firstName: "Race", middleName: "", noMiddleName: true, lastName: "Seller",
        mobileNumber: `0917000000${index + 5}`, dateOfBirth: "1990-01-01", email,
        street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
        cardApplicationDate: "2025-08-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1",
        gender: "Male", civilStatus: "Single", governmentIdType: "Passport", governmentIdNumber: `P765432${index + 5}`,
        approvedStart: "2025-09-01", accreditationStatus: "accredited", aaMethod: "automatic",
      });
      createdMemberIds.push(seller.memberId);
      createdAccountIds.push(seller.accountId);
      createdAccreditationIds.push(seller.accreditationId);
      return seller.aaNumber;
    }));
    expect(results).toEqual([
      { status: "fulfilled", value: expect.stringMatching(/^AAO2509\d{4}$/) },
      { status: "fulfilled", value: expect.stringMatching(/^AAO2509\d{4}$/) },
    ]);
    expect(results[0]).not.toEqual(results[1]);
  });

  it("scopes the network: office sees all, IST sees the downline, OST sees itself", async () => {
    const office = await network.listMembers(admin);
    expect(office.map((member) => member.designation)).toEqual(expect.arrayContaining(["SVD", "SSM", "SM", "OST"]));
    const seller = await network.listMembers(ost);
    expect(seller.length).toBe(1);
    expect(seller[0].id).toBe(ost.identity.memberId);
  });

  it("refuses to create a member outside the hierarchy rules", async () => {
    await expect(network.createMember(hr, { displayName: "No Rights", designation: "SM", parentId: null })).rejects.toMatchObject({ status: 403 });
    const members = await network.listMembers(admin);
    const ostMember = members.find((member) => member.designation === "OST")!;
    await expect(network.createMember(admin, { displayName: "Bad Parent", designation: "SM", parentId: ostMember.id })).rejects.toMatchObject({ status: 422 });
  });

  it("creates a seller with an issued AA number and renews it with a new number", async () => {
    const parent = (await network.listEligibleParents(admin, "OST"))[0]!;
    const lockBefore = await guard();
    const seller = await network.commitAccreditedSeller(superAdmin, {
      mode: "OST", sellerIdentity: "new",
      firstName: "Faye", middleName: "", noMiddleName: true, lastName: "Seller", suffix: null,
      mobileNumber: "09170000001", dateOfBirth: "1990-01-01", email,
      initialPassword: "Emulator-only-123",
      profilePhotoName: "f2.jpg", street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
      designation: "OST", parentId: parent.id,
      cardApplicationDate: "2025-08-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1",
      gender: "Male", civilStatus: "Single", governmentIdType: "Passport", governmentIdNumber: "P1234567",
      approvedStart: "2025-09-01", accreditationStatus: "accredited", aaMethod: "automatic",
    });
    createdMemberIds.push(seller.memberId);
    createdAccountIds.push(seller.accountId);
    createdAccreditationIds.push(seller.accreditationId);
    sellerMemberId = seller.memberId;
    sellerAccountId = seller.accountId;
    expect(seller.aaNumber).toMatch(/^AAO\d{8}$/);
    const { loadAccount, loadStaffForAccount } = await import("@/server/repositories/organization");
    const account = await loadAccount(seller.accountId);
    expect(account?.roleIds).toContain("ost");
    expect(await guard()).not.toBe(lockBefore);
    const { getAuth } = await import("firebase-admin/auth");
    const { getAdminApp } = await import("@/server/firebase-admin");
    const firebaseUser = await getAuth(getAdminApp()).getUserByEmail(email);
    expect(firebaseUser.customClaims?.mustChangePassword).toBe(true);
    const stored = await db.dbRead<{ userAccount: { firebaseUid: string } }>(
      `query($id: UUID!) { userAccount(id: $id) { firebaseUid } }`, { id: seller.accountId },
    );
    expect(stored.userAccount.firebaseUid).toBe(firebaseUser.uid);
    // Doc 02 section 4.2: the seller account is Active once the seller record is approved.
    expect(account?.status).toBe("active");
    // OSTs are not staff (owner decision 2026-12-06).
    expect(await loadStaffForAccount(seller.accountId)).toBeNull();
    const sellerMember = (await network.listMembers(admin)).find((member) => member.id === seller.memberId);
    expect(sellerMember?.referralCode).toBeNull();

    const renewed = await accreditation.renewAccreditation(admin, seller.accreditationId);
    expect(renewed.aaNumber).not.toBe(seller.aaNumber);
    expect(renewed.effectiveDate).not.toBeNull();
    expect((renewed.effectiveDate ?? "") <= manilaToday()).toBe(true);
    expect(renewed.history.some((entry) => entry.operation === "renewed")).toBe(true);
    const reservations = await db.dbRead<{ issuedNumberReservations: Array<{ number: string; month: string; sequence: number }> }>(
      `query($numbers: [String!]) { issuedNumberReservations(where: { numberType: { eq: "AA" }, number: { in: $numbers } }) { number month sequence } }`,
      { numbers: [seller.aaNumber, renewed.aaNumber] },
    );
    expect(reservations.issuedNumberReservations.map((row) => row.number)).toEqual(expect.arrayContaining([seller.aaNumber, renewed.aaNumber]));

    const oldNumber = await accreditation.resolveAaNumberForActor(admin, seller.aaNumber);
    expect(oldNumber).toMatchObject({ recordId: seller.accreditationId, currentAaNumber: renewed.aaNumber, quotedNumberIsCurrent: false });
    renewedAaNumber = renewed.aaNumber ?? "";
  });

  it("issues a referral code to an eligible seller and none to an OST", async () => {
    const members = await network.listMembers(admin);
    const seller = activeParentSm(members);
    const parent = members.find((member) => member.id === seller.parentId)!;
    const created = await network.createMember(admin, { displayName: `F2 Referral ${suffix}`, designation: "SM", parentId: parent.id });
    createdMemberIds.push(created.id);
    expect(created.referralCode).toMatch(/^REF-[0-9A-HJKMNP-TV-Z]{8}$/);
  });

  it("converts an OST to SM with the AAI prefix and keeps the accreditation dates", async () => {
    const members = await network.listMembers(admin);
    const sm = activeParentSm(members);
    const parent = members.find((member) => member.id === sm.parentId)!;
    const target = await network.commitAccreditedSeller(superAdmin, {
      mode: "OST", sellerIdentity: "new",
      firstName: "Con", middleName: "", noMiddleName: true, lastName: "Vert", suffix: null,
      mobileNumber: "09170000003", dateOfBirth: "1991-01-01", email: conversionEmail,
      profilePhotoName: null, street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
      designation: "OST", parentId: parent.id,
      cardApplicationDate: "2025-08-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1",
      gender: "Male", civilStatus: "Single", governmentIdType: "Passport", governmentIdNumber: "P7654321",
      approvedStart: "2025-09-01", accreditationStatus: "accredited", aaMethod: "automatic",
    });
    createdMemberIds.push(target.memberId);
    createdAccountIds.push(target.accountId);
    createdAccreditationIds.push(target.accreditationId);
    const moved = await network.transferMember(admin, target.memberId, parent.id, { designation: "SM" });
    expect(moved.designation).toBe("SM");
    expect(moved.aaNumber).toMatch(/^AAI\d{8}$/);
    const record = await accreditation.currentMemberAccreditation(admin, target.memberId);
    expect(record?.classification).toBe("IST");
    expect(record?.aaNumber).toBe(moved.aaNumber);
    expect(record?.originalAccreditationDate).toBe("2025-09-01");
    // Round trip: the seller's own earlier number is restored, not issued again (doc 03 §7.5).
    const back = await network.transferMember(admin, target.memberId, parent.id, { designation: "OST" });
    expect(back.designation).toBe("OST");
    expect(back.aaNumber).toBe(target.aaNumber);
    const restored = await accreditation.currentMemberAccreditation(admin, target.memberId);
    expect(restored?.aaNumber).toBe(target.aaNumber);
  });

  it("corrects the original date and keeps the current number after a renewal", async () => {
    const current = await accreditation.currentMemberAccreditation(admin, sellerMemberId);
    expect(current).not.toBeNull();
    const corrected = await accreditation.correctAccreditationDate(admin, current!.id, {
      correctedDate: "2025-08-15",
      expectedOriginalDate: current!.originalAccreditationDate ?? undefined,
      reason: "F2 date correction",
    });
    expect(corrected.originalAccreditationDate).toBe("2025-08-15");
    expect(corrected.aaNumber).toBe(current!.aaNumber);
  });

  it("rejects a member ID number that is invalid for its selected type", async () => {
    await expect(network.updateMember(superAdmin, sellerMemberId, {
      governmentIdType: "Digital National ID",
      governmentIdNumber: "AB12CD",
    })).rejects.toMatchObject({ status: 422 });
  });

  it("keeps a legacy Digital National ID saveable when another member field changes", async () => {
    // Represent a record saved by the earlier validator: a six-character digital code.
    const row = await db.dbRead<{ member: { details: Record<string, unknown> | null } | null }>("query($id: UUID!) { member(id: $id) { details } }", { id: sellerMemberId });
    const details = row.member?.details ?? {};
    const profile = (details.sellerProfile ?? {}) as Record<string, unknown>;
    await db.dbWrite("mutation($id: UUID!, $details: Any!) { member_update(id: $id, data: { details: $details }) }", {
      id: sellerMemberId,
      details: { ...details, sellerProfile: { ...profile, governmentIdType: "Digital National ID", governmentIdNumber: "AB12CD" } },
    });
    const updated = await network.updateMember(superAdmin, sellerMemberId, { mobileNumber: "09170000009" });
    expect(updated.sellerProfile?.governmentIdNumber).toBe("AB12CD");
    // The current format still applies the moment the ID itself changes.
    await expect(network.updateMember(superAdmin, sellerMemberId, { governmentIdNumber: "AB1234" })).rejects.toMatchObject({ status: 422 });
  });

  const guard = async () => (await db.dbRead<{ superAdminGuard: { touchedAt: string } | null }>(
    'query { superAdminGuard(key: { key: "active" }) { touchedAt } }',
  )).superAdminGuard?.touchedAt;

  it("assigns the designation role when createMember links an account", async () => {
    const { createAccount } = await import("@/server/services/organization");
    const newAccount = await createAccount(superAdmin, { displayName: "Role Test", email: roleTestEmail, roleIds: ["clerk"] });
    roleTestAccountId = newAccount.id;
    const parent = (await network.listEligibleParents(superAdmin, "SM"))[0]!;
    expect(parent).toBeTruthy();
    const lockBefore = await guard();
    const member = await network.createMember(superAdmin, {
      displayName: "Role Test Member",
      designation: "SM",
      parentId: parent.id,
      accountId: newAccount.id,
    });
    createdMemberIds.push(member.id);
    const { loadAccount } = await import("@/server/repositories/organization");
    const linked = await loadAccount(newAccount.id);
    expect(linked?.roleIds).toContain("sm");
    expect(await guard()).toBeDefined();
    expect(await guard()).not.toBe(lockBefore);
    // The account carries the member reference, so the link survives a reload and drives sales scoping.
    const row = await db.dbRead<{ userAccount: { member: { id: string } | null } | null }>("query($id: UUID!) { userAccount(id: $id) { member { id } } }", { id: newAccount.id });
    expect(row.userAccount?.member?.id).toBe(member.id);
    expect((await network.getMember(superAdmin, member.id)).accountId).toBe(newAccount.id);
  });

  it("queues a linked account's designation role for Super Administrator approval when an Administrator creates the member", async () => {
    const { createAccount, getAccount } = await import("@/server/services/organization");
    const { decideRoleApproval } = await import("@/server/services/role-approval");
    const newAccount = await createAccount(superAdmin, { displayName: "Workflow Link", email: workflowLinkEmail, roleIds: ["clerk"] });
    createdAccountIds.push(newAccount.id);
    const parent = (await network.listEligibleParents(superAdmin, "SM"))[0]!;
    const member = await network.createMember(admin, {
      displayName: "Workflow Link Member",
      designation: "SM",
      parentId: parent.id,
      accountId: newAccount.id,
    });
    createdMemberIds.push(member.id);
    expect((await getAccount(superAdmin, newAccount.id)).roleIds).not.toContain("sm");
    const rows = await db.dbRead<{ userRoleApprovals: Array<{ id: string; role: string; status: string; source: string; requestedById: string }> }>(
      `query($id: String!) { userRoleApprovals(where: { userId: { eq: $id } }) { id role status source requestedById } }`,
      { id: newAccount.id },
    );
    expect(rows.userRoleApprovals).toContainEqual(expect.objectContaining({
      role: "sm", status: "pending", source: "workflow", requestedById: admin.userId,
    }));
    const approval = rows.userRoleApprovals.find((row) => row.role === "sm")!;
    await decideRoleApproval(superAdmin, approval.id, "approve");
    expect((await getAccount(superAdmin, newAccount.id)).roleIds).toContain("sm");
  }, 60_000);

  it("queues a new seller's accreditation role for Super Administrator approval when an Administrator enters the seller", async () => {
    const { getAccount } = await import("@/server/services/organization");
    const { decideRoleApproval } = await import("@/server/services/role-approval");
    const parent = (await network.listEligibleParents(admin, "OST"))[0]!;
    const seller = await network.commitAccreditedSeller(admin, {
      mode: "OST", sellerIdentity: "new",
      firstName: "Workflow", middleName: "", noMiddleName: true, lastName: "Seller", suffix: null,
      mobileNumber: "09170000004", dateOfBirth: "1991-01-01", email: workflowSellerEmail,
      profilePhotoName: null, street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
      designation: "OST", parentId: parent.id,
      cardApplicationDate: "2025-08-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1",
      gender: "Male", civilStatus: "Single", governmentIdType: "Passport", governmentIdNumber: "P7654321",
      approvedStart: "2025-09-01", accreditationStatus: "pending", aaMethod: "automatic",
    });
    createdMemberIds.push(seller.memberId);
    createdAccountIds.push(seller.accountId);
    createdAccreditationIds.push(seller.accreditationId);
    expect(await getAccount(superAdmin, seller.accountId)).toMatchObject({ status: "pending" });
    expect((await getAccount(superAdmin, seller.accountId)).roleIds).not.toContain("ost");
    const rows = await db.dbRead<{ userRoleApprovals: Array<{ id: string; role: string; status: string; source: string }> }>(
      `query($id: String!) { userRoleApprovals(where: { userId: { eq: $id } }) { id role status source } }`,
      { id: seller.accountId },
    );
    expect(rows.userRoleApprovals).toContainEqual(expect.objectContaining({ role: "ost", status: "pending", source: "workflow" }));
    const approval = rows.userRoleApprovals.find((row) => row.role === "ost")!;
    await expect(decideRoleApproval(superAdmin, approval.id, "approve")).rejects.toMatchObject({ status: 409 });
    const { updateAccreditationStatus } = await import("@/server/services/accreditation");
    await updateAccreditationStatus(superAdmin, seller.accreditationId, "active", "pending");
    expect(await getAccount(superAdmin, seller.accountId)).toMatchObject({ status: "active" });
    await decideRoleApproval(superAdmin, approval.id, "approve");
    expect((await getAccount(superAdmin, seller.accountId)).roleIds).toContain("ost");
  }, 60_000);

  it("refuses to link an account and grant a sales role without Accounts authority", async () => {
    const { createAccount } = await import("@/server/services/organization");
    const target = await createAccount(superAdmin, { displayName: "Leader Target", email: leaderTargetEmail, roleIds: ["clerk"] });
    createdAccountIds.push(target.id);
    const parents = await network.listEligibleParents(svd, "SM");
    expect(parents.length).toBeGreaterThan(0);
    await expect(network.createMember(svd, { displayName: "Unauthorized Link", designation: "SM", parentId: parents[0].id, accountId: target.id })).rejects.toMatchObject({ status: 403 });
    const { loadAccount } = await import("@/server/repositories/organization");
    expect((await loadAccount(target.id))?.roleIds).not.toContain("sm");
    const row = await db.dbRead<{ userAccount: { member: { id: string } | null } | null }>("query($id: UUID!) { userAccount(id: $id) { member { id } } }", { id: target.id });
    expect(row.userAccount?.member ?? null).toBeNull();
  });

  it("updates the account role when a member's designation changes", async () => {
    const parent = (await network.listEligibleParents(superAdmin, "SM"))[0]!;
    expect(parent).toBeTruthy();
    const lockBefore = await guard();
    await network.transferMember(superAdmin, sellerMemberId, parent.id, { designation: "SM", teamName: null });
    expect(await guard()).not.toBe(lockBefore);
    const { loadAccount } = await import("@/server/repositories/organization");
    const linked = await loadAccount(sellerAccountId);
    expect(linked?.roleIds).toContain("sm");
    expect(linked?.roleIds).not.toContain("ost");
  });

  it("refuses a designation change on a linked account without Accounts authority", async () => {
    const visible = await network.listMembers(svd);
    const seller = visible.find((member) => member.id === ost.identity.memberId);
    const sponsor = visible.find((member) => member.designation === "SVD");
    expect(seller).toBeTruthy();
    expect(sponsor).toBeTruthy();
    await expect(network.transferMember(svd, seller!.id, sponsor!.id, { designation: "SSM" })).rejects.toMatchObject({ status: 403 });
    // The denied request writes nothing: parent, designation and role stay as they were.
    const after = await network.getMember(svd, seller!.id);
    expect(after.designation).toBe("OST");
    expect(after.parentId).toBe(seller!.parentId);
    const { loadAccount } = await import("@/server/repositories/organization");
    expect((await loadAccount(seller!.accountId!))?.roleIds).toContain("ost");
    expect((await loadAccount(seller!.accountId!))?.roleIds).not.toContain("ssm");
  });

  it("verifies publicly with a restricted projection and no validity date", async () => {
    // Verify the seller created and renewed above: its record is guaranteed current and active.
    // Seeded records can be expired, superseded or ambiguous, so picking one is seed-order roulette.
    expect(renewedAaNumber).not.toBe("");
    const publicRoute = await import("@/app/api/v1/public/accreditation/search/route");
    const search = (number: string) => call(publicRoute.POST, { path: "/api/v1/public/accreditation/search", method: "POST", body: { number, turnstileToken: "test-token-0000" } });
    const found = await search(renewedAaNumber);
    expect(found.status).toBe(200);
    expect(found.body.result.validUntil).toBeNull();
    expect(found.body.result.maskedName).toMatch(/\*/);
    expect(JSON.stringify(found.body)).not.toContain("memberId");
    const missing = await search("AAI20010001");
    expect(missing.body.result).toBeNull();
  });

  it("runs the public OST application through office review to an approved seller", async () => {
    const members = await network.listMembers(admin);
    const candidates = members.filter((member) => member.designation === "SM" && member.referralCode);
    const eligible = await Promise.all(candidates.map((member) => network.resolveReferralSponsor(member.referralCode!)));
    const sponsor = candidates.find((_, index) => eligible[index].ok);
    expect(sponsor?.referralCode).toBeTruthy();
    const submit = await import("@/app/api/v1/public/registrations/route");
    const submitted = await call(submit.POST, {
      path: "/api/v1/public/registrations",
      method: "POST",
      body: {
        referralCode: sponsor!.referralCode,
        applicant: {
          firstName: "Faye", middleName: "", noMiddleName: true, lastName: "Applicant", suffix: "",
          mobileNumber: `0917${String(suffix).slice(-7)}`, email: applicantEmail, dateOfBirth: "1991-02-02",
          street: "2 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
        },
      },
    });
    expect(submitted.status, submitted.body?.error?.message).toBe(201);
    expect(submitted.body.reference).toMatch(/^OSTA-\d{8}$/);
    const queue = await registrations.listRegistrations(clerk);
    applicationId = queue.find((item) => item.reference === submitted.body.reference)!.id;

    const completed = await registrations.completeRegistration(clerk, applicationId, {
      gender: "Female", civilStatus: "Single", governmentIdType: "Passport", governmentIdNumber: "P7654321",
      cardApplicationDate: "2026-11-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1", profilePhotoName: "applicant.jpg",
    });
    expect(completed.status).toBe("pending_review");

    const approved = await registrations.approveRegistration(admin, applicationId, { approvedStart: "2026-11-25" });
    expect(approved.status).toBe("approved");
    expect(approved.memberId).toBeTruthy();
    expect(approved.accountId).toBeTruthy();
    approvedRegistrationMemberId = approved.memberId!;
    createdMemberIds.push(approved.memberId!);
    createdAccountIds.push(approved.accountId!);
    const created = await accreditation.listMemberAccreditations(admin, approved.memberId!);
    createdAccreditationIds.push(...created.map((record) => record.id));
  }, 60_000);

  it("reconciles a repeated registration approval from the seller it already created", async () => {
    expect(applicationId).toBeTruthy();
    expect(approvedRegistrationMemberId).toBeTruthy();
    await db.dbWrite(`mutation($id: UUID!) { registrationApplication_update(id: $id, data: { status: "pending_review", memberId: null, accountId: null }) }`, { id: applicationId });
    const again = await registrations.approveRegistration(admin, applicationId!, { approvedStart: "2026-11-25" });
    expect(again.status).toBe("approved");
    expect(again.memberId).toBe(approvedRegistrationMemberId);
    const { getRoleApprovalBoard, decideRoleApproval } = await import("@/server/services/role-approval");
    const roleRequest = (await getRoleApprovalBoard(superAdmin)).approvals.find((request) => request.userId === again.accountId && request.role === "ost")!;
    expect(roleRequest).toMatchObject({ status: "pending", source: "workflow" });
    await expect(decideRoleApproval(superAdmin, roleRequest.id, "approve")).resolves.toMatchObject({ status: "approved" });
    const sellers = (await network.listMembers(admin)).filter((member) => member.sellerProfile?.email === applicantEmail);
    expect(sellers).toHaveLength(1);
  }, 60_000);

  it("allows an Administrator to approve or change a seller accreditation", async () => {
    expect(createdAccreditationIds.length).toBeGreaterThan(0);
    const changed = await accreditation.updateAccreditationStatus(admin, createdAccreditationIds[0], "cancel", undefined, "QA test cancellation");
    expect(changed.adminStatus).toBe("cancelled");
  });

  it("checks duplicate seller emails through Member.normalizedEmail and repairs a missing value", async () => {
    const mixedCase = `F2-Dup-${suffix}@Afhomes.Local`;
    const seller = (address: string) => ({
      mode: "IST" as const, sellerIdentity: "new" as const,
      firstName: "Dora", middleName: "", noMiddleName: true, lastName: "Duplicate", suffix: null,
      mobileNumber: "09170000011", dateOfBirth: "1990-01-01", email: address, initialPassword: "Test-only-123",
      profilePhotoName: null, street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
      designation: "SVD" as const, parentId: null, teamName: `F2 Dup ${suffix}`,
      cardApplicationDate: "2025-08-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1" as const,
      gender: "Male", civilStatus: "Single", governmentIdType: "Passport", governmentIdNumber: "P2222222",
      approvedStart: "2025-09-01", accreditationStatus: "accredited" as const, aaMethod: "automatic" as const,
    });
    const first = await network.commitAccreditedSeller(superAdmin, seller(mixedCase) as never);
    createdMemberIds.push(first.memberId);
    createdAccountIds.push(first.accountId);
    createdAccreditationIds.push(first.accreditationId);
    const stored = await db.dbRead<{ member: { normalizedEmail: string | null } }>("query($id: UUID!) { member(id: $id) { normalizedEmail } }", { id: first.memberId });
    expect(stored.member.normalizedEmail).toBe(mixedCase.toLowerCase());
    // The list carries contact and photo only; the single-member read carries the whole seller profile.
    const listed = (await network.listMembers(admin)).find((member) => member.id === first.memberId)!;
    expect(listed.sellerProfile).toMatchObject({ email: mixedCase, mobileNumber: "09170000011" });
    expect(listed.sellerProfile).not.toHaveProperty("address");
    expect(listed.sellerProfile).not.toHaveProperty("governmentIdNumber");
    expect(listed.sellerProfile).not.toHaveProperty("dateOfBirth");
    const full = await network.getMember(admin, first.memberId);
    expect(full.sellerProfile).toMatchObject({ governmentIdNumber: "P2222222", dateOfBirth: "1990-01-01", address: { street: "1 Test Street" } });
    // The same address in another case is a duplicate seller, found without reading every member.
    const other = `f2-dup-${suffix}@afhomes.local`;
    await expect(network.commitAccreditedSeller(superAdmin, seller(other) as never)).rejects.toMatchObject({ status: 409 });

    // A legacy member with no column value is found by the reconcile check and repaired, then counts as a duplicate again.
    const { reconcileMemberEmails } = await import("@/server/services/member-column");
    await reconcileMemberEmails({ apply: true }); // older fixture members carry a profile email but no column value yet
    await db.dbWrite("mutation($id: UUID!) { member_update(id: $id, data: { normalizedEmail: null }) }", { id: first.memberId });
    expect(await reconcileMemberEmails({ apply: false })).toMatchObject({ mismatched: 1 });
    expect(await reconcileMemberEmails({ apply: true })).toMatchObject({ mismatched: 1, repaired: 1, skipped: 0 });
    expect(await reconcileMemberEmails({ apply: false })).toMatchObject({ mismatched: 0 });
  }, 60_000);

  it("creates no staff record for a new IST", async () => {
    const ist = await network.commitAccreditedSeller(superAdmin, {
      mode: "IST", sellerIdentity: "new",
      firstName: "Ivy", middleName: "", noMiddleName: true, lastName: "Sales", suffix: null,
      mobileNumber: "09170000010", dateOfBirth: "1990-01-01", email: istNoStaffEmail,
      profilePhotoName: null, street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
      designation: "SVD", parentId: null, teamName: `F2 IST ${suffix}`,
      cardApplicationDate: "2025-08-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1",
      gender: "Male", civilStatus: "Single", governmentIdType: "Passport", governmentIdNumber: "P1111111",
      approvedStart: "2025-09-01", accreditationStatus: "accredited", aaMethod: "automatic",
    });
    createdMemberIds.push(ist.memberId);
    createdAccountIds.push(ist.accountId);
    createdAccreditationIds.push(ist.accreditationId);

    const { loadStaffForAccount } = await import("@/server/repositories/organization");
    expect(await loadStaffForAccount(ist.accountId)).toBeNull();
  });

  it("follows a seller's email at sign-in, for an Administrator but not for the seller's team leader", async () => {
    const member = (await network.listMembers(svd)).find((item) => item.id === ost.identity.memberId)!;
    const target = await network.getMember(svd, member.id);
    const { getAuth } = await import("firebase-admin/auth");
    const { getAdminApp } = await import("@/server/firebase-admin");
    const original = account("sample-ost").email;
    const uid = (await getAuth(getAdminApp()).getUserByEmail(original)).uid;
    const moved = `f2-moved-${suffix}@afhomes.local`;
    const mobileNumber = target.sellerProfile!.mobileNumber;

    await expect(network.updateMember(svd, member.id, { email: moved, mobileNumber: "09170000077" })).rejects.toMatchObject({ status: 403, code: "sign_in_email_protected" });
    expect((await network.getMember(svd, member.id)).sellerProfile).toMatchObject({ email: target.sellerProfile!.email, mobileNumber });
    await network.updateMember(svd, member.id, { email: target.sellerProfile!.email, mobileNumber: "09170000077" });
    expect((await network.getMember(svd, member.id)).sellerProfile?.mobileNumber).toBe("09170000077");
    expect((await getAuth(getAdminApp()).getUser(uid)).email).toBe(original);

    try {
      await network.updateMember(admin, member.id, { email: moved, mobileNumber });
      expect((await getAuth(getAdminApp()).getUser(uid)).email).toBe(moved);
      const { loadAccount } = await import("@/server/repositories/organization");
      expect((await loadAccount(member.accountId!))?.email).toBe(moved);
    } finally {
      await network.updateMember(admin, member.id, { email: original });
    }
    expect((await getAuth(getAdminApp()).getUser(uid)).email).toBe(original);
    // A person may change their own sign-in email.
    const own = `f2-own-${suffix}@afhomes.local`;
    const svdMail = account("sample-svd").email;
    const svdUid = (await getAuth(getAdminApp()).getUserByEmail(svdMail)).uid;
    try {
      await network.updateMember(svd, svd.identity.memberId!, { email: own });
      expect((await getAuth(getAdminApp()).getUser(svdUid)).email).toBe(own);
    } finally {
      await network.updateMember(admin, svd.identity.memberId!, { email: svdMail });
    }
  }, 60_000);

  it("keeps a clerk's seller pending, and lets the clerk set its photo only until the approval", async () => {
    const parent = activeParentSm(await network.listMembers(admin));
    const seller = await network.createAccreditedSeller(clerk, {
      mode: "OST", sellerIdentity: "new", designation: "OST", parentId: parent.id,
      firstName: "Photo", middleName: "", noMiddleName: true, lastName: "Pending",
      mobileNumber: "09170000011", dateOfBirth: "1990-01-01", email: clerkSellerEmail, initialPassword: "Emulator-only-123",
      street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
      cardApplicationDate: "2025-08-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1",
      gender: "Male", civilStatus: "Single", governmentIdType: "Passport", governmentIdNumber: "P7654399",
      approvedStart: "2025-09-01", accreditationStatus: "accredited", aaMethod: "automatic",
    });
    createdMemberIds.push(seller.memberId);
    createdAccountIds.push(seller.accountId);
    createdAccreditationIds.push(seller.accreditationId);
    expect(seller.adminStatus).toBe("pending");

    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    const { avatarUrl } = await network.uploadSellerProfilePhoto(clerk, seller.memberId, png, "seller.png");
    expect((await network.getMember(admin, seller.memberId)).sellerProfile?.profilePhotoUrl).toBe(avatarUrl);
    await expect(network.uploadSellerProfilePhoto(hr, seller.memberId, png, "seller.png")).rejects.toMatchObject({ status: 403 });

    await accreditation.updateAccreditationStatus(admin, seller.accreditationId, "active");
    await expect(network.uploadSellerProfilePhoto(clerk, seller.memberId, png, "late.png")).rejects.toMatchObject({ status: 403 });
    await network.uploadSellerProfilePhoto(admin, seller.memberId, png, "office.png");
    await network.deleteSellerProfilePhoto(admin, seller.memberId);
  }, 60_000);

  it("refuses a team leader who deactivates their own record", async () => {
    const own = svd.identity.memberId!;
    try {
      await expect(network.changeMemberStatus(svd, own, "inactive")).rejects.toMatchObject({ status: 403, message: expect.stringContaining("your own seller record") });
      expect((await network.getMember(admin, own)).status).toBe("active");
    } finally {
      // The shared sample leader is always left active for the other tests.
      if ((await network.getMember(admin, own)).status !== "active") await network.changeMemberStatus(admin, own, "active");
    }
  });
});
