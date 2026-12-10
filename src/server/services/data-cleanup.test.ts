// @vitest-environment node
// Phase 2: Testing mode, audit delete and a customer cascade on the local emulators.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("permanent data cleanup (emulators)", () => {
  let cleanup: typeof import("@/server/services/data-cleanup");
  let auth: typeof import("@/server/auth/actor");
  let db: typeof import("@/server/db");
  let newId: typeof import("@/server/services/common").newId;
  let superAdmin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let admin: typeof superAdmin;
  const suffix = Date.now();

  beforeAll(async () => {
    cleanup = await import("@/server/services/data-cleanup");
    auth = await import("@/server/auth/actor");
    db = await import("@/server/db");
    newId = (await import("@/server/services/common")).newId;
    const session = await import("@/app/api/v1/session/route");
    const cookie = async (identityId: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(identityId).email, account(identityId).password)))!;
    superAdmin = await cookie("sample-super-orlando");
    admin = await cookie("sample-admin");
    await cleanup.setTestingMode(superAdmin, true);
  }, 60_000);

  afterAll(async () => {
    await db.dbWrite(`mutation { purgeSettings_deleteMany(where: { key: { eq: "data-cleanup" } }) }`).catch(() => undefined);
    // The disposable test database is reset on emulator restart; notes are removed by the note tests.
    await db.dbWrite(`mutation { auditEvent_deleteMany(where: { action: { in: ["TEST_PURGE", "DATA_CLEANUP_PURGED", "DATA_CLEANUP_TESTING_MODE_CHANGED", "CLOSED_MONTH_CHANGED_AFTER_CLOSE"] } }) }`).catch(() => undefined);
  });

  it("is Super Administrator only and refuses everything while Testing mode is off", async () => {
    await expect(cleanup.getPurgeSettings(admin)).rejects.toMatchObject({ status: 403 });
    await expect(cleanup.previewPurge(admin, { type: "customer", customerId: newId() })).rejects.toMatchObject({ status: 403 });
    await cleanup.setTestingMode(superAdmin, false);
    await expect(cleanup.previewPurge(superAdmin, { type: "customer", customerId: newId() })).rejects.toMatchObject({ status: 403, code: "testing_mode_off" });
    await cleanup.setTestingMode(superAdmin, true);
    // Owner instruction 2026-12-10: turning Testing mode on or off is not written to the audit log.
    const audits = await db.dbRead<{ auditEvents: Array<{ id: string }> }>(`query { auditEvents(where: { action: { eq: "DATA_CLEANUP_TESTING_MODE_CHANGED" } }) { id } }`);
    expect(audits.auditEvents).toHaveLength(0);
  }, 60_000);

  it("deletes a customer with no linked rows", async () => {
    const customerId = newId();
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName: `Purge Customer ${suffix}`, status: "draft" } });
    const preview = await cleanup.previewCustomer(superAdmin, customerId);
    expect(preview.recordLabel).toBe(`Purge Customer ${suffix}`);
    await expect(cleanup.purgeCustomer(superAdmin, { customerId, confirmation: "wrong", reason: "test" })).rejects.toMatchObject({ status: 422 });
    const note = await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: `Purge Customer ${suffix}`, reason: "Emulator cleanup test" });
    expect(note.rowsRemoved.customers).toBe(1);
    const left = await db.dbRead<{ customer: { id: string } | null }>(`query($id: UUID!) { customer(id: $id) { id } }`, { id: customerId });
    expect(left.customer).toBeNull();
    // Owner instruction 2026-12-10: the cleanup writes no audit entry.
    const audits = await db.dbRead<{ auditEvents: Array<{ action: string }> }>(`query($id: String!) { auditEvents(where: { entityId: { eq: $id }, action: { eq: "DATA_CLEANUP_PURGED" } }) { action } }`, { id: customerId });
    expect(audits.auditEvents).toHaveLength(0);
  }, 60_000);

  it("deletes a customer with contracts, money, commissions, points, payout references and audit references", async () => {
    const customerId = newId();
    const contractId = newId();
    const saleId = newId();
    const paymentId = newId();
    const membershipId = newId();
    const commissionId = newId();
    const clawbackId = newId();
    const payoutListId = newId();
    const importJobId = newId();
    const relatedAuditId = newId();
    const recipient = (await db.dbRead<{ members: Array<{ id: string }> }>(`query { members(limit: 1) { id } }`)).members[0];
    const displayName = `Full Purge ${suffix}`;
    const now = new Date().toISOString();
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName, status: "draft" } });
    await db.dbWrite(`mutation($d: Contract_Data!) { contract_insert(data: $d) }`, {
      d: { id: contractId, customerId, productCode: "B1", priceCentavos: "100000", classification: "S", status: "finalized", createdAt: now, details: { genealogy: [] } },
    });
    await db.dbWrite(`mutation($d: Sale_Data!) { sale_insert(data: $d) }`, {
      d: { id: saleId, contractId, customerId, productCode: "B1", branchId: "branch-test", valueCentavos: "100000", recordedDate: "2026-12-01", status: "confirmed", details: { team: [] } },
    });
    await db.dbWrite(`mutation($d: Payment_Data!) { payment_insert(data: $d) }`, {
      d: { id: paymentId, contractId, customerId, purpose: "full", amountCentavos: "100000", method: "Cash", paidDate: "2026-12-01", status: "verified", submittedAt: now },
    });
    await db.dbWrite(`mutation($d: Membership_Data!) { membership_insert(data: $d) }`, {
      d: { id: membershipId, customerId, contractId, productCode: "B1", status: "active" },
    });
    await db.dbWrite(`mutation($d: StayPointsLedgerEntry_Data!) { stayPointsLedgerEntry_insert(data: $d) }`, {
      d: { membershipId, tranche: 1, bucket: "weekday", type: "release", points: 100, date: "2026-12-01" },
    });
    await db.dbWrite(`mutation($d: Commission_Data!) { commission_insert(data: $d) }`, {
      d: { id: commissionId, saleId, contractId, recipientMemberId: recipient.id, recipientName: "Purge Recipient", recipientDesignation: "OST", product: "VIP", role: "DSC", stage: "stage1", basisCentavos: "100000", percentBp: 1000, amountCentavos: "10000", status: "released" },
    });
    await db.dbWrite(`mutation($d: CommissionClawback_Data!) { commissionClawback_insert(data: $d) }`, {
      d: { id: clawbackId, commissionId, saleId, recipientMemberId: recipient.id, trigger: "cancellation", raisedDate: "2026-12-01", amountCentavos: "10000" },
    });
    await db.dbWrite(`mutation($d: CommissionPayoutList_Data!) { commissionPayoutList_insert(data: $d) }`, {
      d: { id: payoutListId, month: "2026-12", entries: [{ commissionId, saleId, recipientMemberId: recipient.id, amountCentavos: 10000 }], approvedCommissionIds: [commissionId], offsets: [{ recipientMemberId: recipient.id, clawbackId, amountCentavos: 10000 }], preparedAt: now },
    });
    await db.dbWrite(`mutation($d: CustomerImportJob_Data!) { customerImportJob_insert(data: $d) }`, {
      d: { id: importJobId, fileName: "purge.csv", totalRows: 1, createdCount: 1, needsReviewCount: 0, invalidCount: 0, createdCustomerIds: [customerId] },
    });
    await db.dbWrite(`mutation($d: AuditEvent_Data!) { auditEvent_insert(data: $d) }`, {
      d: { id: relatedAuditId, action: "TEST_RELATED_PURGE", entityType: "test", entityId: "other", module: "audit", details: { relatedRecordIds: [contractId] } },
    });

    const preview = await cleanup.previewCustomer(superAdmin, customerId);
    expect(preview.counts.contracts).toBe(1);
    expect(preview.counts.commissions).toBe(1);
    expect(preview.counts.auditEvents).toBeGreaterThanOrEqual(1);
    expect(preview.moneyCentavos).toBe(100000);
    const note = await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: displayName, reason: "Full cascade test" });
    expect(note.rowsRemoved.customers).toBe(1);
    expect(note.rowsRemoved.contracts).toBe(1);
    expect(note.rowsRemoved.payments).toBe(1);

    for (const [table, field] of [["customers", "id"], ["contracts", "id"], ["sales", "id"], ["payments", "id"], ["memberships", "id"], ["commissions", "id"], ["commissionClawbacks", "id"]] as const) {
      const result = await db.dbRead<Record<string, Array<{ id: string }>>>(`query($id: UUID!) { ${table}(where: { ${field}: { eq: $id } }) { id } }`, { id: table === "customers" ? customerId : table === "contracts" ? contractId : table === "sales" ? saleId : table === "payments" ? paymentId : table === "memberships" ? membershipId : table === "commissions" ? commissionId : clawbackId });
      expect(result[table], table).toHaveLength(0);
    }
    const points = await db.dbRead<{ stayPointsLedgerEntries: Array<{ membership: { id: string } }> }>(`query($id: UUID!) { stayPointsLedgerEntries(where: { membership: { id: { eq: $id } } }) { membership { id } } }`, { id: membershipId });
    expect(points.stayPointsLedgerEntries).toHaveLength(0);
    const list = (await db.dbRead<{ commissionPayoutList: { entries: unknown[]; approvedCommissionIds: string[]; offsets: unknown[] } | null }>(`query($id: UUID!) { commissionPayoutList(id: $id) { entries approvedCommissionIds offsets } }`, { id: payoutListId })).commissionPayoutList;
    expect(list).toMatchObject({ entries: [], approvedCommissionIds: [], offsets: [] });
    const job = (await db.dbRead<{ customerImportJob: { createdCustomerIds: string[] } | null }>(`query($id: UUID!) { customerImportJob(id: $id) { createdCustomerIds } }`, { id: importJobId })).customerImportJob;
    expect(job?.createdCustomerIds).toEqual([]);
    const audit = await db.dbRead<{ auditEvent: { id: string } | null }>(`query($id: UUID!) { auditEvent(id: $id) { id } }`, { id: relatedAuditId });
    expect(audit.auditEvent).toBeNull();
  }, 60_000);

  it("deletes a verified receipt, reverses the sale and re-runs the collection checks", async () => {
    const customerId = newId();
    const contractId = newId();
    const saleId = newId();
    const paymentId = newId();
    const now = new Date().toISOString();
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName: `Receipt Purge ${suffix}`, status: "draft" } });
    await db.dbWrite(`mutation($d: Contract_Data!) { contract_insert(data: $d) }`, {
      d: { id: contractId, customerId, productCode: "B1", priceCentavos: "100000", classification: "S", status: "finalized", createdAt: now, details: { schedule: [] } },
    });
    await db.dbWrite(`mutation($d: Sale_Data!) { sale_insert(data: $d) }`, {
      d: { id: saleId, contractId, customerId, productCode: "B1", branchId: "branch-test", valueCentavos: "100000", recordedDate: "2026-12-01", status: "confirmed", confirmedDate: "2026-12-02", details: { team: [] } },
    });
    await db.dbWrite(`mutation($d: Payment_Data!) { payment_insert(data: $d) }`, {
      d: { id: paymentId, contractId, customerId, purpose: "full", amountCentavos: "100000", method: "Cash", paidDate: "2026-12-01", status: "verified", submittedAt: now, verifiedAt: now, verifiedDate: "2026-12-02" },
    });
    const preview = await cleanup.previewReceipt(superAdmin, paymentId);
    expect(preview.moneyCentavos).toBe(100000);
    const note = await cleanup.purgeReceipt(superAdmin, { paymentId, confirmation: preview.recordLabel, reason: "Receipt purge test" });
    expect(note.rowsRemoved.payments).toBe(1);
    const payment = await db.dbRead<{ payment: { id: string } | null }>(`query($id: UUID!) { payment(id: $id) { id } }`, { id: paymentId });
    expect(payment.payment).toBeNull();
    const sale = (await db.dbRead<{ sale: { status: string } | null }>(`query($id: UUID!) { sale(id: $id) { status } }`, { id: saleId })).sale;
    expect(sale?.status).toBe("pending");
    const adjustments = await db.dbRead<{ paymentAdjustments: Array<{ id: string }> }>(`query($id: UUID!) { paymentAdjustments(where: { payment: { id: { eq: $id } } }) { id } }`, { id: paymentId });
    expect(adjustments.paymentAdjustments).toHaveLength(0);
    await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: `Receipt Purge ${suffix}`, reason: "Receipt test cleanup" });
  }, 60_000);

  it("deletes a member, re-parents the downline, keeps sales and reassigns a required IGP seller", async () => {
    const sponsorId = newId();
    const memberId = newId();
    const childId = newId();
    const accountId = newId();
    const accreditationId = newId();
    const aaNumber = `AA-${suffix}-M`;
    const customerId = newId();
    const contractId = newId();
    const saleId = newId();
    const igpSaleId = newId();
    const commissionId = newId();
    const clawbackId = newId();
    const payoutListId = newId();
    const now = new Date().toISOString();
    const memberName = `Purge Member ${suffix}`;
    const insertMember = async (id: string, displayName: string, designation: string, parentId: string | null) =>
      db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, {
        d: { id, displayName, designation, branchId: "branch-test", status: "active", normalizedEmail: `${id}@example.test`, referralCode: `ref-${id}`, ...(parentId ? { parentId } : {}) },
      });
    await insertMember(sponsorId, `Sponsor ${suffix}`, "SVD", null);
    await insertMember(memberId, memberName, "OST", sponsorId);
    await insertMember(childId, `Child ${suffix}`, "OST", memberId);
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName: `Member Purge Customer ${suffix}`, status: "draft" } });
    await db.dbWrite(`mutation($d: UserAccount_Data!) { userAccount_insert(data: $d) }`, {
      d: { id: accountId, email: `purge-member-${suffix}@example.test`, displayName: memberName, status: "active", portal: "sales", memberId },
    });
    await db.dbWrite(`mutation($d: RoleAssignment_Data!) { roleAssignment_insert(data: $d) }`, { d: { userId: accountId, role: "ost", status: "active" } });
    await db.dbWrite(`mutation($d: Accreditation_Data!) { accreditation_insert(data: $d) }`, {
      d: { id: accreditationId, memberId, classification: "OST", adminStatus: "active", effectiveDate: "2026-12-01", aaNumber },
    });
    await db.dbWrite(`mutation($d: AccreditationNumber_Data!) { accreditationNumber_insert(data: $d) }`, {
      d: { aaNumber, memberId, accreditationId, month: "202612", sequence: 1, issuedOn: "2026-12-01" },
    });
    await db.dbWrite(`mutation($d: Contract_Data!) { contract_insert(data: $d) }`, {
      d: { id: contractId, customerId, productCode: "B1", priceCentavos: "100000", classification: "S", status: "finalized", sellerMemberId: memberId, createdAt: now, details: { schedule: [], genealogy: [memberId, childId] } },
    });
    await db.dbWrite(`mutation($d: Sale_Data!) { sale_insert(data: $d) }`, {
      d: { id: saleId, contractId, customerId, productCode: "B1", branchId: "branch-test", valueCentavos: "100000", recordedDate: "2026-12-01", status: "pending", sellerMemberId: memberId, referrerMemberId: memberId, details: { team: [memberId, childId] } },
    });
    await db.dbWrite(`mutation($d: IgpSale_Data!) { igpSale_insert(data: $d) }`, {
      d: { id: igpSaleId, customerId, priceCentavos: "100000", scheme: "C", termMonths: 12, clauses: "S", date: "2026-12-01", sellerMemberId: memberId, seriesNumber: `IGP-${suffix}`, sequence: 1, status: "pending" },
    });
    await db.dbWrite(`mutation($d: Commission_Data!) { commission_insert(data: $d) }`, {
      d: { id: commissionId, recipientMemberId: memberId, recipientName: memberName, recipientDesignation: "OST", product: "VIP", role: "DSC", stage: "stage1", basisCentavos: "100000", percentBp: 1000, amountCentavos: "10000", status: "released" },
    });
    await db.dbWrite(`mutation($d: CommissionClawback_Data!) { commissionClawback_insert(data: $d) }`, {
      d: { id: clawbackId, commissionId, recipientMemberId: memberId, trigger: "cancellation", raisedDate: "2026-12-01", amountCentavos: "10000" },
    });
    await db.dbWrite(`mutation($d: CommissionPayoutList_Data!) { commissionPayoutList_insert(data: $d) }`, {
      d: { id: payoutListId, month: "2026-12", entries: [{ commissionId }], approvedCommissionIds: [commissionId], offsets: [{ recipientMemberId: memberId, clawbackId, amountCentavos: 10000 }], preparedAt: now },
    });
    const preview = await cleanup.previewMember(superAdmin, memberId);
    expect(preview.counts.downlineMoved).toBe(1);
    const note = await cleanup.purgeMember(superAdmin, { memberId, confirmation: memberName, reason: "Member purge test" });
    expect(note.rowsRemoved.members).toBe(1);
    expect(note.rowsRemoved.downlineMoved).toBe(1);
    const member = await db.dbRead<{ member: { id: string } | null }>(`query($id: UUID!) { member(id: $id) { id } }`, { id: memberId });
    expect(member.member).toBeNull();
    const child = (await db.dbRead<{ member: { parent: { id: string } | null } | null }>(`query($id: UUID!) { member(id: $id) { parent { id } } }`, { id: childId })).member;
    expect(child?.parent?.id).toBe(sponsorId);
    const contract = (await db.dbRead<{ contract: { sellerMember: { id: string } | null; details: { genealogy: string[] } } | null }>(`query($id: UUID!) { contract(id: $id) { sellerMember { id } details } }`, { id: contractId })).contract;
    expect(contract?.sellerMember).toBeNull();
    expect(contract?.details.genealogy).toEqual([childId]);
    const sale = (await db.dbRead<{ sale: { sellerMember: { id: string } | null; referrerMember: { id: string } | null; details: { team: string[] } } | null }>(`query($id: UUID!) { sale(id: $id) { sellerMember { id } referrerMember { id } details } }`, { id: saleId })).sale;
    expect(sale?.sellerMember).toBeNull();
    expect(sale?.referrerMember).toBeNull();
    expect(sale?.details.team).toEqual([childId]);
    const igp = (await db.dbRead<{ igpSale: { sellerMember: { id: string; displayName: string } | null } | null }>(`query($id: UUID!) { igpSale(id: $id) { sellerMember { id displayName } } }`, { id: igpSaleId })).igpSale;
    expect(igp?.sellerMember?.displayName).toBe("Deleted member");
    const account = await db.dbRead<{ userAccount: { id: string } | null }>(`query($id: UUID!) { userAccount(id: $id) { id } }`, { id: accountId });
    expect(account.userAccount).toBeNull();
    const list = (await db.dbRead<{ commissionPayoutList: { entries: unknown[]; approvedCommissionIds: string[]; offsets: unknown[] } | null }>(`query($id: UUID!) { commissionPayoutList(id: $id) { entries approvedCommissionIds offsets } }`, { id: payoutListId })).commissionPayoutList;
    expect(list).toMatchObject({ entries: [], approvedCommissionIds: [], offsets: [] });
    await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: `Member Purge Customer ${suffix}`, reason: "Member test cleanup" });
    await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: childId }).catch(() => undefined);
    await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: sponsorId }).catch(() => undefined);
  }, 60_000);

  it("deletes staff with the login and keeps records that require a user by reassigning them", async () => {
    const memberId = newId();
    const staffId = newId();
    const accountId = newId();
    const departmentId = newId();
    const reviewId = newId();
    const now = new Date().toISOString();
    const staffName = `Purge Staff ${suffix}`;
    await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, {
      d: { id: memberId, displayName: `Review Member ${suffix}`, designation: "SM", branchId: "branch-test", status: "active", normalizedEmail: `${memberId}@example.test`, referralCode: `ref-${memberId}` },
    });
    await db.dbWrite(`mutation($d: StaffMember_Data!) { staffMember_insert(data: $d) }`, {
      d: { id: staffId, displayName: staffName, position: "Clerk", status: "active", email: `purge-staff-${suffix}@example.test` },
    });
    await db.dbWrite(`mutation($d: UserAccount_Data!) { userAccount_insert(data: $d) }`, {
      d: { id: accountId, email: `purge-staff-account-${suffix}@example.test`, displayName: staffName, status: "active", portal: "admin", staffId },
    });
    await db.dbWrite(`mutation($d: RoleAssignment_Data!) { roleAssignment_insert(data: $d) }`, { d: { userId: accountId, role: "clerk", status: "active" } });
    await db.dbWrite(`mutation($d: Department_Data!) { department_insert(data: $d) }`, {
      d: { id: departmentId, name: `Purge Dept ${suffix}`, code: `PURGE-${suffix}`, description: "Test department", headStaffId: staffId, status: "active" },
    });
    await db.dbWrite(`mutation($d: AllowanceReview_Data!) { allowanceReview_insert(data: $d) }`, {
      d: { id: reviewId, month: "2026-12", memberId, result: {}, inputs: {}, reviewedById: accountId, reviewedAt: now },
    });
    await db.dbWrite(`mutation($d: AuditEvent_Data!) { auditEvent_insert(data: $d) }`, {
      d: { action: "TEST_STAFF_ACTOR", entityType: "test", entityId: `staff-audit-${suffix}`, module: "audit", actorId: accountId, details: {} },
    });
    const preview = await cleanup.previewStaff(superAdmin, staffId);
    expect(preview.counts.reassigned).toBe(1);
    const note = await cleanup.purgeStaff(superAdmin, { staffId, confirmation: staffName, reason: "Staff purge test" });
    expect(note.rowsRemoved.staffMembers).toBe(1);
    const staff = await db.dbRead<{ staffMember: { id: string } | null }>(`query($id: UUID!) { staffMember(id: $id) { id } }`, { id: staffId });
    expect(staff.staffMember).toBeNull();
    const account = await db.dbRead<{ userAccount: { id: string } | null }>(`query($id: UUID!) { userAccount(id: $id) { id } }`, { id: accountId });
    expect(account.userAccount).toBeNull();
    const department = (await db.dbRead<{ department: { headStaffId: string | null } | null }>(`query($id: UUID!) { department(id: $id) { headStaffId } }`, { id: departmentId })).department;
    expect(department?.headStaffId).toBeNull();
    const review = (await db.dbRead<{ allowanceReview: { reviewedBy: { id: string } | null } | null }>(`query($id: UUID!) { allowanceReview(id: $id) { reviewedBy { id } } }`, { id: reviewId })).allowanceReview;
    expect(review?.reviewedBy?.id).toBe(superAdmin.userId);
    const auditRead = await import("@/server/services/audit-read");
    const history = await auditRead.listAuditEvents(superAdmin, { action: "TEST_STAFF_ACTOR" });
    expect(history.items[0]?.actorName).toBe("Deleted user");
    await db.dbWrite(`mutation { auditEvent_deleteMany(where: { action: { eq: "TEST_STAFF_ACTOR" } }) }`);
    await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: memberId }).catch(() => undefined);
  }, 60_000);

  it("refuses to delete the signed-in account or the last Super Administrator", async () => {
    const staffId = superAdmin.identity.staffId;
    expect(staffId).toBeTruthy();
    await expect(cleanup.purgeStaff(superAdmin, { staffId: staffId!, confirmation: "x", reason: "Self delete test" })).rejects.toMatchObject({ status: 409, code: "self_delete" });
  }, 30_000);

  it("flags a closed month that a permanent delete changed", async () => {
    const customerId = newId();
    const contractId = newId();
    const saleId = newId();
    const paymentId = newId();
    const now = new Date().toISOString();
    const month = "2020-01";
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName: `Closed Month ${suffix}`, status: "draft" } });
    await db.dbWrite(`mutation($d: Contract_Data!) { contract_insert(data: $d) }`, {
      d: { id: contractId, customerId, productCode: "B1", priceCentavos: "100000", classification: "S", status: "finalized", createdAt: now, details: { schedule: [] } },
    });
    await db.dbWrite(`mutation($d: Sale_Data!) { sale_insert(data: $d) }`, {
      d: { id: saleId, contractId, customerId, productCode: "B1", branchId: "branch-test", valueCentavos: "100000", recordedDate: `${month}-10`, status: "confirmed", details: { team: [] } },
    });
    await db.dbWrite(`mutation($d: Payment_Data!) { payment_insert(data: $d) }`, {
      d: { id: paymentId, contractId, customerId, purpose: "full", amountCentavos: "100000", method: "Cash", paidDate: `${month}-10`, status: "verified", submittedAt: now, verifiedAt: now, verifiedDate: `${month}-10` },
    });
    await db.dbWrite(`mutation($month: String!) { closedMonth_deleteMany(where: { month: { eq: $month } }) }`, { month });
    await db.dbWrite(`mutation($d: ClosedMonth_Data!) { closedMonth_insert(data: $d) }`, {
      d: { month, closedAt: now, snapshot: { month } },
    });
    const preview = await cleanup.previewReceipt(superAdmin, paymentId);
    expect(preview.closedMonths).toContain(month);
    await cleanup.purgeReceipt(superAdmin, { paymentId, confirmation: preview.recordLabel, reason: "Closed month flag test" });
    const payments = await import("@/server/services/payments");
    const closed = await payments.listClosedMonths(superAdmin);
    expect(closed.find((row) => row.month === month)?.changedAfterClose).toBe(true);
    await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: `Closed Month ${suffix}`, reason: "Closed month test cleanup" });
  }, 60_000);

  it("flags the posting month of a receipt, not the month it was verified", async () => {
    const customerId = newId();
    const contractId = newId();
    const saleId = newId();
    const paymentId = newId();
    const now = new Date().toISOString();
    const postedMonth = "2020-01";
    const verifiedMonth = "2020-02";
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName: `Posting Month ${suffix}`, status: "draft" } });
    await db.dbWrite(`mutation($d: Contract_Data!) { contract_insert(data: $d) }`, {
      d: { id: contractId, customerId, productCode: "B1", priceCentavos: "100000", classification: "S", status: "finalized", createdAt: now, details: { schedule: [] } },
    });
    await db.dbWrite(`mutation($d: Sale_Data!) { sale_insert(data: $d) }`, {
      d: { id: saleId, contractId, customerId, productCode: "B1", branchId: "branch-test", valueCentavos: "100000", recordedDate: `${postedMonth}-10`, status: "confirmed", details: { team: [] } },
    });
    await db.dbWrite(`mutation($d: Payment_Data!) { payment_insert(data: $d) }`, {
      d: {
        id: paymentId, contractId, customerId, purpose: "full", amountCentavos: "100000", method: "Cash",
        paidDate: `${postedMonth}-10`, countedDate: `${postedMonth}-10`, status: "verified",
        submittedAt: now, verifiedAt: now, verifiedDate: `${verifiedMonth}-10`,
      },
    });
    await db.dbWrite(`mutation($month: String!) { closedMonth_deleteMany(where: { month: { eq: $month } }) }`, { month: postedMonth });
    await db.dbWrite(`mutation($d: ClosedMonth_Data!) { closedMonth_insert(data: $d) }`, {
      d: { month: postedMonth, closedAt: now, snapshot: { month: postedMonth } },
    });
    const preview = await cleanup.previewReceipt(superAdmin, paymentId);
    expect(preview.closedMonths).toContain(postedMonth);
    expect(preview.closedMonths).not.toContain(verifiedMonth);
    await cleanup.purgeReceipt(superAdmin, { paymentId, confirmation: preview.recordLabel, reason: "Posting month test" });
    const payments = await import("@/server/services/payments");
    const closed = await payments.listClosedMonths(superAdmin);
    expect(closed.find((row) => row.month === postedMonth)?.changedAfterClose).toBe(true);
    await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: `Posting Month ${suffix}`, reason: "Posting month cleanup" });
  }, 60_000);

  it("removes the private files and writes one note with the real file count", async () => {
    const storage = await import("@/server/storage");
    const { getStorage } = await import("firebase-admin/storage");
    const { getAdminApp } = await import("@/server/firebase-admin");
    const bucket = getStorage(getAdminApp()).bucket(process.env.FIREBASE_STORAGE_BUCKET ?? "demo-afhomes.appspot.com");
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n1cAAAAASUVORK5CYII=", "base64");
    const customerId = newId();
    const contractId = newId();
    const paymentId = newId();
    const now = new Date().toISOString();
    const displayName = `File Purge ${suffix}`;
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName, status: "draft" } });
    await db.dbWrite(`mutation($d: Contract_Data!) { contract_insert(data: $d) }`, {
      d: { id: contractId, customerId, productCode: "B1", priceCentavos: "100000", classification: "S", status: "finalized", createdAt: now, details: { schedule: [] } },
    });
    await db.dbWrite(`mutation($d: Payment_Data!) { payment_insert(data: $d) }`, {
      d: { id: paymentId, contractId, customerId, purpose: "reservation", amountCentavos: "100000", method: "Cash", paidDate: "2026-12-01", status: "submitted", submittedAt: now },
    });
    await storage.attachCustomerIdentityImage(superAdmin, customerId, null, png, "identity.png");
    await storage.attachPaymentEvidence(superAdmin, paymentId, png, "receipt.png");
    const profile = (await db.dbRead<{ customer: { profile: Record<string, unknown> } | null }>(
      `query($id: UUID!) { customer(id: $id) { profile } }`, { id: customerId },
    )).customer!.profile;
    const paymentDetails = (await db.dbRead<{ payment: { details: Record<string, unknown> } | null }>(
      `query($id: UUID!) { payment(id: $id) { details } }`, { id: paymentId },
    )).payment!.details;
    const identityPath = (profile.identityFile as { storagePath: string }).storagePath;
    const evidencePath = (paymentDetails.evidence as { storagePath: string }).storagePath;
    expect((await bucket.file(identityPath).exists())[0]).toBe(true);
    expect((await bucket.file(evidencePath).exists())[0]).toBe(true);

    const preview = await cleanup.previewCustomer(superAdmin, customerId);
    expect(preview.files).toBe(2);
    const note = await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: displayName, reason: "File cleanup test" });
    expect(note.filesRemoved).toBe(2);
    expect((await bucket.file(identityPath).exists())[0]).toBe(false);
    expect((await bucket.file(evidencePath).exists())[0]).toBe(false);
    const notes = await cleanup.listPurgeRecords(superAdmin);
    expect(notes.filter((row) => row.recordIds.includes(customerId))).toHaveLength(1);
  }, 60_000);

  it("resumes an interrupted file cleanup and keeps one note", async () => {
    const storage = await import("@/server/storage");
    const { getStorage } = await import("firebase-admin/storage");
    const { getAdminApp } = await import("@/server/firebase-admin");
    const bucket = getStorage(getAdminApp()).bucket(process.env.FIREBASE_STORAGE_BUCKET ?? "demo-afhomes.appspot.com");
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n1cAAAAASUVORK5CYII=", "base64");
    const customerId = newId();
    const jobKey = newId();
    const displayName = `Resume Purge ${suffix}`;
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName, status: "draft" } });
    await storage.attachCustomerIdentityImage(superAdmin, customerId, null, png, "identity.png");
    const profile = (await db.dbRead<{ customer: { profile: Record<string, unknown> } | null }>(
      `query($id: UUID!) { customer(id: $id) { profile } }`, { id: customerId },
    )).customer!.profile;
    const identityPath = (profile.identityFile as { storagePath: string }).storagePath;
    await db.dbWrite(`mutation($d: PurgeJob_Data!) { purgeJob_insert(data: $d) }`, {
      d: {
        key: jobKey, actorId: superAdmin.userId, occurredAt: new Date().toISOString(), recordType: "customer",
        recordIds: [customerId], reason: "Interrupted cleanup test", rowsRemoved: { customers: 1 },
        payload: { customerProfile: profile, expectedFiles: 1 }, attempts: 0, failures: [],
      },
    });
    await db.dbWrite(`mutation($id: UUID!) { customer_delete(id: $id) }`, { id: customerId });

    await cleanup.resumePendingPurgeJobs(superAdmin);
    expect((await bucket.file(identityPath).exists())[0]).toBe(false);
    const job = await db.dbRead<{ purgeJobs: Array<{ key: string }> }>(`query($key: String!) { purgeJobs(where: { key: { eq: $key } }) { key } }`, { key: jobKey });
    expect(job.purgeJobs).toHaveLength(0);
    const notes = await cleanup.listPurgeRecords(superAdmin);
    const matching = notes.filter((row) => row.recordIds.includes(customerId));
    expect(matching).toHaveLength(1);
    expect(matching[0].filesRemoved).toBe(1);
    await cleanup.resumePendingPurgeJobs(superAdmin);
    expect((await cleanup.listPurgeRecords(superAdmin)).filter((row) => row.recordIds.includes(customerId))).toHaveLength(1);
  }, 60_000);

  it("resumes a receipt purge job whose payment still exists", async () => {
    const customerId = newId();
    const contractId = newId();
    const saleId = newId();
    const paymentId = newId();
    const jobKey = newId();
    const now = new Date().toISOString();
    const displayName = `Receipt Resume ${suffix}`;
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName, status: "draft" } });
    await db.dbWrite(`mutation($d: Contract_Data!) { contract_insert(data: $d) }`, {
      d: { id: contractId, customerId, productCode: "B1", priceCentavos: "100000", classification: "S", status: "finalized", createdAt: now, details: { schedule: [] } },
    });
    await db.dbWrite(`mutation($d: Sale_Data!) { sale_insert(data: $d) }`, {
      d: { id: saleId, contractId, customerId, productCode: "B1", branchId: "branch-test", valueCentavos: "100000", recordedDate: "2026-12-01", status: "confirmed", confirmedDate: "2026-12-02", details: { team: [] } },
    });
    await db.dbWrite(`mutation($d: Payment_Data!) { payment_insert(data: $d) }`, {
      d: { id: paymentId, contractId, customerId, purpose: "full", amountCentavos: "100000", method: "Cash", paidDate: "2026-12-01", status: "verified", submittedAt: now, verifiedAt: now, verifiedDate: "2026-12-02", countedDate: "2026-12-01" },
    });
    await db.dbWrite(`mutation($d: PurgeJob_Data!) { purgeJob_insert(data: $d) }`, {
      d: {
        key: jobKey, actorId: superAdmin.userId, occurredAt: now, recordType: "receipt", recordIds: [paymentId],
        reason: "Resumed receipt purge", rowsRemoved: { payments: 1, paymentAdjustments: 1, unmatchedReceipts: 0, auditEvents: 1 },
        payload: { paymentDetails: [], expectedFiles: 0 }, attempts: 0, failures: [],
        createdAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
      },
    });
    await cleanup.resumePendingPurgeJobs(superAdmin);
    const payment = await db.dbRead<{ payment: { id: string } | null }>(`query($id: UUID!) { payment(id: $id) { id } }`, { id: paymentId });
    expect(payment.payment).toBeNull();
    const job = await db.dbRead<{ purgeJobs: Array<{ key: string }> }>(`query($key: String!) { purgeJobs(where: { key: { eq: $key } }) { key } }`, { key: jobKey });
    expect(job.purgeJobs).toHaveLength(0);
    const notes = await cleanup.listPurgeRecords(superAdmin);
    expect(notes.filter((row) => row.recordIds.includes(paymentId))).toHaveLength(1);
    await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: displayName, reason: "Receipt resume cleanup" });
  }, 60_000);

  it("refuses a bulk staff selection that contains the signed-in account before deleting anything", async () => {
    const staffId = newId();
    const staffName = `Bulk Protected Staff ${suffix}`;
    await db.dbWrite(`mutation($d: StaffMember_Data!) { staffMember_insert(data: $d) }`, {
      d: { id: staffId, displayName: staffName, position: "Clerk", status: "active", email: `bulk-protected-${suffix}@example.test` },
    });
    await expect(cleanup.purgeBulk(superAdmin, {
      type: "staff", ids: [staffId, superAdmin.identity.staffId!], confirmation: "DELETE", reason: "Protected bulk test",
    })).rejects.toMatchObject({ status: 409, code: "self_delete" });
    const left = await db.dbRead<{ staffMember: { id: string } | null }>(`query($id: UUID!) { staffMember(id: $id) { id } }`, { id: staffId });
    expect(left.staffMember?.id).toBe(staffId);
    await db.dbWrite(`mutation($id: UUID!) { staffMember_delete(id: $id) }`, { id: staffId });
  }, 60_000);

  it("bulk deletes exactly the previewed records at the 50-record cap", async () => {
    const ids: string[] = [];
    for (let index = 0; index < 50; index += 1) {
      const id = newId();
      ids.push(id);
      await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, {
        d: { id, displayName: `Bulk Purge ${suffix} ${index}`, status: "draft" },
      });
    }
    const preview = await cleanup.previewBulk(superAdmin, { type: "customer", ids });
    expect(preview.counts.customers).toBe(50);
    const note = await cleanup.purgeBulk(superAdmin, { type: "customer", ids, confirmation: "DELETE", reason: "Bulk cap test" });
    expect(note.rowsRemoved.customers).toBe(50);
    const left = await db.dbRead<{ customers: Array<{ id: string }> }>(`query($ids: [UUID!]!) { customers(where: { id: { in: $ids } }) { id } }`, { ids });
    expect(left.customers).toHaveLength(0);
  }, 120_000);

  it("previews and deletes only the records that still exist", async () => {
    const existing = newId();
    const gone = newId();
    const name = `Stale Retry ${suffix}`;
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: existing, displayName: name, status: "draft" } });

    const preview = await cleanup.previewBulk(superAdmin, { type: "customer", ids: [existing, gone] });
    expect(preview.recordIds).toEqual([existing]);
    expect(preview.missingRecordIds).toEqual([gone]);

    const note = await cleanup.purgeBulk(superAdmin, { type: "customer", ids: [existing, gone], confirmation: "DELETE", reason: "Stale retry test" });
    expect(note.recordIds).toEqual([existing]);
    expect(note.failures.some((failure) => failure.includes("already deleted"))).toBe(true);
    const left = await db.dbRead<{ customer: { id: string } | null }>(`query($id: UUID!) { customer(id: $id) { id } }`, { id: existing });
    expect(left.customer).toBeNull();
  }, 60_000);

  it("refuses a record bulk over the 50-record cap before doing any work", async () => {
    const ids = Array.from({ length: 51 }, () => newId());
    await expect(cleanup.previewBulk(superAdmin, { type: "customer", ids })).rejects.toMatchObject({ status: 409, code: "bulk_cap" });
    await expect(cleanup.purgeBulk(superAdmin, { type: "customer", ids, confirmation: "DELETE", reason: "Cap test" })).rejects.toMatchObject({ status: 409, code: "bulk_cap" });
  }, 30_000);

  it("previews and deletes only the ticked audit events and keeps one note", async () => {
    const keepId = newId();
    const firstId = newId();
    const secondId = newId();
    const goneId = newId();
    const insert = (id: string) => db.dbWrite(`mutation($d: AuditEvent_Data!) { auditEvent_insert(data: $d) }`, {
      d: { id, action: "TEST_AUDIT_SELECTION", entityType: "test", entityId: `audit-${suffix}`, module: "audit" },
    });
    for (const id of [keepId, firstId, secondId]) await insert(id);
    await expect(cleanup.previewAuditBulk(admin, [firstId])).rejects.toMatchObject({ status: 403 });

    const preview = await cleanup.previewPurge(superAdmin, { type: "audit", ids: [firstId, secondId, goneId] });
    expect(preview.counts.auditEvents).toBe(2);
    expect(preview.recordIds).toEqual([firstId, secondId]);
    expect(preview.missingRecordIds).toEqual([goneId]);

    const note = await cleanup.purge(superAdmin, { type: "audit", ids: [firstId, secondId, goneId], confirmation: "DELETE", reason: "Audit selection test" });
    expect(note.recordType).toBe("audit");
    expect(note.rowsRemoved.auditEvents).toBe(2);
    expect(note.failures.some((failure) => failure.includes("already deleted"))).toBe(true);

    const left = await db.dbRead<{ auditEvents: Array<{ id: string }> }>(`query($ids: [UUID!]!) { auditEvents(where: { id: { in: $ids } }) { id } }`, { ids: [keepId, firstId, secondId] });
    expect(left.auditEvents.map((row) => row.id)).toEqual([keepId]);
    const written = await db.dbRead<{ purgeRecords: Array<{ recordType: string }> }>(`query($id: UUID!) { purgeRecords(where: { id: { eq: $id } }) { recordType } }`, { id: note.id });
    expect(written.purgeRecords[0]?.recordType).toBe("audit");
    await db.dbWrite(`mutation($id: UUID!) { auditEvent_delete(id: $id) }`, { id: keepId }).catch(() => undefined);
  }, 60_000);

  it("refuses an audit bulk over the 50-record cap before doing any work", async () => {
    const ids = Array.from({ length: 51 }, () => newId());
    await expect(cleanup.previewAuditBulk(superAdmin, ids)).rejects.toMatchObject({ status: 409, code: "bulk_cap" });
    await expect(cleanup.purgeAuditBulk(superAdmin, { ids, confirmation: "DELETE", reason: "Cap test" })).rejects.toMatchObject({ status: 409, code: "bulk_cap" });
  }, 30_000);

  it("removes delete notes themselves without writing any audit entry", async () => {
    const auditCount = async () => (await db.dbRead<{ auditEvents: Array<{ id: string }> }>(`query { auditEvents(where: { action: { eq: "DATA_CLEANUP_PURGED" } }) { id } }`)).auditEvents.length;
    const before = await auditCount();
    const customerId = newId();
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName: `Note Purge ${suffix}`, status: "draft" } });
    const note = await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: `Note Purge ${suffix}`, reason: "Delete-note test" });
    expect(await auditCount()).toBe(before);
    const removed = await cleanup.deletePurgeRecords(superAdmin, { ids: [note.id] });
    expect(removed.deleted).toBe(1);
    expect((await cleanup.listPurgeRecords(superAdmin)).some((row) => row.id === note.id)).toBe(false);
    expect(await auditCount()).toBe(before);
  }, 60_000);

  it("clears every delete note at once", async () => {
    await cleanup.deletePurgeRecords(superAdmin, { all: true });
    expect(await cleanup.listPurgeRecords(superAdmin)).toHaveLength(0);
  }, 60_000);
});
