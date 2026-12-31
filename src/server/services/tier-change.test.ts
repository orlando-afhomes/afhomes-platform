// @vitest-environment node
// Phase 3: Change Card Level (upgrade and downgrade) against the disposable test emulators.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { addDaysToDate, manilaToday } from "@/shared/lib/dates";

import { testCustomers } from "@/server/testing/sample-customers";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("card level change (emulators)", () => {
  const buyers = testCustomers();
  let contracts: typeof import("@/server/services/contracts");
  let sales: typeof import("@/server/services/sales");
  let payments: typeof import("@/server/services/payments");
  let memberships: typeof import("@/server/services/membership");
  let stayPoints: typeof import("@/server/services/stay-points");
  let tierChange: typeof import("@/server/services/tier-change");
  let records: typeof import("@/server/repositories/records");
  let db: typeof import("@/server/db");
  let admin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let clerk: typeof admin;
  let finance: typeof admin;
  let superAdmin: typeof admin;

  const suffix = Date.now();
  const contractIds: string[] = [];
  const saleIds: string[] = [];
  const memberIds: string[] = [];
  const customerIds: string[] = [];
  let sellerMemberId = "";
  let referrerMemberId = "";
  let tag = 0;
  let closedForTest: string | null = null;
  let pastMonth = "";

  const deleteRows = async (table: string, ids: readonly string[]) => {
    for (const id of ids) await db.dbWrite(`mutation($id: UUID!) { ${table}_delete(id: $id) }`, { id }).catch(() => undefined);
  };

  beforeAll(async () => {
    contracts = await import("@/server/services/contracts");
    sales = await import("@/server/services/sales");
    payments = await import("@/server/services/payments");
    memberships = await import("@/server/services/membership");
    stayPoints = await import("@/server/services/stay-points");
    tierChange = await import("@/server/services/tier-change");
    records = await import("@/server/repositories/records");
    db = await import("@/server/db");
    const auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    const cookie = async (identityId: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(identityId).email, account(identityId).password)))!;
    admin = await cookie("sample-admin");
    clerk = await cookie("sample-clerk");
    finance = await cookie("sample-finance");
    superAdmin = await cookie("sample-super-orlando");

    await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, { d: { displayName: `Tier Seller ${suffix}`, designation: "OST", branchId: "branch-a", status: "active" } });
    await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, { d: { displayName: `Tier Referrer ${suffix}`, designation: "SM", branchId: "branch-a", status: "active" } });
    const members = await records.loadMembersFull();
    sellerMemberId = members.find((member) => member.displayName === `Tier Seller ${suffix}`)!.id;
    referrerMemberId = members.find((member) => member.displayName === `Tier Referrer ${suffix}`)!.id;
    memberIds.push(sellerMemberId, referrerMemberId);
    for (const [memberId, role, rateBp] of [[sellerMemberId, "DSC", 500], [referrerMemberId, "DRI", 200]] as const) {
      await db.dbWrite(`mutation($d: CommissionRateSetting_Data!) { commissionRateSetting_insert(data: $d) }`, {
        d: { memberId, product: "VIP", role, rateBp },
      });
    }
    // A past month with no receipts and no closed-month row: the settlement and bill dates in the points test.
    const closed = new Set((await payments.listClosedMonths(finance)).map((row) => row.month));
    for (const year of [2023, 2024]) {
      for (let month = 1; month <= 12; month += 1) {
        const candidate = `${year}-${String(month).padStart(2, "0")}`;
        if (!closed.has(candidate)) { pastMonth = candidate; break; }
      }
      if (pastMonth) break;
    }
  }, 120_000);

  afterAll(async () => {
    const membershipsOfContracts = await db.dbRead<{ memberships: Array<{ id: string }> }>(
      `query($ids: [UUID!]) { memberships(where: { contract: { id: { in: $ids } } }) { id } }`, { ids: contractIds }).catch(() => ({ memberships: [] }));
    const membershipIds = membershipsOfContracts.memberships.map((row) => row.id);
    for (const membershipId of membershipIds) {
      await db.dbWrite(`mutation($m: UUID!) @transaction { stayPointsMovement_deleteMany(where: { membership: { id: { eq: $m } } }) stayBooking_deleteMany(where: { membership: { id: { eq: $m } } }) }`, { m: membershipId }).catch(() => undefined);
      await db.dbWrite(`mutation($m: UUID!) { stayPointsLedgerEntry_deleteMany(where: { membership: { id: { eq: $m } } }) }`, { m: membershipId }).catch(() => undefined);
      await db.dbWrite(`mutation($m: UUID!) { resortSpend_deleteMany(where: { membership: { id: { eq: $m } } }) }`, { m: membershipId }).catch(() => undefined);
      await db.dbWrite(`mutation($m: UUID!) { stayPointsWaiver_deleteMany(where: { membership: { id: { eq: $m } } }) }`, { m: membershipId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { membership_delete(id: $id) }`, { id: membershipId }).catch(() => undefined);
    }
    for (const saleId of saleIds) {
      await db.dbWrite(`mutation($s: UUID!) { commissionClawback_deleteMany(where: { sale: { id: { eq: $s } } }) }`, { s: saleId }).catch(() => undefined);
      await db.dbWrite(`mutation($s: UUID!) { commission_deleteMany(where: { sale: { id: { eq: $s } } }) }`, { s: saleId }).catch(() => undefined);
      await db.dbWrite(`mutation($s: UUID!) { saleAdjustment_deleteMany(where: { sale: { id: { eq: $s } } }) }`, { s: saleId }).catch(() => undefined);
    }
    for (const contractId of contractIds) {
      const paymentRows = await db.dbRead<{ payments: Array<{ id: string }> }>(`query($c: UUID!) { payments(where: { contract: { id: { eq: $c } } }) { id } }`, { c: contractId }).catch(() => ({ payments: [] }));
      const paymentIds = paymentRows.payments.map((row) => row.id);
      if (paymentIds.length) await db.dbWrite(`mutation($ids: [UUID!]) { paymentAdjustment_deleteMany(where: { payment: { id: { in: $ids } } }) }`, { ids: paymentIds }).catch(() => undefined);
      await deleteRows("payment", paymentIds);
    }
    for (const saleId of saleIds) await db.dbWrite(`mutation($id: UUID!) { sale_delete(id: $id) }`, { id: saleId }).catch(() => undefined);
    for (const contractId of contractIds) await db.dbWrite(`mutation($id: UUID!) { contract_delete(id: $id) }`, { id: contractId }).catch(() => undefined);
    for (const memberId of memberIds) {
      await db.dbWrite(`mutation($m: UUID!) { commissionRateSetting_deleteMany(where: { member: { id: { eq: $m } } }) }`, { m: memberId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: memberId }).catch(() => undefined);
    }
    for (const customerId of customerIds) await db.dbWrite(`mutation($id: UUID!) { customer_delete(id: $id) }`, { id: customerId }).catch(() => undefined);
    if (closedForTest) {
      const month = closedForTest;
      await db.dbWrite(`mutation($m: String!) { closedMonth_deleteMany(where: { month: { eq: $m } }) }`, { m: month }).catch(() => undefined);
      await db.dbWrite(`mutation($m: String!) { monthLock_updateMany(where: { month: { eq: $m } }, data: { closedAt: null }) }`, { m: month }).catch(() => undefined);
    }
    await buyers.remove();
  }, 120_000);

  async function freshCustomerId(): Promise<string> {
    return (await buyers.create()).id;
  }

  async function openContract(productCode: string, schemeId: string, nonStandard = false) {
    const contract = await contracts.prepareContract(clerk, {
      customerId: await freshCustomerId(), schemeId, productCode, classification: nonStandard ? "N" : "S", customerAccepted: true,
      sellerMemberId, referrerMemberId,
      ...(nonStandard ? { nonStandardTerms: { priceCentavos: 7_200_000, months: 4, justification: "Original agreed terms." } } : {}),
    });
    contractIds.push(contract.id);
    const submitted = await contracts.submitContract(clerk, contract.id);
    if (!submitted.sale) throw new Error("The sale was not recorded.");
    saleIds.push(submitted.sale.id);
    if (nonStandard) {
      await contracts.approveNonStandard(admin, contract.id, "Original signed approval");
      await contracts.confirmNonStandard(finance, contract.id);
      await contracts.finalizeContract(admin, contract.id);
    }
    await sales.approveSale(admin, submitted.sale.id);
    return { contractId: contract.id, saleId: submitted.sale.id };
  }

  async function pay(contractId: string, purpose: string, amountCentavos: number, paidDate: string) {
    tag += 1;
    const submitted = await payments.submitPayment(clerk, {
      contractId, purpose: purpose as never, amountCentavos, method: "Cash", paidDate,
      referenceNo: `TC-${suffix}-${tag}`,
    });
    await payments.verifyPayment(finance, submitted.id);
    return submitted.id;
  }

  /** Pays the reservation and the first installment, then one more installment, so the number issues and the old commission releases. */
  async function payToRelease(contractId: string, requiredInitialCentavos: number, installmentCentavos: number, month: string) {
    const reservation = 1_000_000;
    await pay(contractId, "reservation", reservation, `${month}-01`);
    await contracts.recordSignedAgreement(admin, contractId, { bytes: Buffer.from("%PDF-1.4\nsigned"), fileName: "signed.pdf" });
    const rest = Math.max(0, requiredInitialCentavos - reservation);
    if (rest > 0) await pay(contractId, "installment", rest, `${month}-05`);
    await pay(contractId, "installment", installmentCentavos, `${month}-10`);
  }

  async function contractAudit(id: string) {
    return (await db.dbRead<{ auditEvents: { action: string; actor: { id: string }; details: unknown }[] }>(
      `query($id: String!) { auditEvents(where: { entityId: { eq: $id } }) { action actor { id } details } }`, { id },
    )).auditEvents;
  }

  it("requires special approval for Non-Standard changes before issuance", async () => {
    const { contractId, saleId } = await openContract("B1", "scheme-installment-4m", true);
    const seller = { ...clerk, identity: { ...clerk.identity, roles: ["ost"] as const, roleAssignments: undefined, memberId: sellerMemberId } } satisfies typeof clerk;
    const outsideSeller = { ...seller, identity: { ...seller.identity, memberId: "outside-team" } };
    const input = {
      productCode: "G1", priceCentavos: 7_200_000, months: 6, schemeId: "scheme-installment-4m",
      reason: "New level at the same agreed price.", signedReference: "SIGNED-AMENDMENT",
    };
    await expect(contracts.proposeTermsAmendment(outsideSeller, contractId, input)).rejects.toMatchObject({ status: 404 });
    await contracts.proposeTermsAmendment(seller, contractId, input);
    await expect(contracts.approveTermsAmendment(admin, contractId)).rejects.toMatchObject({ status: 403 });
    await expect(contracts.confirmTermsAmendment(finance, contractId)).rejects.toMatchObject({ status: 409 });
    await expect(contracts.approveTermsAmendment(superAdmin, contractId, "SIGNED-AMENDMENT")).rejects.toMatchObject({ status: 422 });
    await contracts.approveTermsAmendment(superAdmin, contractId, "FIRST-APPROVAL");
    await expect(contracts.confirmTermsAmendment(clerk, contractId)).rejects.toMatchObject({ status: 403 });
    const returned = await tierChange.returnNonStandardLevelChange(finance, contractId, "Correct the signed reference.");
    expect(returned.termsAmendment).toMatchObject({ status: "returned", returnReason: "Correct the signed reference." });
    const corrected = await contracts.proposeTermsAmendment(clerk, contractId, {
      productCode: "G1", priceCentavos: 7_200_000, months: 6, schemeId: "scheme-installment-4m",
      reason: "Corrected the reference.", signedReference: "CORRECTED-AMENDMENT",
    });
    expect(corrected.termsAmendment?.approvalReference).toBeUndefined();
    await expect(contracts.confirmTermsAmendment(finance, contractId)).rejects.toMatchObject({ status: 409 });
    await contracts.approveTermsAmendment(superAdmin, contractId, "SIGNED-APPROVAL");
    const changed = await contracts.confirmTermsAmendment(finance, contractId);
    expect(changed).toMatchObject({ id: contractId, classification: "N", productCode: "G1", paymentCode: "T06", nonStandard: { approvalReference: "SIGNED-APPROVAL" } });
    expect(await records.loadSale(saleId)).toMatchObject({ productCode: "G1" });
    const events = await contractAudit(contractId);
    expect(events.filter(({ action }) => action === "CONTRACT_TERMS_AMENDMENT_PROPOSED")).toHaveLength(2);
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: "NON_STANDARD_LEVEL_CHANGE_RETURNED", actor: { id: finance.userId }, details: expect.objectContaining({ reason: "Correct the signed reference." }) }),
      expect.objectContaining({ action: "CONTRACT_TERMS_AMENDMENT_APPROVED", actor: { id: superAdmin.userId }, details: expect.objectContaining({ approvalReference: "FIRST-APPROVAL" }) }),
      expect.objectContaining({ action: "CONTRACT_TERMS_AMENDMENT_APPROVED", actor: { id: superAdmin.userId }, details: expect.objectContaining({ approvalReference: "SIGNED-APPROVAL" }) }),
      expect.objectContaining({ action: "CONTRACT_TERMS_AMENDMENT_CONFIRMED", actor: { id: finance.userId } }),
    ]));
  }, 120_000);

  it("leaves pre-issuance excess on the original contract for Finance review", async () => {
    const { contractId, saleId } = await openContract("B1", "scheme-installment-4m", true);
    // Older records can have verified collections but no assigned number yet.
    const receipt = await payments.submitPayment(clerk, { contractId, purpose: "installment", amountCentavos: 4_000_000, method: "Cash", paidDate: `${pastMonth}-05`, referenceNo: `TC-LEGACY-${suffix}` });
    const receiptId = receipt.id;
    await db.dbWrite(`mutation($id: UUID!, $d: Date!) { payment_update(id: $id, data: { status: "verified", verifiedDate: $d, countedDate: $d }) }`, { id: receiptId, d: `${pastMonth}-05` });
    expect((await records.loadContract(contractId))!.contract.vipNumber).toBeFalsy();
    await contracts.proposeTermsAmendment(clerk, contractId, {
      productCode: "G1", priceCentavos: 3_000_000, months: 6, schemeId: "scheme-installment-4m",
      reason: "Buyer signed revised Gold terms.", signedReference: "EXCESS-AMENDMENT",
    });
    await contracts.approveTermsAmendment(superAdmin, contractId, "EXCESS-APPROVAL");
    const changed = await contracts.confirmTermsAmendment(superAdmin, contractId);
    expect(changed.vipNumber).toBeFalsy();
    expect(changed.termsAmendment).toMatchObject({ financeReviewRequired: true, financeReviewNote: expect.stringContaining("1000000 centavos") });
    expect(await records.loadPaymentsOfContract(contractId, saleId)).toMatchObject([{ id: receiptId, status: "verified", amountCentavos: 4_000_000, adjustments: [] }]);
    expect(await contractAudit(contractId)).toContainEqual(expect.objectContaining({
      action: "CONTRACT_TERMS_AMENDMENT_CONFIRMED", actor: { id: superAdmin.userId },
      details: expect.objectContaining({ reason: expect.stringContaining("Same Super Administrator approved and confirmed.") }),
    }));
  }, 120_000);

  it("requires special approval for a Non-Standard replacement at a lower signed price", async () => {
    const { contractId, saleId } = await openContract("B1", "scheme-installment-4m", true);
    await payToRelease(contractId, 2_550_000, 1_550_000, pastMonth);
    const original = (await records.loadContract(contractId))!.contract;
    expect(original.vipNumber).toBeTruthy();
    const input = {
      productCode: "G1", schemeId: "scheme-installment-4m", signedReference: "REPLACEMENT-RA",
      reason: "Agreed Gold terms.", priceCentavos: 3_000_000, months: 6,
    };
    await tierChange.requestTierChange(clerk, contractId, input);
    await expect(tierChange.approveTierChange(admin, contractId)).rejects.toMatchObject({ status: 403 });
    await expect(tierChange.returnNonStandardLevelChange(finance, contractId, "Correction needed.")).rejects.toMatchObject({ status: 403 });
    await tierChange.returnNonStandardLevelChange(superAdmin, contractId, "Correct the signed agreement reference.");
    await expect(tierChange.approveTierChange(superAdmin, contractId, "REPLACEMENT-APPROVAL")).rejects.toMatchObject({ status: 409 });
    await tierChange.requestTierChange(clerk, contractId, { ...input, signedReference: "CORRECTED-REPLACEMENT-RA" });
    await expect(tierChange.confirmTierChange(finance, contractId)).rejects.toMatchObject({ status: 409 });
    await tierChange.approveTierChange(superAdmin, contractId, "REPLACEMENT-APPROVAL");
    const changed = await tierChange.confirmTierChange(superAdmin, contractId);
    const replacement = (await records.loadContract(changed.replacedByContractId!))!.contract;
    contractIds.push(replacement.id);
    const sale = await records.loadSaleForContract(replacement.id);
    if (sale) saleIds.push(sale.sale.id);
    expect(replacement).toMatchObject({ classification: "N", productCode: "G1", priceCentavos: 3_000_000, paymentCode: "T06", replacesContractId: contractId, nonStandard: { approvalReference: "REPLACEMENT-APPROVAL" } });
    expect(replacement.vipNumber).toMatch(/N$/);
    expect(replacement.vipNumber).not.toBe(original.vipNumber);
    expect(changed.vipNumber).toBe(original.vipNumber);
    expect(await records.loadSale(saleId)).toMatchObject({ status: "upgraded" });
    expect(changed.tierChange?.financeReviewRequired).toBe(true);
    const receipts = await records.loadPaymentsOfContract(replacement.id, sale!.sale.id);
    expect(receipts).toMatchObject([{ purpose: "credit_transfer", amountCentavos: 3_000_000 }]);
    const oldReceipts = await records.loadPaymentsOfContract(contractId, saleId);
    expect(oldReceipts.flatMap((entry) => entry.adjustments).every((entry) => entry.kind === "transfer_out")).toBe(true);
    const events = await contractAudit(contractId);
    expect(events.filter(({ action }) => action === "SALE_TIER_CHANGE_REQUESTED")).toHaveLength(2);
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: "NON_STANDARD_LEVEL_CHANGE_RETURNED", actor: { id: superAdmin.userId }, details: expect.objectContaining({ reason: "Correct the signed agreement reference." }) }),
      expect.objectContaining({ action: "SALE_TIER_CHANGE_APPROVED", details: expect.objectContaining({ approvalReference: "REPLACEMENT-APPROVAL" }) }),
      expect.objectContaining({ action: "SALE_TIER_CHANGE_CONFIRMED", details: expect.objectContaining({ reason: expect.stringContaining("Same Super Administrator approved and confirmed.") }) }),
    ]));
  }, 120_000);

  it("raises and recovers paid commission only when a same-level amendment lowers the agreed price", async () => {
    const { contractId, saleId } = await openContract("B1", "scheme-installment-4m");
    await payToRelease(contractId, 2_550_000, 1_550_000, pastMonth);
    const commissions = await import("@/server/services/commissions");
    const paid = (await records.loadCommissionsOfSale(saleId)).find((entry) => entry.role === "DSC")!;
    await commissions.payEarly(finance, paid.id, { payoutDate: manilaToday(), method: "Cash", reference: `TC-PRICE-${suffix}`, reason: "Sample commission disbursement." });
    const priceBefore = (await records.loadContract(contractId))!.contract.priceCentavos;
    for (const [priceCentavos, signedReference] of [[priceBefore, "SAME-PRICE"], [priceBefore - 500_000, "LOWER-PRICE"]] as const) {
      await contracts.proposeTermsAmendment(clerk, contractId, { priceCentavos, schemeId: "scheme-installment-4m", reason: "Signed terms confirmed by the buyer.", signedReference });
      await contracts.approveTermsAmendment(admin, contractId);
      await contracts.confirmTermsAmendment(finance, contractId);
      if (priceCentavos === priceBefore) expect((await records.loadCommissionClawbacks()).filter((entry) => entry.saleId === saleId)).toHaveLength(0);
    }
    const [owed] = (await records.loadCommissionClawbacks()).filter((entry) => entry.saleId === saleId);
    expect(owed).toMatchObject({ commissionId: paid.id, amountCentavos: paid.amountCentavos, trigger: "downgrade" });
    await commissions.recordRecovery(finance, owed.id, { amountCentavos: paid.amountCentavos, reference: `TC-RECOVERY-${suffix}` });
    expect((await records.loadCommissionClawbacks()).find((entry) => entry.id === owed.id)?.recoveries).toMatchObject([{ amountCentavos: paid.amountCentavos }]);
    expect(await records.loadSale(saleId)).toMatchObject({ status: "confirmed", productCode: "B1", valueCentavos: priceBefore - 500_000 });
  }, 120_000);

  it("changes the level on the same contract and sale before a VIP Number exists (Path A)", async () => {
    const { contractId, saleId } = await openContract("B1", "scheme-installment-4m");
    const before = (await records.loadContract(contractId))!.contract;
    expect(before.vipNumber).toBeUndefined();

    // B1 72,000; G1 390,000 on the same 4-month plan.
    await contracts.proposeTermsAmendment(clerk, contractId, {
      productCode: "G1", priceCentavos: 39_000_000, schemeId: "scheme-installment-4m", reason: "Customer moved up to Gold before the number was issued.",
    });
    await contracts.approveTermsAmendment(admin, contractId);
    const confirmed = await contracts.confirmTermsAmendment(finance, contractId);

    expect(confirmed.productCode).toBe("G1");
    expect(confirmed.priceCentavos).toBe(39_000_000);
    expect(confirmed.validityYears).toBe(22);
    expect(confirmed.productConfigVersion).toBe(1);
    expect(confirmed.benefits.lifetimePoints).toBe(500_000);
    expect(confirmed.paymentCode).toBe("T04");
    expect(confirmed.replacedByContractId).toBeUndefined();
    const sale = (await records.loadSale(saleId))!;
    expect(sale.productCode).toBe("G1");
    expect(sale.valueCentavos).toBe(39_000_000);
    expect((await records.loadContract(contractId))!.contract.vipNumber).toBeUndefined();
  }, 120_000);

  it("upgrades mid-installment: old sale Upgraded, new number, old commissions held, new sale earns from zero", async () => {
    const { contractId, saleId } = await openContract("B1", "scheme-installment-4m");
    await payToRelease(contractId, 2_550_000, 1_550_000, pastMonth);
    const oldContract = (await records.loadContract(contractId))!.contract;
    expect(oldContract.vipNumber).toHaveLength(17);
    const oldCommissions = await records.loadCommissionsOfSale(saleId);
    expect(oldCommissions).toHaveLength(2);
    expect(oldCommissions.every((item) => item.status === "released")).toBe(true);
    await tierChange.requestTierChange(clerk, contractId, {
      productCode: "G1", schemeId: "scheme-installment-4m", signedReference: "TC-RA-G1-001", reason: "Customer upgraded from Bronze to Gold.",
    });
    await tierChange.approveTierChange(admin, contractId);
    const oldAfter = await tierChange.confirmTierChange(finance, contractId);
    const oldSale = (await records.loadSale(saleId))!;
    expect(oldSale.status).toBe("upgraded");
    expect(oldAfter.replacedByContractId).toBeTruthy();
    expect(oldAfter.tierChange?.status).toBe("confirmed");

    const replacement = (await records.loadContract(oldAfter.replacedByContractId!))!.contract;
    expect(replacement.replacesContractId).toBe(contractId);
    expect(replacement.productCode).toBe("G1");
    expect(replacement.vipNumber).toHaveLength(17);
    expect(replacement.vipNumber!.endsWith("G1T04S")).toBe(true);
    const replacedAudit = (await db.dbRead<{ auditEvents: Array<{ details: { newValue: string } | null }> }>(
      `query($id: String!) { auditEvents(where: { entityType: { eq: "contract" }, entityId: { eq: $id }, action: { eq: "VIP_NUMBER_REPLACED" } }) { details } }`,
      { id: contractId },
    )).auditEvents.at(-1);
    expect(replacedAudit?.details?.newValue).toBe(replacement.vipNumber);
    const newSale = (await records.loadSaleForContract(replacement.id))!.sale;
    expect(newSale.status).toBe("pending");
    expect(newSale.valueCentavos).toBe(39_000_000);
    for (const commission of await records.loadCommissionsOfSale(saleId)) expect(commission.status).toBe("on_hold");

    // The credited 41,000 is below 25% of Gold; later payments confirm the new sale and release its own commission at 40%.
    await pay(replacement.id, "installment", 6_000_000, manilaToday());
    expect((await records.loadSaleForContract(replacement.id))!.sale.status).toBe("confirmed");
    await pay(replacement.id, "installment", 6_000_000, manilaToday());
    const newCommissions = await records.loadCommissionsOfSale(newSale.id);
    expect(newCommissions).toHaveLength(2);
    expect(newCommissions.every((item) => item.status === "released")).toBe(true);
    expect(newCommissions.every((item) => item.basisCentavos === 39_000_000)).toBe(true);
  }, 300_000);

  it("holds unused Stay Points on an upgrade and starts a fresh Welcome Gift (fully paid Bronze to Silver)", async () => {
    const { contractId, saleId } = await openContract("B1", "scheme-spot-cash");
    await contracts.finalizeContract(admin, contractId);
    await pay(contractId, "full", 5_400_000, `${pastMonth}-05`);
    await contracts.recordSignedAgreement(admin, contractId, { bytes: Buffer.from("%PDF-1.4\nsigned"), fileName: "signed.pdf" });
    const oldMembership = await records.loadMembershipForContract(contractId);
    expect(oldMembership).toBeTruthy();
    await memberships.activate(admin, oldMembership!.id);
    await memberships.recordCardClaim(admin, oldMembership!.id);
    // Give the old card a released tranche without waiting two years: a recorded deemed PAD and a qualifying bill.
    const yesterday = addDaysToDate(manilaToday(), -1)!;
    await db.dbWrite(`mutation($id: UUID!, $d: Date!) { membership_update(id: $id, data: { deemedPadDate: $d }) }`, { id: oldMembership!.id, d: yesterday });
    const venues = await stayPoints.venues(admin);
    const entered = await stayPoints.act(admin, {
      action: "enter", membershipId: oldMembership!.id, date: `${pastMonth}-10`, venueId: venues[0].id,
      grossCentavos: 200_000, excludedCentavos: 0, holder: "primary", description: "Tier change test bill", reference: `TC-BILL-${suffix}`,
    });
    const spend = entered.spends.find((item) => item.verificationRef === `TC-BILL-${suffix}`)!;
    const approvedBill = await stayPoints.act(admin, { action: "approve", spendId: spend.id });
    expect(approvedBill.ledger!.balances.spendableWeekday).toBeGreaterThanOrEqual(7_000);
    expect(approvedBill.ledger!.balances.spendableWeekend).toBeGreaterThanOrEqual(3_000);
    // As if no staff screen had opened this card since the gift fell due: nothing is recorded yet.
    await db.dbWrite(`mutation($m: UUID!) { stayPointsLedgerEntry_deleteMany(where: { membership: { id: { eq: $m } } }) }`, { m: oldMembership!.id });
    // A confirmed stay on the old card keeps a room and 1,000 of its points.
    const stayId = crypto.randomUUID().replaceAll("-", "");
    const arrival = addDaysToDate(manilaToday(), 9)!;
    await db.dbWrite(`mutation($s: StayBooking_Data!, $c: StayNightClaim_Data!, $p: StayPointsMovement_Data!) @transaction { stayBooking_insert(data: $s) stayNightClaim_insert(data: $c) stayPointsMovement_insert(data: $p) }`, {
      s: { id: stayId, membershipId: oldMembership!.id, customerId: oldMembership!.customerId, reference: `RDM-TC-${suffix}`, vipNumber: "TC", venueKey: "resort", roomKey: `tier-change-${suffix}`, roomName: "Test room", checkIn: arrival, checkOut: addDaysToDate(arrival, 1), guests: 1, nights: [], weekdayPoints: 1_000, weekendPoints: 0, moneyNights: 0, status: "confirmed", cutoffAt: `${arrival}T00:00:00Z`, openKey: `tc-${suffix}`, createdVia: "member" },
      c: { roomKey: `tier-change-${suffix}`, unit: 1, date: arrival, membershipId: oldMembership!.id, bookingId: stayId },
      p: { bookingId: stayId, membershipId: oldMembership!.id, tranche: 1, bucket: "weekday", type: "reserve", points: 1_000, vipNumber: "TC", date: manilaToday() },
    });

    await tierChange.requestTierChange(clerk, contractId, {
      productCode: "S1", schemeId: "scheme-spot-cash", signedReference: "TC-RA-S1-002", reason: "Customer moved from Bronze to Silver.",
    });
    await tierChange.approveTierChange(admin, contractId);
    const changed = await tierChange.confirmTierChange(finance, contractId);
    expect((await records.loadMembership(oldMembership!.id))!.status).toBe("cancelled");
    // The stay ended with the old card; its room is free and its points went back, so the new card carries them all.
    const ended = await db.dbRead<{ stayBooking: { status: string; endedBy: string }; stayNightClaims: unknown[] }>(
      `query($id: UUID!, $room: String!) { stayBooking(id: $id) { status endedBy } stayNightClaims(where: { roomKey: { eq: $room } }) { unit } }`, { id: stayId, room: `tier-change-${suffix}` });
    expect(ended).toEqual({ stayBooking: { status: "cancelled", endedBy: "afhomes" }, stayNightClaims: [] });
    expect((await records.loadMovements(oldMembership!.id)).map((row) => row.type).sort()).toEqual(["reserve", "return"]);
    const replacementId = changed.replacedByContractId!;
    expect(await records.loadMembershipForContract(replacementId)).toBeNull();

    // The credited 54,000 is 28% of Silver: the new sale is confirmed, but the membership waits for full settlement.
    await pay(replacementId, "full", 13_800_000, manilaToday());
    const newMembership = await records.loadMembershipForContract(replacementId);
    expect(newMembership?.status).toBe("pending");
    await memberships.activate(admin, newMembership!.id);
    await memberships.recordCardClaim(admin, newMembership!.id);
    const newPoints = (await stayPoints.list(admin)).find((row) => row.membershipId === newMembership!.id)!;
    // The old points wait for the Upgrade Agreement: held on the old card, not moved and not usable (doc 09, 2026-12-27).
    expect(newPoints.ledger!.entries.some((entry) => entry.type === "carry_in")).toBe(false);
    expect(newPoints.heldFromOldCard).toBeGreaterThanOrEqual(10_000);
    const oldPoints = (await stayPoints.list(admin)).find((row) => row.membershipId === oldMembership!.id)!;
    expect(oldPoints.ledger!.balances.held).toBe(newPoints.heldFromOldCard);
    expect(oldPoints.ledger!.balances.spendableWeekday).toBe(0);
    expect(oldPoints.ledger!.balances.spendableWeekend).toBe(0);
    expect(await records.loadSaleForContract(replacementId)).toBeTruthy();
    expect((await records.loadSale(saleId))!.status).toBe("upgraded");
  }, 300_000);

  it("downgrades a fully paid Gold card to Silver: excess goes to refund review and the refund is allowed", async () => {
    const { contractId, saleId } = await openContract("G1", "scheme-spot-cash");
    await contracts.finalizeContract(admin, contractId);
    const goldPaymentId = await pay(contractId, "full", 31_200_000, manilaToday());
    await contracts.recordSignedAgreement(admin, contractId, { bytes: Buffer.from("%PDF-1.4\nsigned"), fileName: "signed.pdf" });
    expect((await records.loadContract(contractId))!.contract.vipNumber).toHaveLength(17);
    const oldMembership = await records.loadMembershipForContract(contractId);
    expect(oldMembership?.status).toBe("pending");

    await tierChange.requestTierChange(clerk, contractId, {
      productCode: "S1", schemeId: "scheme-spot-cash", signedReference: "TC-RA-S1-003", reason: "Customer moved down from Gold to Silver.",
    });
    await tierChange.approveTierChange(admin, contractId);
    const changed = await tierChange.confirmTierChange(finance, contractId);
    const replacementId = changed.replacedByContractId!;
    const oldPayments = await records.loadPaymentsOfContract(contractId, saleId);
    expect(oldPayments.reduce((sum, item) => sum + Math.max(0, item.amountCentavos - item.adjustments.reduce((total, adjustment) => total + adjustment.amountCentavos, 0)), 0)).toBe(12_000_000);
    expect(oldPayments.flatMap((item) => item.adjustments).some((item) => item.kind === "transfer_out")).toBe(true);
    const newPayments = await records.loadPaymentsOfContract(replacementId, (await records.loadSaleForContract(replacementId))!.sale.id);
    expect(newPayments).toHaveLength(1);
    expect(newPayments[0]).toMatchObject({ purpose: "credit_transfer", amountCentavos: 19_200_000 });
    expect(newPayments[0].countedDate).toBe(manilaToday());
    expect((await records.loadSaleForContract(replacementId))!.sale.status).toBe("confirmed");
    expect(await records.loadMembershipForContract(replacementId)).toBeTruthy();
    expect((await records.loadContract(contractId))!.contract.tierChange?.financeReviewRequired).toBe(true);

    await payments.adjustPayment(finance, goldPaymentId, { kind: "refund", amountCentavos: 12_000_000, reason: "Card level downgrade excess refund." });
    const refunded = await records.loadPaymentsOfContract(contractId, saleId);
    expect(refunded.flatMap((item) => item.adjustments).some((item) => item.kind === "refund" && item.amountCentavos === 12_000_000)).toBe(true);
    expect(await records.loadMembershipForContract(contractId)).toMatchObject({ status: "cancelled", financialHold: false });
    expect(await records.loadMembershipForContract(replacementId)).toMatchObject({ status: "pending", financialHold: false });

    // A historical false hold can exist from before the fix. The list must not expose it as a current hold.
    await db.dbWrite('mutation($id: UUID!) { membership_update(id: $id, data: { financialHold: true }) }', { id: oldMembership!.id });
    const membershipService = await import("./membership");
    const listed = (await membershipService.list(superAdmin)).find((item) => item.id === oldMembership!.id);
    expect(listed).toMatchObject({ status: "cancelled", financialHold: false, replacementPlanName: "Silver VIP" });
    expect(await records.loadMembershipForContract(contractId)).toMatchObject({ financialHold: true });

    // Reports and Closed Deal counts: the old sale is excluded, the replacement is counted once, and the money is not lost.
    const { snapshotCounts, confirmedValueInPeriod } = await import("@/modules/sales/rules");
    const { periodCollections } = await import("@/modules/finance/rules");
    const allSales = [await records.loadSale(saleId), (await records.loadSaleForContract(replacementId))!.sale].filter((item): item is NonNullable<typeof item> => Boolean(item));
    expect(snapshotCounts(allSales)).toMatchObject({ confirmed: 1, pending: 0 });
    expect(confirmedValueInPeriod(allSales, "2020-01-01", "2099-12-31")).toBe(19_200_000);
    const oldAll = await records.loadPaymentsOfContract(contractId, saleId);
    const newAll = await records.loadPaymentsOfContract(replacementId, (await records.loadSaleForContract(replacementId))!.sale.id);
    expect(periodCollections([...oldAll, ...newAll], "2020-01-01", "2099-12-31").net).toBe(31_200_000 - 12_000_000);
  }, 300_000);

  it("issues a yearly AM-YYYY-NNNN reference when the form sends none", async () => {
    const first = await openContract("B1", "scheme-installment-4m");
    const second = await openContract("B1", "scheme-installment-4m");
    for (const contract of [first, second]) await payToRelease(contract.contractId, 2_550_000, 1_550_000, pastMonth);
    const a = await tierChange.requestTierChange(clerk, first.contractId, { productCode: "S1", schemeId: "scheme-installment-4m", reason: "Automatic signed reference." });
    const b = await tierChange.requestTierChange(clerk, second.contractId, { productCode: "S1", schemeId: "scheme-installment-4m", reason: "Automatic signed reference." });
    const year = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }).slice(0, 4);
    expect(a.tierChange?.signedReference).toMatch(new RegExp(`^AM-${year}-\\d{4}$`));
    expect(b.tierChange?.signedReference).toMatch(new RegExp(`^AM-${year}-\\d{4}$`));
    expect(a.tierChange?.signedReference).not.toBe(b.tierChange?.signedReference);
  }, 120_000);

  it("blocks the same approver from confirming and refuses a duplicate confirm", async () => {
    const { contractId } = await openContract("B1", "scheme-installment-4m");
    await payToRelease(contractId, 2_550_000, 1_550_000, pastMonth);
    await tierChange.requestTierChange(clerk, contractId, { productCode: "G1", schemeId: "scheme-installment-4m", signedReference: "TC-RA-G1-004", reason: "Second-approver test." });
    await tierChange.approveTierChange(admin, contractId);
    await expect(tierChange.confirmTierChange(admin, contractId)).rejects.toMatchObject({ status: 409, code: "second_approver_required" });
    await tierChange.confirmTierChange(finance, contractId);
    await expect(tierChange.confirmTierChange(finance, contractId)).rejects.toMatchObject({ status: 409, code: "tier_change_confirmed" });
  }, 300_000);

  it("posts the credit transfer and the old reversal in the first open month when the current month is closed", async () => {
    const { contractId, saleId } = await openContract("B1", "scheme-installment-4m");
    await payToRelease(contractId, 2_550_000, 1_550_000, pastMonth);
    await tierChange.requestTierChange(clerk, contractId, { productCode: "G1", schemeId: "scheme-installment-4m", signedReference: "TC-RA-G1-005", reason: "Month lock test." });
    await tierChange.approveTierChange(admin, contractId);
    const currentMonth = manilaToday().slice(0, 7);
    closedForTest = currentMonth;
    await db.dbWrite(`mutation($d: MonthLock_Data!, $c: ClosedMonth_Data!) { monthLock_upsert(data: $d) closedMonth_insert(data: $c) }`, {
      d: { month: currentMonth, closedAt: new Date().toISOString() },
      c: { month: currentMonth, closedAt: new Date().toISOString(), snapshot: {} },
    });
    const changed = await tierChange.confirmTierChange(finance, contractId);
    const replacementId = changed.replacedByContractId!;
    const newSale = (await records.loadSaleForContract(replacementId))!.sale;
    const credit = (await records.loadPaymentsOfContract(replacementId, newSale.id))[0];
    const [nextYear, nextMonth] = (() => {
      const [year, month] = currentMonth.split("-").map(Number);
      return month === 12 ? [year + 1, 1] : [year, month + 1];
    })();
    expect(credit.countedDate).toBe(`${nextYear}-${String(nextMonth).padStart(2, "0")}-01`);
    const oldAdjustments = (await records.loadSale(saleId))!.adjustments;
    expect(oldAdjustments.some((item) => item.kind === "reversal" && item.date.startsWith(`${nextYear}-${String(nextMonth).padStart(2, "0")}`))).toBe(true);
  }, 300_000);
});
