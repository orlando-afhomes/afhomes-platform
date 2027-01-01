// @vitest-environment node
// Phase 1: rights suspension, ending, renewal while suspended and the seller login.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { getSellerStanding, canReaccreditSeller } from "@/modules/accreditation/eligibility";
import { getSuspensionPeriods } from "@/modules/accreditation/periods";
import { manilaToday } from "@/modules/accreditation/dates";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

const shift = (date: string, days: number): string => {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};

describe.skipIf(!up)("accreditation rights lifecycle (emulators)", () => {
  let network: typeof import("@/server/services/sales-network");
  let accreditation: typeof import("@/server/services/accreditation");
  let auth: typeof import("@/server/auth/actor");
  let db: typeof import("@/server/db");
  let superAdmin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let admin: typeof superAdmin;
  let svd: typeof superAdmin;
  const createdMemberIds: string[] = [];
  const createdAccountIds: string[] = [];
  const createdAccreditationIds: string[] = [];
  const suffix = Date.now();
  let parentId = "";
  const today = manilaToday();

  beforeAll(async () => {
    network = await import("@/server/services/sales-network");
    accreditation = await import("@/server/services/accreditation");
    db = await import("@/server/db");
    auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    const cookie = async (identityId: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(identityId).email, account(identityId).password)))!;
    superAdmin = await cookie("sample-super-orlando");
    admin = await cookie("sample-admin");
    svd = await cookie("sample-svd");
    const members = await network.listMembers(admin);
    parentId = members.find((member) => member.designation === "SM" && member.status === "active" && member.aaNumber && members.some((parent) => parent.id === member.parentId && parent.status === "active"))!.id;
  }, 60_000);

  afterAll(async () => {
    const { getAuth } = await import("firebase-admin/auth");
    const { getAdminApp } = await import("@/server/firebase-admin");
    for (const accountId of createdAccountIds.filter(Boolean)) {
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
      await db.dbWrite(`mutation($id: UUID!) { seatVacancy_deleteMany(where: { seatMember: { id: { eq: $id } } }) }`, { id: memberId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: memberId }).catch(() => undefined);
    }
    for (const address of ["mistyped", "mistyped-end", "suspend", "legacy-suspend", "race-suspend", "race-renew", "sales-end", "future-end", "race-return", "multi-return", "delete-version", "mixed-end", "deactivate", "mixed-status", "leader-status", "vacancy-end", "returning", "returning-new", "leader"].map((name) => `status-${name}-${suffix}@afhomes.local`)) {
      await getAuth(getAdminApp()).getUserByEmail(address).then((user) => getAuth(getAdminApp()).deleteUser(user.uid)).catch(() => undefined);
    }
  });

  async function createSeller(name: string, approvedStart: string, initialPassword = "Test-only-123") {
    const seller = await network.commitAccreditedSeller(superAdmin, {
      mode: "OST", sellerIdentity: "new",
      firstName: "Status", middleName: "", noMiddleName: true, lastName: name, suffix: null,
      mobileNumber: `0917${String(suffix).slice(-7)}`, dateOfBirth: "1990-01-01",
      email: `status-${name}-${suffix}@afhomes.local`, initialPassword,
      profilePhotoName: null, street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
      designation: "OST", parentId,
      cardApplicationDate: "2025-08-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1",
      gender: "Male", civilStatus: "Single", governmentIdType: "Passport", governmentIdNumber: "P1234567",
      approvedStart, accreditationStatus: "accredited", aaMethod: "automatic",
    });
    createdMemberIds.push(seller.memberId);
    createdAccountIds.push(seller.accountId);
    createdAccreditationIds.push(seller.accreditationId);
    return seller;
  }

  it("suspends, blocks a backdated sale after the lift, renews while suspended and lifts", async () => {
    const seller = await createSeller("suspend", shift(today, -365));
    const startDate = shift(today, -1);
    const suspended = await accreditation.suspendAccreditation(admin, seller.accreditationId, { startDate, reason: "Policy review" });
    expect(suspended.adminStatus).toBe("suspended");
    expect(getSellerStanding(suspended, startDate)).toEqual({ state: "blocked", reason: "SUSPENDED" });
    expect(getSellerStanding(suspended, shift(today, -2)).state).not.toBe("blocked");

    const renewed = await accreditation.renewAccreditation(admin, seller.accreditationId);
    expect(renewed.adminStatus).toBe("suspended");
    expect(renewed.aaNumber).not.toBe(suspended.aaNumber);
    expect(getSuspensionPeriods(renewed)).toHaveLength(1);

    const lifted = await accreditation.liftSuspension(admin, seller.accreditationId, { liftDate: today, reason: "Cleared" });
    expect(lifted.adminStatus).toBe("active");
    expect(getSellerStanding(lifted, startDate)).toEqual({ state: "blocked", reason: "SUSPENDED" });
    expect(getSellerStanding(lifted, today).state).not.toBe("blocked");
  }, 60_000);

  it("keeps a legacy suspension period after it is lifted", async () => {
    const seller = await createSeller("legacy-suspend", shift(today, -365));
    const startDate = shift(today, -10);
    // A record from before typed history: only the date field says when the suspension began.
    await db.dbWrite(
      `mutation($id: UUID!, $start: Date!) { accreditation_update(id: $id, data: { adminStatus: "suspended", suspensionEffectiveDate: $start, history: [{ operation: "created", actorId: "seed", changedAt: "2025-01-01T00:00:00Z" }] }) }`,
      { id: seller.accreditationId, start: startDate },
    );
    const before = await accreditation.getAccreditation(admin, seller.accreditationId);
    expect(getSellerStanding(before, shift(today, -5))).toEqual({ state: "blocked", reason: "SUSPENDED" });

    const lifted = await accreditation.liftSuspension(admin, seller.accreditationId, { liftDate: today, reason: "Legacy suspension cleared" });
    expect(getSellerStanding(lifted, shift(today, -5))).toEqual({ state: "blocked", reason: "SUSPENDED" });
    expect(getSellerStanding(lifted, today).state).not.toBe("blocked");
    expect(getSuspensionPeriods(lifted)).toEqual([expect.objectContaining({ startDate, endDate: today })]);
  }, 60_000);

  it("cancels a suspension that has not started, and keeps both entries in the history", async () => {
    const seller = await createSeller("mistyped", shift(today, -30));
    const mistyped = shift(today, 364);
    await accreditation.suspendAccreditation(admin, seller.accreditationId, { startDate: mistyped, reason: "Wrong year" });
    const lifted = await accreditation.liftSuspension(admin, seller.accreditationId, { liftDate: today, reason: "Typed the wrong year" });
    expect(lifted).toMatchObject({ adminStatus: "active", suspensionEffectiveDate: null });
    expect(lifted.history.slice(-2)).toEqual([
      expect.objectContaining({ operation: "suspended", newValue: mistyped, reason: "Wrong year" }),
      expect.objectContaining({ operation: "suspension_lifted", newValue: today, reason: "Cancelled before it started. Typed the wrong year" }),
    ]);
    for (const date of [today, mistyped]) expect(getSellerStanding(lifted, date).state).not.toBe("blocked");

    // The right date, even a past one, can now be recorded, and that suspension still cannot be lifted before it began.
    await accreditation.suspendAccreditation(admin, seller.accreditationId, { startDate: shift(today, -2), reason: "Policy review" });
    await expect(accreditation.liftSuspension(admin, seller.accreditationId, { liftDate: shift(today, -3), reason: "Too early" })).rejects.toMatchObject({ status: 422 });
  }, 60_000);

  it("records a leaver on the real date over a suspension that has not started", async () => {
    const seller = await createSeller("mistyped-end", shift(today, -30));
    await accreditation.suspendAccreditation(admin, seller.accreditationId, { startDate: shift(today, 364), reason: "Wrong year" });
    const ended = await accreditation.endAccreditation(admin, seller.accreditationId, { kind: "resigned", endDate: today, reason: "Left" });
    expect(ended).toMatchObject({ adminStatus: "revoked", endDate: today, suspensionEffectiveDate: null });
    expect(ended.history.map((entry) => entry.operation).slice(-3)).toEqual(["suspended", "suspension_lifted", "revoked"]);
  }, 60_000);

  it("refuses a concurrent renewal and lift", async () => {
    const seller = await createSeller("race-renew", shift(today, -365));
    const startDate = shift(today, -1);
    await accreditation.suspendAccreditation(admin, seller.accreditationId, { startDate, reason: "Renewal race" });
    const results = await Promise.allSettled([
      accreditation.renewAccreditation(admin, seller.accreditationId),
      accreditation.liftSuspension(admin, seller.accreditationId, { liftDate: today, reason: "Lift race" }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
    expect([409, 422]).toContain(rejected.reason.status);
    const current = await accreditation.getAccreditation(admin, seller.accreditationId);
    const renewed = current.history.some((entry) => entry.operation === "renewed");
    const lifted = current.history.some((entry) => entry.operation === "suspension_lifted");
    expect(renewed && lifted).toBe(false);
  }, 60_000);

  it("refuses a competing accreditation decision", async () => {
    const seller = await createSeller("race-suspend", shift(today, -30));
    const results = await Promise.allSettled([
      accreditation.suspendAccreditation(admin, seller.accreditationId, { startDate: shift(today, -1), reason: "Race A" }),
      accreditation.suspendAccreditation(admin, seller.accreditationId, { startDate: shift(today, -1), reason: "Race B" }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
    expect([409, 422]).toContain(rejected.reason.status);
    const current = await accreditation.getAccreditation(admin, seller.accreditationId);
    expect(current.history.filter((entry) => entry.operation === "suspended")).toHaveLength(1);
  }, 60_000);

  it("only re-accredits a seller after the end date has passed", () => {
    const record = { adminStatus: "revoked" as const, endDate: shift(today, -1) };
    expect(canReaccreditSeller(record, today)).toBe(true);
    expect(canReaccreditSeller({ ...record, endDate: today }, today)).toBe(false);
    expect(canReaccreditSeller({ ...record, endDate: shift(today, 1) }, today)).toBe(false);
    expect(canReaccreditSeller({ adminStatus: "cancelled", endDate: null }, today)).toBe(true);
    expect(canReaccreditSeller({ adminStatus: "revoked", endDate: null }, today)).toBe(true);
  });

  it("ends a sales-only seller; the login closes, while a mixed account keeps office access", async () => {
    const saleOnly = await createSeller("sales-end", shift(today, -30));
    const mixed = await createSeller("mixed-end", shift(today, -30));
    const password = "Test-only-123";
    const session = await import("@/app/api/v1/session/route");
    const salesEmail = `status-sales-end-${suffix}@afhomes.local`;
    const mixedEmail = `status-mixed-end-${suffix}@afhomes.local`;
    const salesCookie = await sessionCookieFor(session.POST, salesEmail, password);
    const mixedCookie = await sessionCookieFor(session.POST, mixedEmail, password);

    await db.dbWrite(`mutation($id: UUID!) { roleAssignment_upsert(data: { userId: $id, role: "clerk", status: "active" }) }`, { id: mixed.accountId });
    const endDate = shift(today, -1);
    const ended = await accreditation.endAccreditation(admin, saleOnly.accreditationId, { kind: "resigned", endDate, reason: "Resigned" });
    expect(ended.adminStatus).toBe("revoked");
    expect(ended.endDate).toBe(endDate);
    expect(getSellerStanding(ended, endDate).state).not.toBe("blocked");
    expect(getSellerStanding(ended, today)).toEqual({ state: "blocked", reason: "ENDED" });
    await accreditation.endAccreditation(admin, mixed.accreditationId, { kind: "terminated", endDate, reason: "Terminated" });

    await expect(auth.requireActor(salesCookie, { allowPasswordChange: true })).rejects.toMatchObject({ status: 403, code: "accreditation_ended" });
    await expect(auth.requireActor(mixedCookie, { allowPasswordChange: true })).resolves.toBeTruthy();
    await expect(sessionCookieFor(session.POST, salesEmail, password)).rejects.toThrow();
    await expect(sessionCookieFor(session.POST, mixedEmail, password)).resolves.toBeTruthy();
    await expect(network.transferMember(admin, saleOnly.memberId, parentId, { designation: "SM" })).rejects.toMatchObject({ status: 409 });
  }, 60_000);

  it("deactivates by role and keeps office access on a mixed login", async () => {
    const salesOnly = await createSeller("deactivate", shift(today, -30));
    const mixed = await createSeller("mixed-status", shift(today, -30));
    const leader = await createSeller("leader-status", shift(today, -30));
    const session = await import("@/app/api/v1/session/route");
    const salesEmail = `status-deactivate-${suffix}@afhomes.local`;
    const mixedEmail = `status-mixed-status-${suffix}@afhomes.local`;
    const salesCookie = await sessionCookieFor(session.POST, salesEmail, "Test-only-123");
    const mixedCookie = await sessionCookieFor(session.POST, mixedEmail, "Test-only-123");
    await db.dbWrite(`mutation($id: UUID!) { roleAssignment_upsert(data: { userId: $id, role: "clerk", status: "active" }) }`, { id: mixed.accountId });

    await network.changeMemberStatus(admin, salesOnly.memberId, "inactive");
    const salesAccount = await (await import("@/server/repositories/organization")).loadAccount(salesOnly.accountId);
    expect(salesAccount?.status).toBe("deactivated");
    await expect(auth.requireActor(salesCookie, { allowPasswordChange: true })).rejects.toMatchObject({ status: 403, code: "account_not_active" });
    await network.changeMemberStatus(admin, salesOnly.memberId, "active");
    expect((await auth.requireActor(salesCookie, { allowPasswordChange: true })).identity.status).toBe("active");

    await network.changeMemberStatus(admin, mixed.memberId, "inactive");
    const mixedAccount = await (await import("@/server/repositories/organization")).loadAccount(mixed.accountId);
    expect(mixedAccount?.status).toBe("active");
    await expect(auth.requireActor(mixedCookie, { allowPasswordChange: true })).resolves.toBeTruthy();
    await network.changeMemberStatus(admin, mixed.memberId, "active");

    await network.changeMemberStatus(svd, leader.memberId, "inactive");
    const leaderAccount = await (await import("@/server/repositories/organization")).loadAccount(leader.accountId);
    expect(leaderAccount?.status).toBe("active");
    await network.changeMemberStatus(admin, leader.memberId, "active");
  }, 60_000);

  it("ends a leader and records the seat vacancy", async () => {
    const leader = await network.commitAccreditedSeller(superAdmin, {
      mode: "IST", sellerIdentity: "new",
      firstName: "Leader", middleName: "", noMiddleName: true, lastName: "Status", suffix: null,
      mobileNumber: `0918${String(suffix).slice(-7)}`, dateOfBirth: "1990-01-01",
      email: `status-leader-${suffix}@afhomes.local`, initialPassword: "Test-only-123",
      profilePhotoName: null, street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
      designation: "SVD", parentId: null, teamName: `Leader ${suffix}`,
      cardApplicationDate: "2025-08-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1",
      gender: "Male", civilStatus: "Single", governmentIdType: "Passport", governmentIdNumber: "P1234567",
      approvedStart: shift(today, -30), accreditationStatus: "accredited", aaMethod: "automatic",
    });
    createdMemberIds.push(leader.memberId);
    createdAccountIds.push(leader.accountId);
    createdAccreditationIds.push(leader.accreditationId);
    const endDate = shift(today, -1);
    const ended = await accreditation.endAccreditation(admin, leader.accreditationId, { kind: "resigned", endDate, reason: "Resigned" });
    expect(ended.adminStatus).toBe("revoked");
    const vacancy = (await network.listSeatVacancies(admin)).find((row) => row.seatMemberId === leader.memberId);
    expect(vacancy).toMatchObject({ holderEndDate: endDate, startDate: shift(endDate, 1), filledOn: null });
  }, 60_000);

  it("bumps the accreditation version when a member is deleted", async () => {
    const seller = await createSeller("delete-version", shift(today, -30));
    const before = await db.dbRead<{ accreditation: { rowVersion: number } | null }>(
      `query($id: UUID!) { accreditation(id: $id) { rowVersion } }`,
      { id: seller.accreditationId },
    );
    await network.deleteMember(admin, seller.memberId);
    const after = await db.dbRead<{ accreditation: { adminStatus: string; rowVersion: number } | null }>(
      `query($id: UUID!) { accreditation(id: $id) { adminStatus rowVersion } }`,
      { id: seller.accreditationId },
    );
    expect(after.accreditation?.adminStatus).toBe("cancelled");
    expect(after.accreditation?.rowVersion).toBe((before.accreditation?.rowVersion ?? 0) + 1);
  }, 60_000);

  it("ends a leader after a seat vacancy already recorded the end date", async () => {
    const leader = await network.commitAccreditedSeller(superAdmin, {
      mode: "IST", sellerIdentity: "new",
      firstName: "Leader", middleName: "", noMiddleName: true, lastName: "VacancyEnd", suffix: null,
      mobileNumber: `0919${String(suffix).slice(-7)}`, dateOfBirth: "1990-01-01",
      email: `status-vacancy-end-${suffix}@afhomes.local`, initialPassword: "Test-only-123",
      profilePhotoName: null, street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
      designation: "SVD", parentId: null, teamName: `Vacancy End ${suffix}`,
      cardApplicationDate: "2025-08-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1",
      gender: "Male", civilStatus: "Single", governmentIdType: "Passport", governmentIdNumber: "P1234567",
      approvedStart: shift(today, -30), accreditationStatus: "accredited", aaMethod: "automatic",
    });
    createdMemberIds.push(leader.memberId);
    createdAccountIds.push(leader.accountId);
    createdAccreditationIds.push(leader.accreditationId);
    const endDate = shift(today, -1);
    await network.recordSeatVacancy(admin, leader.memberId, endDate);
    const ended = await accreditation.endAccreditation(admin, leader.accreditationId, { kind: "resigned", endDate, reason: "Resigned after vacancy" });
    expect(ended.adminStatus).toBe("revoked");
    expect(ended.endDate).toBe(endDate);
    const vacancy = (await network.listSeatVacancies(admin)).find((row) => row.seatMemberId === leader.memberId);
    expect(vacancy).toMatchObject({ holderEndDate: endDate, startDate: shift(endDate, 1), filledOn: null });
  }, 60_000);

  it("accredits a returning leaver again under a new number with the same login", async () => {
    const ended = await createSeller("returning", shift(today, -30));
    await accreditation.endAccreditation(admin, ended.accreditationId, { kind: "resigned", endDate: shift(today, -1), reason: "Resigned" });
    const old = await network.getMember(admin, ended.memberId);
    const returning = await network.createAccreditedSeller(admin, {
      mode: "OST", sellerIdentity: "existing", existingAccountId: ended.accountId, returningMemberId: ended.memberId,
      firstName: "Status", middleName: "", noMiddleName: true, lastName: "returning", suffix: null,
      mobileNumber: `0917${String(suffix).slice(-7)}`, dateOfBirth: "1990-01-01",
      email: `status-returning-${suffix}@afhomes.local`,
      profilePhotoName: null, street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
      designation: "OST", parentId,
      cardApplicationDate: "2025-08-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1",
      gender: "Male", civilStatus: "Single", governmentIdType: "Passport", governmentIdNumber: "P1234567",
      approvedStart: today, accreditationStatus: "accredited", aaMethod: "automatic",
    });
    createdMemberIds.push(returning.memberId);
    createdAccreditationIds.push(returning.accreditationId);
    expect(returning.memberId).not.toBe(ended.memberId);
    expect(returning.aaNumber).not.toBe(ended.aaNumber);
    const oldAfter = await network.getMember(admin, ended.memberId);
    expect(oldAfter.accountId).toBeNull();
    expect(oldAfter.parentId).toBe(old.parentId);
    const newMember = await network.getMember(admin, returning.memberId);
    expect(newMember.accountId).toBe(ended.accountId);
    expect(newMember.aaNumber).toBe(returning.aaNumber);
    // The old and the new record share the email, so an ordinary save of either one must not call it a duplicate.
    for (const row of [oldAfter, newMember]) {
      await expect(network.updateMember(admin, row.id, { email: row.sellerProfile!.email, facebook: "returning.seller" })).resolves.toMatchObject({ sellerProfile: { facebook: "returning.seller" } });
    }
  }, 60_000);

  it("allows only one concurrent re-accreditation for the same login", async () => {
    const ended = await createSeller("race-return", shift(today, -30));
    await accreditation.endAccreditation(admin, ended.accreditationId, { kind: "resigned", endDate: shift(today, -1), reason: "Resigned" });
    const email = `status-race-return-${suffix}@afhomes.local`;
    const payload = {
      mode: "OST" as const, sellerIdentity: "existing" as const, existingAccountId: ended.accountId, returningMemberId: ended.memberId,
      firstName: "Status", middleName: "", noMiddleName: true, lastName: "race-return", suffix: null,
      mobileNumber: `0917${String(suffix).slice(-7)}`, dateOfBirth: "1990-01-01", email,
      profilePhotoName: null, street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
      designation: "OST" as const, parentId,
      cardApplicationDate: "2025-08-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1" as const,
      gender: "Male", civilStatus: "Single", governmentIdType: "Passport", governmentIdNumber: "P1234567",
      approvedStart: today, accreditationStatus: "accredited" as const, aaMethod: "automatic" as const,
    };
    const results = await Promise.allSettled([
      network.createAccreditedSeller(admin, payload),
      network.createAccreditedSeller(admin, payload),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ status: 409 });
    const returning = results.find((result) => result.status === "fulfilled") as PromiseFulfilledResult<Awaited<ReturnType<typeof network.createAccreditedSeller>>>;
    createdMemberIds.push(returning.value.memberId);
    createdAccreditationIds.push(returning.value.accreditationId);
    const matches = (await network.listMembers(admin)).filter((member) => member.sellerProfile?.email === email);
    expect(matches).toHaveLength(2);
  }, 120_000);

  it("allows more than one return cycle with the same email", async () => {
    const first = await createSeller("multi-return", shift(today, -60));
    const email = `status-multi-return-${suffix}@afhomes.local`;
    await accreditation.endAccreditation(admin, first.accreditationId, { kind: "resigned", endDate: shift(today, -40), reason: "First end" });
    const payload = (returningMemberId: string, existingAccountId: string, lastName: string, approvedStart: string) => ({
      mode: "OST" as const, sellerIdentity: "existing" as const, existingAccountId, returningMemberId,
      firstName: "Status", middleName: "", noMiddleName: true, lastName, suffix: null,
      mobileNumber: `0917${String(suffix).slice(-7)}`, dateOfBirth: "1990-01-01", email,
      profilePhotoName: null, street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
      designation: "OST" as const, parentId,
      cardApplicationDate: "2025-08-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1" as const,
      gender: "Male", civilStatus: "Single", governmentIdType: "Passport", governmentIdNumber: "P1234567",
      approvedStart, accreditationStatus: "accredited" as const, aaMethod: "automatic" as const,
    });
    const second = await network.createAccreditedSeller(admin, payload(first.memberId, first.accountId, "MultiReturnTwo", shift(today, -20)));
    createdMemberIds.push(second.memberId);
    createdAccreditationIds.push(second.accreditationId);
    await accreditation.endAccreditation(admin, second.accreditationId, { kind: "resigned", endDate: shift(today, -10), reason: "Second end" });
    const third = await network.createAccreditedSeller(admin, payload(second.memberId, first.accountId, "MultiReturnThree", today));
    createdMemberIds.push(third.memberId);
    createdAccreditationIds.push(third.accreditationId);
    const matches = (await network.listMembers(admin)).filter((member) => member.sellerProfile?.email === email);
    expect(matches).toHaveLength(3);
  }, 120_000);

  it("refuses re-accreditation while the end date is still in the future", async () => {
    const ended = await createSeller("future-end", shift(today, -30));
    await accreditation.endAccreditation(admin, ended.accreditationId, { kind: "resigned", endDate: shift(today, 1), reason: "Future end" });
    await expect(network.createAccreditedSeller(admin, {
      mode: "OST", sellerIdentity: "existing", existingAccountId: ended.accountId, returningMemberId: ended.memberId,
      firstName: "Status", middleName: "", noMiddleName: true, lastName: "future-end", suffix: null,
      mobileNumber: `0917${String(suffix).slice(-7)}`, dateOfBirth: "1990-01-01",
      email: `status-future-end-${suffix}@afhomes.local`,
      profilePhotoName: null, street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
      designation: "OST", parentId,
      cardApplicationDate: "2025-08-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1",
      gender: "Male", civilStatus: "Single", governmentIdType: "Passport", governmentIdNumber: "P1234567",
      approvedStart: today, accreditationStatus: "accredited", aaMethod: "automatic",
    })).rejects.toMatchObject({ status: 409, code: "not_returning" });
  }, 60_000);

  it("creates a new login for a returning seller who never had one", async () => {
    const { newId } = await import("@/server/services/common");
    const oldMemberId = newId();
    const oldAccreditationId = newId();
    const email = `status-returning-new-${suffix}@afhomes.local`;
    await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, {
      d: {
        id: oldMemberId, displayName: "Returning No Login", designation: "OST", branchId: "branch-a", status: "active",
        normalizedEmail: email, referralCode: `ref-${oldMemberId}`,
      },
    });
    await db.dbWrite(`mutation($d: Accreditation_Data!) { accreditation_insert(data: $d) }`, {
      d: {
        id: oldAccreditationId, memberId: oldMemberId, classification: "OST", adminStatus: "revoked",
        effectiveDate: shift(today, -30), expiryDate: shift(today, 335), endDate: shift(today, -1), aaNumber: `AA-${suffix}-NL`,
      },
    });
    createdMemberIds.push(oldMemberId);
    createdAccreditationIds.push(oldAccreditationId);

    const returning = await network.createAccreditedSeller(admin, {
      mode: "OST", sellerIdentity: "new", existingAccountId: null, returningMemberId: oldMemberId,
      firstName: "Status", middleName: "", noMiddleName: true, lastName: "returning-new", suffix: null,
      mobileNumber: `0917${String(suffix).slice(-7)}`, dateOfBirth: "1990-01-01", email,
      initialPassword: "Test-only-123",
      profilePhotoName: null, street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
      designation: "OST", parentId,
      cardApplicationDate: "2025-08-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1",
      gender: "Male", civilStatus: "Single", governmentIdType: "Passport", governmentIdNumber: "P1234567",
      approvedStart: today, accreditationStatus: "accredited", aaMethod: "automatic",
    });
    createdMemberIds.push(returning.memberId);
    createdAccreditationIds.push(returning.accreditationId);
    createdAccountIds.push(returning.accountId);
    const oldAfter = await network.getMember(admin, oldMemberId);
    expect(oldAfter.accountId).toBeNull();
    const newMember = await network.getMember(admin, returning.memberId);
    expect(newMember.accountId).toBe(returning.accountId);
  }, 60_000);
});
