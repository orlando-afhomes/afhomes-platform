// @vitest-environment node
// F4: property sales (IGP) entry, approval, document signing, catalog and register.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { addDaysToDate, manilaToday } from "@/shared/lib/dates";

import { testCustomers } from "@/server/testing/sample-customers";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("property sales (IGP) on the emulators", () => {
  const buyers = testCustomers();
  let igp: typeof import("@/server/services/igp");
  let igpCatalogService: typeof import("@/server/services/igp-catalog");
  let commissions: typeof import("@/server/services/commissions");
  let db: typeof import("@/server/db");
  let auth: typeof import("@/server/auth/actor");
  let admin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let clerk: typeof admin;
  const suffix = Date.now();
  let projectId: string | null = null;
  let unitId: string | null = null;
  let saleId: string | null = null;
  const vipContractIds: string[] = [];
  const testMonths = new Set<string>();
  const reservedProbeNumbers: string[] = [];
  const createdIgpSaleIds: string[] = [];
  const createdSeriesNumbers: string[] = [];
  let saleSeriesNumber: string | null = null;
  let jadNumber: string | null = null;
  let referrerJadNumber: string | null = null;
  let sellerMemberId = "";
  let referrerMemberId: string;

  /** The whole frozen rate a sale keeps when the rate comes from today's schedule period (doc 08 §9.3). */
  async function scheduledRate(memberId: string, designation: "SM" | "SSM", role: "DSC" | "DRI", rateBp: number) {
    const today = manilaToday();
    const period = (await commissions.rateDirectory(admin)).periods.find((item) =>
      item.product === "IGP" && item.designation === designation && item.role === role && item.effectiveFrom <= today
      && (item.effectiveUntil === null || item.effectiveUntil >= today))!;
    return { memberId, role, rateBp, source: "schedule", issuedOn: today, effectiveFrom: period.effectiveFrom, effectiveUntil: period.effectiveUntil };
  }

  beforeAll(async () => {
    igp = await import("@/server/services/igp");
    igpCatalogService = await import("@/server/services/igp-catalog");
    commissions = await import("@/server/services/commissions");
    db = await import("@/server/db");
    auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    const cookie = async (identityId: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(identityId).email, account(identityId).password)))!;
    admin = await cookie("sample-admin");
    clerk = await cookie("sample-clerk");
  }, 60_000);

  afterAll(async () => {
    for (const id of [saleId, ...createdIgpSaleIds].filter(Boolean)) await db.dbWrite(`mutation($id: UUID!) { igpSale_delete(id: $id) }`, { id }).catch(() => undefined);
    const numbers = [jadNumber, referrerJadNumber].filter(Boolean);
    if (numbers.length) await db.dbWrite(`mutation($n: [String!]!) { igpAccreditation_deleteMany(where: { number: { in: $n } }) }`, { n: numbers });
    if (unitId) await db.dbWrite(`mutation($id: UUID!) { igpUnit_delete(id: $id) }`, { id: unitId }).catch(() => undefined);
    if (projectId) await db.dbWrite(`mutation($id: UUID!) { igpProject_delete(id: $id) }`, { id: projectId }).catch(() => undefined);
    for (const vipContractId of vipContractIds) {
      await db.dbWrite(`mutation($id: UUID!) { payment_deleteMany(where: { contract: { id: { eq: $id } } }) }`, { id: vipContractId });
      await db.dbWrite(`mutation($id: UUID!) { contract_delete(id: $id) }`, { id: vipContractId });
    }
    const allNumbers = [...reservedProbeNumbers, ...createdSeriesNumbers];
    if (allNumbers.length) {
      await db.dbWrite(`mutation($numbers: [String!]!) { issuedNumberReservation_deleteMany(where: { number: { in: $numbers } }) }`, { numbers: allNumbers });
    }
    for (const month of testMonths) {
      await db.dbWrite(`mutation($month: String!) { closedMonth_deleteMany(where: { month: { eq: $month } }) monthLock_deleteMany(where: { month: { eq: $month } }) }`, { month });
    }
    await buyers.remove();
  });

  it("enters, approves and signs a property sale with a unique Series Number", async () => {
    const project = await igpCatalogService.createIgpProject(admin, { name: `IGP Test Project ${suffix}`, location: "Test City" });
    projectId = project.id;
    const unit = await igpCatalogService.createIgpUnit(admin, { projectId: project.id, unitOrLot: `Unit T-${suffix}`, propertyOwner: "Test Owner Corporation" });
    unitId = unit.id;
    const categories = await igp.listIgpCatalogFor(admin);
    expect(categories.projects.some((item) => item.id === project.id)).toBe(true);

    const { loadScopeMembers } = await import("@/server/auth/authorize");
    const members = await loadScopeMembers();
    const seller = members.find((member) => member.designation === "SM")!;
    sellerMemberId = seller.id;
    const today = manilaToday();
    const yymm = `${today.slice(2, 4)}${today.slice(5, 7)}`;
    const sequence = String(suffix).slice(-4);
    jadNumber = `JAI${yymm}${sequence}`;
    await igp.actIgp(admin, { type: "accredit", memberId: seller.id, number: jadNumber, approvedDate: today });
    referrerMemberId = members.find((member) => member.designation === "SSM")!.id;
    referrerJadNumber = `JAI${yymm}${String((Number(sequence) % 9999) + 1).padStart(4, "0")}`;
    await igp.actIgp(admin, { type: "accredit", memberId: referrerMemberId, number: referrerJadNumber, approvedDate: today });

    const buyer = await buyers.create();

    const sale = await igp.actIgp(clerk, {
      type: "record",
      input: {
        customerId: buyer.id, projectId: project.id, unitId: unit.id, priceCentavos: 200_000_000, scheme: "T", termMonths: 12,
        clauses: "S", sellerMemberId: seller.id, referrerMemberId: null, entry: "reservation", date: today,
        payment: { amountCentavos: 5_000_000, method: "Cash", paidDate: today, documentNo: null },
      },
    });
    expect(sale?.seriesNumber).toMatch(/^A\d{6}\d{4}\d[CT]\d{2}[SN]$/);
    expect(sale?.status).toBe("pending");
    expect(sale?.commissionRates).toEqual([await scheduledRate(seller.id, "SM", "DSC", 300)]);
    expect(sale?.documents.map((document) => document.key)).toContain("cts");
    saleId = sale!.id;
    saleSeriesNumber = sale!.seriesNumber;

    const approved = await igp.actIgp(admin, { type: "approve", id: sale!.id });
    expect(approved?.status).toBe("approved");

    const register = await igp.igpRegister(admin);
    expect(register.sales.some((item) => item.id === sale!.id)).toBe(true);
    expect(register.accreditations.some((item) => item.number === jadNumber)).toBe(true);

    const signed = await igp.actIgp(clerk, { type: "document", id: sale!.id, key: "reservation", signedDate: today, signers: "Buyer, JA&D" });
    expect(signed?.documents.find((document) => document.key === "reservation")?.status).toBe("signed");
  }, 60_000);

  it("refuses a corrected referrer without a JA&D accreditation", async () => {
    const { loadScopeMembers } = await import("@/server/auth/authorize");
    const members = await loadScopeMembers();
    const ostWithoutJad = members.find((member) => member.designation === "OST")!;
    await expect(igp.actIgp(admin, { type: "correct", id: saleId!, input: { priceCentavos: 200_000_000, referrerMemberId: ostWithoutJad.id, reason: "Test referrer" } })).rejects.toMatchObject({ status: 422 });
  }, 60_000);

  it("persists a TCP and referrer correction", async () => {
    const corrected = await igp.actIgp(admin, { type: "correct", id: saleId!, input: { priceCentavos: 199_000_000, referrerMemberId, reason: "Corrected within the same band." } });
    expect(corrected?.priceCentavos).toBe(199_000_000);
    expect(corrected?.commissionRates).toEqual([
      await scheduledRate(sellerMemberId, "SM", "DSC", 300),
      await scheduledRate(referrerMemberId, "SSM", "DRI", 100),
    ]);
    const reloaded = (await igp.igpRegister(admin)).sales.find((item) => item.id === saleId)!;
    expect(reloaded.priceCentavos).toBe(199_000_000);
    expect(reloaded.referrerMemberId).toBe(referrerMemberId);
    const audit = await db.dbRead<{ auditEvents: Array<{ action: string; details: { previousValue?: string; newValue?: string } | null }> }>(
      `query($id: String!) { auditEvents(where: { entityId: { eq: $id }, action: { eq: "IGP_SALE_CORRECTED" } }) { action details } }`, { id: saleId! },
    );
    const correctedEvent = audit.auditEvents.at(-1)?.details;
    expect(correctedEvent?.previousValue).toContain("rates:");
    expect(correctedEvent?.newValue).toContain("DRI");
    expect(correctedEvent?.newValue).toContain("100bp");
    await igp.actIgp(admin, { type: "correct", id: saleId!, input: { priceCentavos: 199_000_000, referrerMemberId: null, reason: "Remove the referrer." } });
    const cleared = (await igp.igpRegister(admin)).sales.find((item) => item.id === saleId)!;
    expect(cleared.referrerMemberId).toBeNull();
    expect(cleared.commissionRates).toEqual([await scheduledRate(sellerMemberId, "SM", "DSC", 300)]);
  }, 60_000);

  it("resolves both roles when correcting a legacy IGP sale with no frozen rates", async () => {
    const row = await db.dbRead<{ igpSale: { details: Record<string, unknown> } }>(
      `query($id: UUID!) { igpSale(id: $id) { details } }`, { id: saleId! },
    );
    await db.dbWrite(`mutation($id: UUID!, $d: Any!) { igpSale_update(id: $id, data: { details: $d }) }`, {
      id: saleId!, d: { ...row.igpSale.details, commissionRates: [] },
    });
    const corrected = await igp.actIgp(admin, { type: "correct", id: saleId!, input: { priceCentavos: 199_000_000, referrerMemberId, reason: "Legacy rate backfill." } });
    expect(corrected?.commissionRates).toEqual([
      await scheduledRate(sellerMemberId, "SM", "DSC", 300),
      await scheduledRate(referrerMemberId, "SSM", "DRI", 100),
    ]);
    await igp.actIgp(admin, { type: "correct", id: saleId!, input: { priceCentavos: 199_000_000, referrerMemberId: null, reason: "Legacy rate test cleanup." } });
  }, 60_000);

  it("uses an approved IGP seller override before the schedule and pauses issuance when no IGP rate covers the date", async () => {
    const today = manilaToday();
    const buyer = await buyers.create();
    const record = () => igp.actIgp(clerk, {
      type: "record",
      input: {
        customerId: buyer.id, projectId: projectId!, unitId: unitId!, priceCentavos: 150_000_000, scheme: "T", termMonths: 12,
        clauses: "S", sellerMemberId, referrerMemberId: null, entry: "reservation", date: today,
        payment: { amountCentavos: 5_000_000, method: "Cash", paidDate: today, documentNo: null },
      },
    });

    // An approved seller-specific override wins over the IGP DSC schedule (300 bp).
    await db.dbWrite(`mutation($d: CommissionRateSetting_Data!) { commissionRateSetting_insert(data: $d) }`, {
      d: { memberId: sellerMemberId, product: "IGP", role: "DSC", rateBp: 450 },
    });
    try {
      const overridden = await record();
      expect(overridden?.commissionRates).toEqual([{ memberId: sellerMemberId, role: "DSC", rateBp: 450, source: "override", issuedOn: today, effectiveFrom: null }]);
      if (overridden) {
        createdIgpSaleIds.push(overridden.id);
        createdSeriesNumbers.push(overridden.seriesNumber);
      }
    } finally {
      await db.dbWrite(`mutation($m: UUID!) { commissionRateSetting_deleteMany(where: { member: { id: { eq: $m } }, product: { eq: "IGP" }, role: { eq: "DSC" } }) }`, { m: sellerMemberId });
    }

    // Move the sample IGP SM DSC period to start tomorrow: today's sale has no covering period or override.
    const periods = await commissions.rateDirectory(admin).then((directory) => directory.periods);
    const sample = periods.find((item) => item.product === "IGP" && item.designation === "SM" && item.role === "DSC" && item.effectiveUntil === null);
    if (!sample) throw new Error("Sample IGP SM DSC rate period is missing.");
    const narrowed = await commissions.editRatePeriod(admin, sample.id, {
      product: sample.product, designation: sample.designation, role: sample.role, rateBp: sample.rateBp,
      effectiveFrom: addDaysToDate(today, 1)!, effectiveUntil: null, version: sample.version, reason: "IGP issuance block test",
    });
    try {
      await expect(record()).rejects.toMatchObject({
        code: "rate_missing",
        message: expect.stringContaining(`No IGP DSC rate applies to SM on ${today}`),
      });
    } finally {
      await commissions.editRatePeriod(admin, sample.id, {
        product: sample.product, designation: sample.designation, role: sample.role, rateBp: sample.rateBp,
        effectiveFrom: sample.effectiveFrom, effectiveUntil: null, version: narrowed.version, reason: "IGP issuance block test restore",
      }).catch(() => undefined);
    }
  }, 120_000);

  it("keeps another seller's property sale out of an OST seller's register", async () => {
    const ost = await auth.resolveActorFromSessionCookie(
      await sessionCookieFor((await import("@/app/api/v1/session/route")).POST, account("sample-ost").email, account("sample-ost").password),
    );
    const register = await igp.igpRegister(ost!);
    expect(register.sales.some((item) => item.id === saleId)).toBe(false);
  }, 60_000);

  it("submits, rejects and verifies receipts with shared VIP numbers and first-open-month posting", async () => {
    const payments = await import("@/server/services/payments");
    const finance = (await auth.resolveActorFromSessionCookie(await sessionCookieFor(
      (await import("@/app/api/v1/session/route")).POST, account("sample-finance").email, account("sample-finance").password,
    )))!;
    const { payments: [vip] } = await db.dbRead<{ payments: { documentNo: string; contract: { id: string } }[] }>(
      "query { payments(where: { documentNo: { isNull: false }, contract: { status: { ne: \"cancelled\" } } }, limit: 1) { documentNo contract { id } } }",
    );
    const { prepareContract } = await import("@/server/services/contracts");
    vipContractIds.push((await prepareContract(clerk, { customerId: (await buyers.create()).id, schemeId: "scheme-spot-cash", productCode: "B1", classification: "S", customerAccepted: true })).id);
    const month = "2024-08";
    const existingMonths = await payments.listClosedMonths(finance);
    if (!existingMonths.some(({ month: id }) => id === month)) testMonths.add(month);
    const { firstOpenDate } = await import("@/modules/finance/month-close");
    const action = { type: "submitReceipt", saleId: saleId!, purpose: "installment", method: "Bank Transfer", amountCentavos: 12_345, paidDate: `${month}-15`, documentNo: `IGP-${suffix}` } as const;
    const receipt = async (number: string) => (await igp.igpRegister(finance)).sales.find(({ id }) => id === saleId)!.receipts.find(({ documentNo }) => documentNo === number)!;
    await expect(igp.actIgp(clerk, { ...action, documentNo: vip.documentNo.toLowerCase() })).rejects.toMatchObject({ code: "duplicate_number" });
    await expect(igp.actIgp(clerk, { ...action, amountCentavos: 1.5 })).rejects.toMatchObject({ status: 422 });
    await expect(igp.actIgp(clerk, { ...action, amountCentavos: 200_000_001 })).rejects.toMatchObject({ code: "exceeds_balance" });
    await igp.actIgp(clerk, action);
    const waiting = await receipt(action.documentNo);
    expect(waiting.status).toBe("submitted");
    await expect(payments.submitPayment(clerk, { contractId: vipContractIds[0], purpose: "installment", method: "Bank Transfer", amountCentavos: 1, paidDate: manilaToday(), documentNo: ` ${action.documentNo.toLowerCase()} ` })).rejects.toMatchObject({ code: "duplicate_number" });
    const verify = { type: "verifyReceipt", saleId: saleId!, receiptId: waiting.id } as const;
    await expect(igp.actIgp(clerk, verify)).rejects.toMatchObject({ status: 403 });
    const concurrent = { ...action, documentNo: `${action.documentNo}-reject` };
    const submissions = await Promise.allSettled([igp.actIgp(clerk, concurrent), igp.actIgp(clerk, concurrent)]);
    expect(submissions.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect((submissions.find(({ status }) => status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ status: 409 });
    const rejected = await receipt(concurrent.documentNo);
    await igp.actIgp(finance, { type: "rejectReceipt", saleId: saleId!, receiptId: rejected.id, reason: "Invalid receipt" });
    expect(await receipt(`${action.documentNo}-reject`)).toMatchObject({ status: "rejected", decisionReason: "Invalid receipt" });
    const before = await payments.closeMonth(admin, month);
    await igp.actIgp(finance, verify);
    const countedDate = firstOpenDate(await payments.listClosedMonths(finance), action.paidDate);
    expect(countedDate.slice(0, 7)).not.toBe(month);
    const sources = await igp.listIgpPayrollSources();
    expect(sources.payments.filter(({ saleId: id }) => id === saleId)).toEqual([expect.objectContaining({ id: waiting.id, verifiedDate: manilaToday(), countedDate })]);
    expect(sources.unverifiedSaleIds).not.toContain(saleSeriesNumber);
    testMonths.add(countedDate.slice(0, 7));
    const after = await payments.closeMonth(admin, countedDate.slice(0, 7));
    expect(after.igpGrossCollectionsCentavos).toBe(action.amountCentavos);
    expect(before.igpGrossCollectionsCentavos).toBe(0);
  }, 60_000);

  it("refuses a receipt number already claimed by the other store and keeps the claim on simultaneous submissions", async () => {
    const payments = await import("@/server/services/payments");
    const contracts = await import("@/server/services/contracts");
    const contractId = (await contracts.prepareContract(clerk, { customerId: (await buyers.create()).id, schemeId: "scheme-spot-cash", productCode: "B1", classification: "S", customerAccepted: true })).id;
    vipContractIds.push(contractId);
    const submitVip = (documentNo: string) => payments.submitPayment(clerk, { contractId, purpose: "installment", method: "Bank Transfer", amountCentavos: 1_000, paidDate: manilaToday(), documentNo });
    const submitIgp = (documentNo: string) => igp.actIgp(clerk, { type: "submitReceipt", saleId: saleId!, purpose: "installment", amountCentavos: 1_000, method: "Bank Transfer", paidDate: manilaToday(), documentNo });

    // A claim row stands in for a submission already inside its transaction: the other store must not take the number.
    // Its month is synthetic, so only the shared number index decides — a surrogate-sequence clash can never mask this.
    const claimed = `CLAIM-${randomUUID()}`.toUpperCase();
    reservedProbeNumbers.push(claimed);
    await db.dbWrite(`mutation($d: IssuedNumberReservation_Data!) { issuedNumberReservation_insert(data: $d) }`, {
      d: { numberType: "PAYMENT", number: claimed, month: `probe-${randomUUID()}`, sequence: 0 },
    });
    await expect(submitVip(claimed)).rejects.toMatchObject({ code: "duplicate_number" });
    await expect(submitIgp(claimed)).rejects.toMatchObject({ code: "duplicate_number" });
    // The claim must stay claimed: a retry that reuses the same paper number is still refused.
    await expect(submitVip(claimed)).rejects.toMatchObject({ code: "duplicate_number" });
    await expect(submitIgp(claimed)).rejects.toMatchObject({ code: "duplicate_number" });

    // Six numbers, each submitted to both stores at the same moment: exactly one store wins each number.
    for (let round = 0; round < 6; round += 1) {
      const documentNo = `RACE-${randomUUID()}`.toUpperCase();
      const outcomes = await Promise.allSettled([submitVip(documentNo), submitIgp(documentNo)]);
      expect(outcomes.filter(({ status }) => status === "fulfilled"), documentNo).toHaveLength(1);
      const loser = outcomes.find(({ status }) => status === "rejected") as PromiseRejectedResult;
      expect(loser.reason, documentNo).toMatchObject({ code: "duplicate_number" });
    }
  }, 120_000);

  it("lets only one of two simultaneous cancellations of the same sale through", async () => {
    const attempts = await Promise.allSettled([
      igp.actIgp(admin, { type: "cancel", id: saleId!, reason: "Buyer withdrew (first).", refundCentavos: 0, refundDate: null }),
      igp.actIgp(admin, { type: "cancel", id: saleId!, reason: "Buyer withdrew (second).", refundCentavos: 0, refundDate: null }),
    ]);
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    expect((attempts.find((attempt) => attempt.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ status: 409 });
    expect((await igp.igpRegister(admin)).sales.find((item) => item.id === saleId)?.status).toBe("cancelled");
  }, 60_000);

  it("keeps a cancelled sale's Series Number reserved (doc 14 §5)", async () => {
    const reserved = await db.dbRead<{ issuedNumberReservations: Array<{ numberType: string; number: string; month: string; sequence: number }> }>(
      `query($number: String!) { issuedNumberReservations(where: { number: { eq: $number } }) { numberType number month sequence } }`,
      { number: saleSeriesNumber },
    );
    expect(reserved.issuedNumberReservations).toEqual([
      expect.objectContaining({ numberType: "IGP", number: saleSeriesNumber, sequence: Number(saleSeriesNumber!.slice(7, 11)) }),
    ]);
  }, 60_000);
});
