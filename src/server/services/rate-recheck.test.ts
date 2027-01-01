// @vitest-environment node
// Post-commit VIP Number rechecks: discovery failures stay out of the committed response, durable retries recover,
// and a receipt and a rate save that cross-read each other still end with the issued number.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addDaysToDate, manilaToday } from "@/shared/lib/dates";
import type { CommissionRatePeriod } from "@/modules/commissions/types";

const control = vi.hoisted(() => ({
  failPendingContractsLookup: false,
  failSalesLookup: false,
  pauseArmed: false,
  pauseRateContext: null as null | { reached: () => void; wait: Promise<void> },
}));

vi.mock("@/server/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/db")>();
  const isPendingContractsQuery = (query: string) => query.includes("contracts(") && query.includes("vipNumber: { isNull: true }");
  const isSalesLookup = (query: string) => query.includes("contract { id }") && query.includes("sellerMember { id }");
  const isRatePeriodsRead = (query: string) => query.includes("commissionRatePeriods(");
  const read = vi.fn(async (query: string, variables?: Record<string, unknown>): Promise<unknown> => {
    if (control.failPendingContractsLookup && isPendingContractsQuery(query)) {
      control.failPendingContractsLookup = false;
      throw new Error("simulated first post-commit pending-contract lookup failure");
    }
    if (control.failSalesLookup && isSalesLookup(query)) {
      control.failSalesLookup = false;
      throw new Error("simulated first post-commit sales lookup failure");
    }
    const result = await actual.dbRead(query, variables);
    if (control.pauseArmed && isRatePeriodsRead(query)) {
      control.pauseArmed = false;
      const gate = control.pauseRateContext;
      if (gate) { gate.reached(); await gate.wait; }
    }
    return result;
  });
  const write = vi.fn(async (query: string, variables?: Record<string, unknown>): Promise<unknown> => actual.dbWrite(query, variables));
  // listAll in the real module closes over the real dbRead, so the mock re-implements it through the intercepted read.
  const listAll = async <T,>(
    field: string,
    selection: string,
    options: { where?: string; orderBy?: string; variableDefinitions?: string; variables?: Record<string, unknown> } = {},
  ): Promise<T[]> => {
    const rows: T[] = [];
    const args = [options.where ? `where: ${options.where}` : "", `orderBy: ${options.orderBy ?? "[{ id: ASC }]"}`, "limit: $limit", "offset: $offset"].filter(Boolean).join(", ");
    const definitions = ["$limit: Int!", "$offset: Int!", options.variableDefinitions].filter(Boolean).join(", ");
    for (let offset = 0; ; offset += 100) {
      const page = await read(`query(${definitions}) { ${field}(${args}) { ${selection} } }`, { ...options.variables, limit: 100, offset }) as Record<string, T[]>;
      rows.push(...page[field]);
      if (page[field].length < 100) return rows;
    }
  };
  return { ...actual, dbRead: read, dbWrite: write, listAll };
});

import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { testCustomers } from "@/server/testing/sample-customers";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("VIP Number post-commit recheck recovery (emulators)", () => {
  const buyers = testCustomers();
  let contracts: typeof import("@/server/services/contracts");
  let sales: typeof import("@/server/services/sales");
  let payments: typeof import("@/server/services/payments");
  let commissions: typeof import("@/server/services/commissions");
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
  let paymentCounter = 0;

  beforeAll(async () => {
    contracts = await import("@/server/services/contracts");
    sales = await import("@/server/services/sales");
    payments = await import("@/server/services/payments");
    commissions = await import("@/server/services/commissions");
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
      await db.dbWrite(`mutation($id: String!) { vipIssuanceRecheck_deleteMany(where: { contractId: { eq: $id } }) }`, { id: contractId }).catch(() => undefined);
    }
    await db.dbWrite(`mutation { vipIssuanceRecheck_deleteMany(where: { contractId: { eq: "*" } }) }`).catch(() => undefined);
    for (const saleId of createdSaleIds) await db.dbWrite(`mutation($id: UUID!) { sale_delete(id: $id) }`, { id: saleId }).catch(() => undefined);
    for (const contractId of createdContractIds) await db.dbWrite(`mutation($id: UUID!) { contract_delete(id: $id) }`, { id: contractId }).catch(() => undefined);
    if (createdVipNumbers.length) {
      await db.dbWrite(`mutation($n: [String!]!) { issuedNumberReservation_deleteMany(where: { number: { in: $n } }) }`, { n: createdVipNumbers }).catch(() => undefined);
    }
    for (const periodId of createdPeriodIds) await db.dbWrite(`mutation($id: UUID!) { commissionRatePeriod_delete(id: $id) }`, { id: periodId }).catch(() => undefined);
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

  async function submitReceipt(contractId: string, amountCentavos: number, date: string) {
    paymentCounter += 1;
    return payments.submitPayment(clerk, {
      contractId, purpose: "reservation", amountCentavos, method: "Cash", paidDate: date,
      referenceNo: `RECHECK-${suffix}-${paymentCounter}-${randomUUID().slice(0, 8)}`,
    });
  }

  const reservationAmount = (contract: Awaited<ReturnType<typeof contracts.prepareContract>>) =>
    contract.schedule.filter((line) => line.purpose === "reservation").reduce((sum, line) => sum + line.amountCentavos, 0);

  /** Moves the sample VIP OST DSC period to tomorrow so today has a missing-rate blocker; returns the original values. */
  async function moveSampleToTomorrow(reason: string): Promise<{ sample: CommissionRatePeriod; today: string; tomorrow: string }> {
    const today = manilaToday();
    const tomorrow = addDaysToDate(today, 1);
    if (!tomorrow) throw new Error("Could not compute tomorrow.");
    const directory = await commissions.rateDirectory(admin);
    const sample = directory.periods.find((item) =>
      item.product === "VIP" && item.designation === "OST" && item.role === "DSC" && item.effectiveUntil === null && item.effectiveFrom <= today,
    );
    if (!sample) throw new Error("Sample VIP OST DSC rate period is missing.");
    const original = { ...sample };
    await commissions.editRatePeriod(admin, sample.id, {
      product: sample.product, designation: sample.designation, role: sample.role, rateBp: sample.rateBp,
      effectiveFrom: tomorrow, effectiveUntil: null, version: sample.version, reason,
    });
    return { sample: original, today, tomorrow };
  }

  async function restoreSample(sample: CommissionRatePeriod) {
    await db.dbWrite(`mutation($id: UUID!, $from: Date!) { commissionRatePeriod_updateMany(where: { id: { eq: $id } }, data: { effectiveFrom: $from, effectiveUntil: null }) }`, { id: sample.id, from: sample.effectiveFrom }).catch(() => undefined);
  }

  async function discardPeriod(period: CommissionRatePeriod | null) {
    if (!period) return;
    const index = createdPeriodIds.indexOf(period.id);
    if (index >= 0) createdPeriodIds.splice(index, 1);
    await db.dbWrite(`mutation($id: UUID!) { commissionRatePeriod_delete(id: $id) }`, { id: period.id }).catch(() => undefined);
  }

  it("keeps a rate save successful when the first post-commit contract lookup fails and retries it", async () => {
    const { sample, today } = await moveSampleToTomorrow("Recheck discovery failure setup");
    let period: CommissionRatePeriod | null = null;
    try {
      const seller = await memberFor("OST");
      const { contract, sale } = await openApprovedSale(seller.id);
      const submitted = await submitReceipt(contract.id, reservationAmount(contract), today);
      await payments.verifyPayment(finance, submitted.id);
      expect((await records.loadContract(contract.id))!.contract.vipNumber).toBeUndefined();

      control.failPendingContractsLookup = true;
      period = await commissions.createRatePeriod(admin, {
        product: "VIP", designation: "OST", role: "DSC", rateBp: 900,
        effectiveFrom: today, effectiveUntil: today, reason: "Recheck discovery failure test",
      });
      createdPeriodIds.push(period.id);
      // The period committed and the API resolved; the failed lookup is queued instead of bubbling up.
      expect((await records.loadContract(contract.id))!.contract.vipNumber).toBeUndefined();
      const queued = await db.dbRead<{ vipIssuanceRechecks: Array<{ contractId: string; reason: string; lastError: string | null }> }>(
        `query { vipIssuanceRechecks { contractId reason lastError } }`,
      );
      expect(queued.vipIssuanceRechecks).toContainEqual(expect.objectContaining({
        contractId: "*", reason: expect.stringMatching(/^rate-change:/), lastError: expect.stringContaining("simulated first post-commit pending-contract lookup failure"),
      }));

      // Viewing rates must leave both the pending job and the number untouched.
      await commissions.rateDirectory(admin);
      expect((await records.loadContract(contract.id))!.contract.vipNumber).toBeUndefined();
      const afterRead = await db.dbRead<{ vipIssuanceRechecks: Array<{ contractId: string }> }>(
        `query { vipIssuanceRechecks { contractId } }`,
      );
      expect(afterRead.vipIssuanceRechecks.some((job) => job.contractId === "*")).toBe(true);
      const reconciliation = await commissions.reconcileVipCutover(admin);
      expect(reconciliation.issued).toBeGreaterThanOrEqual(1);
      expect(reconciliation.failed).toBe(0);
      const issued = (await records.loadContract(contract.id))!.contract;
      expect(issued.vipNumber).toBeTruthy();
      createdVipNumbers.push(issued.vipNumber!);
      expect((await records.loadSale(sale.id))!.commissionRates).toEqual([{ memberId: seller.id, role: "DSC", rateBp: 900, source: "schedule", issuedOn: today, effectiveFrom: today, effectiveUntil: today }]);
      const remaining = await db.dbRead<{ vipIssuanceRechecks: Array<{ contractId: string }> }>(`query { vipIssuanceRechecks { contractId } }`);
      expect(remaining.vipIssuanceRechecks.some((job) => job.contractId === "*")).toBe(false);
    } finally {
      control.failPendingContractsLookup = false;
      await discardPeriod(period);
      await restoreSample(sample);
    }
  }, 120_000);

  it("still issues the VIP Number when a receipt and a rate save cross-read each other", async () => {
    const { sample, today } = await moveSampleToTomorrow("Crossed recheck setup");
    let period: CommissionRatePeriod | null = null;
    const door: { release?: () => void } = {};
    try {
      const seller = await memberFor("OST");
      const { contract, sale } = await openApprovedSale(seller.id);
      const submitted = await submitReceipt(contract.id, reservationAmount(contract), today);

      let reachedResolve!: () => void;
      const reached = new Promise<void>((resolve) => { reachedResolve = resolve; });
      const wait = new Promise<void>((resolve) => { door.release = resolve; });
      control.pauseRateContext = { reached: () => reachedResolve(), wait };
      control.pauseArmed = true;
      const verifying = payments.verifyPayment(finance, submitted.id);
      await reached;

      // The receipt approval read the old rate context (no covering period). The rate save commits and rechecks
      // before the receipt transaction commits, so its recheck sees only a submitted receipt.
      period = await commissions.createRatePeriod(admin, {
        product: "VIP", designation: "OST", role: "DSC", rateBp: 900,
        effectiveFrom: today, effectiveUntil: today, reason: "Crossed recheck test",
      });
      createdPeriodIds.push(period.id);
      expect((await records.loadContract(contract.id))!.contract.vipNumber).toBeUndefined();

      door.release?.();
      door.release = undefined;
      const outcome = await verifying;
      expect(outcome.payment.status).toBe("verified");
      const issued = (await records.loadContract(contract.id))!.contract;
      expect(issued.vipNumber).toBeTruthy();
      createdVipNumbers.push(issued.vipNumber!);
      expect((await records.loadSale(sale.id))!.commissionRates).toEqual([{ memberId: seller.id, role: "DSC", rateBp: 900, source: "schedule", issuedOn: today, effectiveFrom: today, effectiveUntil: today }]);
    } finally {
      control.pauseArmed = false;
      control.pauseRateContext = null;
      door.release?.();
      await discardPeriod(period);
      await restoreSample(sample);
    }
  }, 120_000);

  it("keeps an override save successful when the post-commit sales lookup fails and retries it", async () => {
    const targetId = randomUUID();
    try {
      await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, {
        d: { id: targetId, displayName: `Recheck Override ${targetId}`, designation: "OST", branchId: "branch-a", status: "active" },
      });
      control.failSalesLookup = true;
      await commissions.setRate(admin, { memberId: targetId, product: "VIP", role: "DSC", rateBp: 321, reason: "Recheck sales lookup failure" });
      const saved = (await records.loadCommissionRateSettings()).find(
        (item) => item.memberId.replaceAll("-", "") === targetId.replaceAll("-", "") && item.product === "VIP" && item.role === "DSC",
      );
      expect(saved?.rateBp).toBe(321);
      const queued = await db.dbRead<{ vipIssuanceRechecks: Array<{ contractId: string; reason: string; lastError: string | null }> }>(
        `query { vipIssuanceRechecks { contractId reason lastError } }`,
      );
      expect(queued.vipIssuanceRechecks).toContainEqual(expect.objectContaining({
        contractId: "*", reason: expect.stringMatching(/^override-set:/), lastError: expect.stringContaining("simulated first post-commit sales lookup failure"),
      }));
      await commissions.reconcilePendingVipIssuances(admin);
      const remaining = await db.dbRead<{ vipIssuanceRechecks: Array<{ contractId: string }> }>(`query { vipIssuanceRechecks { contractId } }`);
      expect(remaining.vipIssuanceRechecks.some((job) => job.contractId === "*")).toBe(false);
    } finally {
      control.failSalesLookup = false;
      await db.dbWrite(`mutation($m: UUID!) { commissionRateSetting_deleteMany(where: { member: { id: { eq: $m } } }) }`, { m: targetId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: String!) { vipIssuanceRecheck_deleteMany(where: { contractId: { eq: $id } }) }`, { id: targetId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: String!) { auditEvent_deleteMany(where: { entityId: { eq: $id } }) }`, { id: targetId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: targetId }).catch(() => undefined);
    }
  });
});
