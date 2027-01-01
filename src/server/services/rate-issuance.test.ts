// @vitest-environment node
// Date-effective VIP rate schedule: automatic selection at issuance, freezing and schedule edits.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { testCustomers } from "@/server/testing/sample-customers";
import { addDaysToDate, manilaToday } from "@/shared/lib/dates";
import type { CommissionRatePeriod } from "@/modules/commissions/types";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("VIP rate schedule issuance (emulators)", () => {
  const buyers = testCustomers();
  let contracts: typeof import("@/server/services/contracts");
  let sales: typeof import("@/server/services/sales");
  let payments: typeof import("@/server/services/payments");
  let commissions: typeof import("@/server/services/commissions");
  let views: typeof import("@/server/services/views");
  let records: typeof import("@/server/repositories/records");
  let db: typeof import("@/server/db");
  let admin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let clerk: typeof admin;
  let finance: typeof admin;

  const suffix = Date.now();
  const createdContractIds: string[] = [];
  const createdSaleIds: string[] = [];
  const createdVipNumbers: string[] = [];
  const createdPeriodIds: string[] = [];
  let originalSample: CommissionRatePeriod | null = null;
  let paymentCounter = 0;

  beforeAll(async () => {
    contracts = await import("@/server/services/contracts");
    sales = await import("@/server/services/sales");
    payments = await import("@/server/services/payments");
    commissions = await import("@/server/services/commissions");
    views = await import("@/server/services/views");
    records = await import("@/server/repositories/records");
    db = await import("@/server/db");
    const auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    const cookie = async (identityId: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(identityId).email, account(identityId).password)))!;
    admin = await cookie("sample-admin");
    clerk = await cookie("sample-clerk");
    finance = await cookie("sample-finance");
  }, 60_000);

  afterAll(async () => {
    for (const saleId of createdSaleIds) {
      await db.dbWrite(`mutation($s: UUID!) { commissionClawback_deleteMany(where: { sale: { id: { eq: $s } } }) }`, { s: saleId }).catch(() => undefined);
      await db.dbWrite(`mutation($s: UUID!) { commission_deleteMany(where: { sale: { id: { eq: $s } } }) }`, { s: saleId }).catch(() => undefined);
      await db.dbWrite(`mutation($s: UUID!) { saleAdjustment_deleteMany(where: { sale: { id: { eq: $s } } }) }`, { s: saleId }).catch(() => undefined);
    }
    for (const contractId of createdContractIds) {
      await db.dbWrite(`mutation($c: UUID!) { payment_deleteMany(where: { contract: { id: { eq: $c } } }) }`, { c: contractId }).catch(() => undefined);
    }
    for (const saleId of createdSaleIds) await db.dbWrite(`mutation($id: UUID!) { sale_delete(id: $id) }`, { id: saleId }).catch(() => undefined);
    for (const contractId of createdContractIds) await db.dbWrite(`mutation($id: UUID!) { contract_delete(id: $id) }`, { id: contractId }).catch(() => undefined);
    if (createdVipNumbers.length) {
      await db.dbWrite(`mutation($n: [String!]!) { issuedNumberReservation_deleteMany(where: { number: { in: $n } }) }`, { n: createdVipNumbers }).catch(() => undefined);
    }
    for (const periodId of createdPeriodIds) await db.dbWrite(`mutation($id: UUID!) { commissionRatePeriod_delete(id: $id) }`, { id: periodId }).catch(() => undefined);
    if (originalSample) {
      await db.dbWrite(`mutation($id: UUID!, $from: Date!) { commissionRatePeriod_updateMany(where: { id: { eq: $id } }, data: { effectiveFrom: $from, effectiveUntil: null }) }`, { id: originalSample.id, from: originalSample.effectiveFrom }).catch(() => undefined);
    }
    await buyers.remove();
  }, 60_000);

  const memberFor = async (designation: "SVD" | "SSM" | "SM" | "OST") => {
    const members = await records.loadMembersFull();
    return members.find((member) => member.designation === designation && member.displayName.includes("Sample")) ?? members.find((member) => member.designation === designation)!;
  };

  async function openApprovedSale(sellerMemberId: string) {
    const customer = await buyers.create();
    const contract = await contracts.prepareContract(clerk, {
      customerId: customer.id, schemeId: "scheme-spot-cash", productCode: "B1", classification: "S",
      customerAccepted: true, sellerMemberId,
    });
    createdContractIds.push(contract.id);
    const submitted = await contracts.submitContract(clerk, contract.id);
    createdSaleIds.push(submitted.sale!.id);
    await sales.approveSale(admin, submitted.sale!.id);
    return { contract, sale: submitted.sale! };
  }

  async function payAndVerify(contractId: string, purpose: "reservation" | "installment", amountCentavos: number, paidDate: string) {
    paymentCounter += 1;
    const submitted = await payments.submitPayment(clerk, {
      contractId, purpose, amountCentavos, method: "Cash", paidDate,
      referenceNo: `RATE-${suffix}-${paymentCounter}-${randomUUID().slice(0, 8)}`,
    });
    await payments.verifyPayment(finance, submitted.id);
  }

  const reservationAmount = (contract: Awaited<ReturnType<typeof contracts.prepareContract>>) =>
    contract.schedule.filter((line) => line.purpose === "reservation").reduce((sum, line) => sum + line.amountCentavos, 0);

  it("picks today's period at issuance, freezes its rate, and keeps it when the period is edited", async () => {
    const today = manilaToday();
    const tomorrow = addDaysToDate(today, 1);
    if (!tomorrow) throw new Error("Could not compute tomorrow.");
    const seller = await memberFor("OST");
    const directory = await commissions.rateDirectory(admin);
    const sample = directory.periods.find((item) =>
      item.product === "VIP" && item.designation === "OST" && item.role === "DSC" && item.effectiveUntil === null && item.effectiveFrom <= today,
    );
    if (!sample) throw new Error("Sample VIP OST DSC rate period is missing.");
    originalSample = { ...sample };

    // The sample period moves to start tomorrow; a new period covers today at 8.5%.
    await commissions.editRatePeriod(admin, sample.id, {
      product: sample.product, designation: sample.designation, role: sample.role, rateBp: sample.rateBp,
      effectiveFrom: tomorrow, effectiveUntil: null, version: sample.version, reason: "Rate issuance test later period",
    });
    let currentPeriod: CommissionRatePeriod | null = null;
    try {
      currentPeriod = await commissions.createRatePeriod(admin, {
        product: "VIP", designation: "OST", role: "DSC", rateBp: 850,
        effectiveFrom: today, effectiveUntil: today, reason: "Rate issuance test current period",
      });
      createdPeriodIds.push(currentPeriod.id);

      const { contract, sale } = await openApprovedSale(seller.id);
      await payAndVerify(contract.id, "reservation", reservationAmount(contract), today);
      const issued = (await records.loadContract(contract.id))!.contract;
      expect(issued.vipNumber).toBeTruthy();
      createdVipNumbers.push(issued.vipNumber!);
      const frozen = (await records.loadSale(sale.id))!;
      expect(frozen.commissionRates).toEqual([{ memberId: seller.id, role: "DSC", rateBp: 850, source: "schedule", issuedOn: today, effectiveFrom: today, effectiveUntil: today }]);

      // Editing the current period later must not alter the issued sale's frozen rate.
      const edited = await commissions.editRatePeriod(admin, currentPeriod.id, {
        product: "VIP", designation: "OST", role: "DSC", rateBp: 950,
        effectiveFrom: today, effectiveUntil: today, version: currentPeriod.version, reason: "Rate issuance test edit after issue",
      });
      expect(edited).toMatchObject({ rateBp: 950, version: 2 });
      expect((await records.loadSale(sale.id))!.commissionRates).toEqual([{ memberId: seller.id, role: "DSC", rateBp: 850, source: "schedule", issuedOn: today, effectiveFrom: today, effectiveUntil: today }]);

      // Reaching 40% releases commission at the frozen 8.5% rate (5,400,000 x 850bp = 459,000 centavos), not 9.5%.
      await payAndVerify(contract.id, "installment", 1_160_000, today);
      const released = await records.loadCommissionsOfSale(sale.id);
      expect(released).toHaveLength(1);
      expect(released[0]).toMatchObject({ role: "DSC", percentBp: 850, amountCentavos: 459_000, status: "released" });
    } finally {
      const latest = (await commissions.rateDirectory(admin)).periods;
      const current = currentPeriod ? latest.find((item) => item.id === currentPeriod!.id) : undefined;
      if (current) await commissions.removeRatePeriod(admin, current.id, { version: current.version, reason: "Rate issuance test cleanup" }).catch(() => undefined);
      // The moved sample is a disposable fixture; restore its original start date directly.
      await db.dbWrite(`mutation($id: UUID!, $from: Date!) { commissionRatePeriod_updateMany(where: { id: { eq: $id } }, data: { effectiveFrom: $from, effectiveUntil: null }) }`, { id: sample.id, from: sample.effectiveFrom }).catch(() => undefined);
    }
  }, 120_000);

  it("uses a seller override before the schedule and pauses issuance until a covering period is added", async () => {
    const today = manilaToday();
    const tomorrow = addDaysToDate(today, 1);
    if (!tomorrow) throw new Error("Could not compute tomorrow.");
    const directory = await commissions.rateDirectory(admin);
    const override = directory.rates.find((item) => item.product === "VIP" && item.role === "DSC");
    if (!override) throw new Error("Sample VIP DSC seller override is missing.");

    // The sample schedule rate is 5.0% for VIP DSC; the seller override is 7.0%.
    const overrideMember = (await records.loadMembersFull()).find((member) => member.id === override.memberId);
    if (!overrideMember) throw new Error("Sample override member is missing.");
    const schedule = directory.periods.find((item) =>
      item.product === "VIP" && item.designation === overrideMember.designation && item.role === "DSC" && item.effectiveFrom <= today
      && (item.effectiveUntil === null || item.effectiveUntil >= today),
    );
    expect(schedule?.rateBp).toBe(500);
    expect(override.rateBp).toBe(700);

    const { contract: overrideContract, sale: overrideSale } = await openApprovedSale(override.memberId);
    await payAndVerify(overrideContract.id, "reservation", reservationAmount(overrideContract), today);
    expect((await records.loadContract(overrideContract.id))!.contract.vipNumber).toBeTruthy();
    createdVipNumbers.push((await records.loadContract(overrideContract.id))!.contract.vipNumber!);
    expect((await records.loadSale(overrideSale.id))!.commissionRates).toEqual([
      { memberId: override.memberId, role: "DSC", rateBp: 700, source: "override", issuedOn: today, effectiveFrom: null },
    ]);

    // With no override and no covering period, a paid reservation is verified but no VIP Number is issued.
    const seller = await memberFor("OST");
    const ostSample = directory.periods.find((item) =>
      item.product === "VIP" && item.designation === "OST" && item.role === "DSC" && item.effectiveUntil === null && item.effectiveFrom <= today,
    );
    if (!ostSample) throw new Error("Sample VIP OST DSC rate period is missing.");
    await commissions.editRatePeriod(admin, ostSample.id, {
      product: ostSample.product, designation: ostSample.designation, role: ostSample.role, rateBp: ostSample.rateBp,
      effectiveFrom: tomorrow, effectiveUntil: null, version: ostSample.version, reason: "VIP block test",
    });
    let createdPeriod: CommissionRatePeriod | null = null;
    try {
      const { contract, sale } = await openApprovedSale(seller.id);
      await payAndVerify(contract.id, "reservation", reservationAmount(contract), today);
      expect((await records.loadContract(contract.id))!.contract.vipNumber).toBeUndefined();
      expect((await records.loadSale(sale.id))!.commissionRates).toBeUndefined();
      const view = await views.getContractView(admin, contract.id);
      expect(view.missingCommissionRates).toContainEqual({ role: "DSC", memberName: seller.displayName });
      expect(await commissions.issueReadyVipNumber(admin, contract.id)).toBe(false);

      // Adding a period that covers today clears the blocker and issues the number automatically.
      createdPeriod = await commissions.createRatePeriod(admin, {
        product: "VIP", designation: "OST", role: "DSC", rateBp: 900,
        effectiveFrom: today, effectiveUntil: today, reason: "VIP block test period",
      });
      createdPeriodIds.push(createdPeriod.id);
      const issued = (await records.loadContract(contract.id))!.contract;
      expect(issued.vipNumber).toBeTruthy();
      createdVipNumbers.push(issued.vipNumber!);
      expect((await records.loadSale(sale.id))!.commissionRates).toEqual([{ memberId: seller.id, role: "DSC", rateBp: 900, source: "schedule", issuedOn: today, effectiveFrom: today, effectiveUntil: today }]);
    } finally {
      const latest = (await commissions.rateDirectory(admin)).periods;
      const current = createdPeriod ? latest.find((item) => item.id === createdPeriod!.id) : undefined;
      if (current) await commissions.removeRatePeriod(admin, current.id, { version: current.version, reason: "VIP block test cleanup" }).catch(() => undefined);
      // The moved sample is a disposable fixture; restore its original start date directly.
      await db.dbWrite(`mutation($id: UUID!, $from: Date!) { commissionRatePeriod_updateMany(where: { id: { eq: $id } }, data: { effectiveFrom: $from, effectiveUntil: null }) }`, { id: ostSample.id, from: ostSample.effectiveFrom }).catch(() => undefined);
    }
  }, 120_000);
});
