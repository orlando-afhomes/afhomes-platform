// @vitest-environment node
// F6: rates, VIP Number issuance, staged release, month-end payout list, payouts, holds and clawbacks.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { addDaysToDate, manilaToday } from "@/shared/lib/dates";

import { testCustomers } from "@/server/testing/sample-customers";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("commissions end to end (emulators)", () => {
  const buyers = testCustomers();
  let contracts: typeof import("@/server/services/contracts");
  let sales: typeof import("@/server/services/sales");
  let payments: typeof import("@/server/services/payments");
  let commissions: typeof import("@/server/services/commissions");
  let catalogAdmin: typeof import("@/server/services/catalog-admin");
  let catalog: typeof import("@/server/repositories/catalog");
  let records: typeof import("@/server/repositories/records");
  let db: typeof import("@/server/db");
  let superAdmin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let admin: typeof superAdmin;
  let clerk: typeof superAdmin;
  let finance: typeof superAdmin;

  const suffix = Date.now();
  const productCode = "Z7";
  const createdContractIds: string[] = [];
  const createdSaleIds: string[] = [];
  const createdMemberIds: string[] = [];
  const createdPeriodIds: string[] = [];
  let createdProduct = false;
  let createdSchemeKey: string | null = null;
  let levelId: string | null = null;
  let sellerMemberId = "";
  let referrerMemberId = "";
  let closedMonthKey: string | null = null;
  const payoutListIds: string[] = [];
  let allowanceReviewId: string | null = null;

  const deleteRows = async (table: string, ids: readonly string[]) => {
    for (const id of ids) await db.dbWrite(`mutation($id: UUID!) { ${table}_delete(id: $id) }`, { id }).catch(() => undefined);
  };

  beforeAll(async () => {
    contracts = await import("@/server/services/contracts");
    sales = await import("@/server/services/sales");
    payments = await import("@/server/services/payments");
    commissions = await import("@/server/services/commissions");
    catalogAdmin = await import("@/server/services/catalog-admin");
    catalog = await import("@/server/repositories/catalog");
    records = await import("@/server/repositories/records");
    db = await import("@/server/db");
    const auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    const cookie = async (identityId: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(identityId).email, account(identityId).password)))!;
    superAdmin = await cookie("sample-super-orlando");
    admin = await cookie("sample-admin");
    clerk = await cookie("sample-clerk");
    finance = await cookie("sample-finance");
  }, 60_000);

  afterAll(async () => {
    // Own records only, foreign keys first: clawbacks â†’ commissions â†’ payments â†’ sales â†’ contracts â†’ rates/reviews â†’ members.
    for (const saleId of createdSaleIds) {
      const rows = await db.dbRead<{ commissions: Array<{ id: string }> }>(`query($s: UUID!) { commissions(where: { sale: { id: { eq: $s } } }) { id } }`, { s: saleId }).catch(() => ({ commissions: [] }));
      const ids = rows.commissions.map((row) => row.id);
      if (ids.length) await db.dbWrite(`mutation($s: UUID!) { commissionClawback_deleteMany(where: { sale: { id: { eq: $s } } }) }`, { s: saleId }).catch(() => undefined);
      await deleteRows("commission", ids);
    }
    for (const contractId of createdContractIds) {
      const paymentRows = await db.dbRead<{ payments: Array<{ id: string }> }>(`query($c: UUID!) { payments(where: { contract: { id: { eq: $c } } }) { id } }`, { c: contractId }).catch(() => ({ payments: [] }));
      await deleteRows("payment", paymentRows.payments.map((row) => row.id));
    }
    for (const saleId of createdSaleIds) await db.dbWrite(`mutation($id: UUID!) { sale_delete(id: $id) }`, { id: saleId }).catch(() => undefined);
    for (const id of payoutListIds) await db.dbWrite(`mutation($id: UUID!) { commissionPayoutList_delete(id: $id) }`, { id }).catch(() => undefined);
    // The month this test closed: its closed-month row and the lock row that closing created.
    if (closedMonthKey) await db.dbWrite(`mutation($m: String!) { closedMonth_deleteMany(where: { month: { eq: $m } }) }`, { m: closedMonthKey }).catch(() => undefined);
    if (closedMonthKey) await db.dbWrite(`mutation($m: String!) { monthLock_deleteMany(where: { month: { eq: $m } }) }`, { m: closedMonthKey }).catch(() => undefined);
    if (allowanceReviewId) await db.dbWrite(`mutation($id: UUID!) { allowanceReview_delete(id: $id) }`, { id: allowanceReviewId }).catch(() => undefined);
    for (const periodId of createdPeriodIds) await db.dbWrite(`mutation($id: UUID!) { commissionRatePeriod_delete(id: $id) }`, { id: periodId }).catch(() => undefined);
    for (const contractId of createdContractIds) await db.dbWrite(`mutation($id: UUID!) { contract_delete(id: $id) }`, { id: contractId }).catch(() => undefined);
    for (const memberId of createdMemberIds) {
      await db.dbWrite(`mutation($m: UUID!) { commissionRateSetting_deleteMany(where: { member: { id: { eq: $m } } }) }`, { m: memberId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: memberId }).catch(() => undefined);
    }
    if (createdSchemeKey) await db.dbWrite(`mutation($k: String!) { paymentScheme_deleteMany(where: { key: { eq: $k } }) }`, { k: createdSchemeKey }).catch(() => undefined);
    if (createdProduct) await db.dbWrite(`mutation($c: String!) { product_deleteMany(where: { code: { eq: $c } }) }`, { c: productCode }).catch(() => undefined);
    if (levelId) await db.dbWrite(`mutation($k: String!) { tierLevel_deleteMany(where: { key: { eq: $k } }) }`, { k: levelId }).catch(() => undefined);
    await buyers.remove();
  }, 60_000);

  /** Creates the catalog rows, two test members and their approved VIP rates; returns the scheme and a fresh customer. */
  async function setupFixtures() {
    const level = await catalogAdmin.createTierLevel(superAdmin, { name: `F6 Level ${suffix}`, colorKey: "neutral" });
    levelId = level.id;
    await catalogAdmin.createProduct(superAdmin, {
      code: productCode, name: `F6 Product ${suffix}`, tierLevelId: level.id, priceCentavos: 10_000_000,
      validityYears: 2, earningCycles: 2, vipDiscountPercent: 5, lifetimePoints: 200, pointsPerCycle: 100,
      weekdayPointsPerCycle: 60, weekendPointsPerCycle: 40, minSpendPerCycleCentavos: 1_000_000, supplementaryHolders: 1,
      benefitsSummary: "F6 test benefits", description: "F6 test product",
    }, "F6 test creation");
    createdProduct = true;
    await catalogAdmin.createScheme(superAdmin, {
      label: `F6 Plan ${suffix}`, paymentCode: "C01", applicableTiers: [productCode],
      priceCentavosByTier: { [productCode]: 10_000_000 }, reservationCentavos: 1_000_000, availability: "available",
    });
    await catalogAdmin.approveProduct(superAdmin, productCode, "F6 test approval");
    const scheme = (await catalog.loadPaymentSchemes()).find((item) => item.label === `F6 Plan ${suffix}`)!;
    createdSchemeKey = scheme.id;

    await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, {
      d: { displayName: `F6 Seller ${suffix}`, designation: "OST", branchId: "branch-a", status: "active" },
    });
    await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, {
      d: { displayName: `F6 Referrer ${suffix}`, designation: "SM", branchId: "branch-a", status: "active" },
    });
    const members = await records.loadMembersFull();
    sellerMemberId = members.find((member) => member.displayName === `F6 Seller ${suffix}`)!.id;
    referrerMemberId = members.find((member) => member.displayName === `F6 Referrer ${suffix}`)!.id;
    createdMemberIds.push(sellerMemberId, referrerMemberId);
    for (const [memberId, role, rateBp] of [[sellerMemberId, "DSC", 500], [referrerMemberId, "DRI", 200]] as const) {
      await db.dbWrite(`mutation($d: CommissionRateSetting_Data!) { commissionRateSetting_insert(data: $d) }`, {
        d: { memberId, product: "VIP", role, rateBp },
      });
    }
    return { schemeId: scheme.id, customerId: await freshCustomerId() };
  }

  async function freshCustomerId(): Promise<string> {
    return (await buyers.create()).id;
  }

  async function openContract(fixtures: { schemeId: string; customerId: string }) {
    const contract = await contracts.prepareContract(clerk, {
      customerId: fixtures.customerId, schemeId: fixtures.schemeId, productCode, classification: "S", customerAccepted: true, sellerMemberId,
    });
    createdContractIds.push(contract.id);
    const submitted = await contracts.submitContract(clerk, contract.id);
    if (submitted.sale) createdSaleIds.push(submitted.sale.id);
    await sales.approveSale(admin, submitted.sale!.id);
    await sales.correctSaleCommission(admin, submitted.sale!.id, { referrerMemberId, reason: "F6 test referral" });
    return { contract, sale: submitted.sale! };
  }

  async function payAndVerify(contractId: string, input: { purpose: string; amountCentavos: number; paidDate: string; tag: string }) {
    const submitted = await payments.submitPayment(clerk, {
      contractId, purpose: input.purpose as never, amountCentavos: input.amountCentavos, method: "Cash", paidDate: input.paidDate,
      referenceNo: `F6-${suffix}-${input.tag}-${Math.floor(Math.random() * 1_000_000)}`,
    });
    await payments.verifyPayment(finance, submitted.id);
    return submitted.id;
  }

  it("saves, edits, locks and removes a dated rate period", async () => {
    const sample = (await records.loadCommissionRatePeriods()).find(
      (item) => item.product === "VIP" && item.designation === "OST" && item.role === "DSC" && item.effectiveUntil === null,
    );
    if (!sample) throw new Error("Sample VIP OST DSC rate period is missing.");
    const narrowed = await commissions.editRatePeriod(admin, sample.id, {
      product: sample.product, designation: sample.designation, role: sample.role, rateBp: sample.rateBp,
      effectiveFrom: sample.effectiveFrom, effectiveUntil: "2098-12-31", version: sample.version, reason: "F6 test gap setup",
    });
    try {
      await expect(commissions.editRatePeriod(admin, sample.id, {
        product: sample.product, designation: sample.designation, role: sample.role, rateBp: sample.rateBp,
        effectiveFrom: sample.effectiveFrom, effectiveUntil: addDaysToDate(manilaToday(), -1), version: narrowed.version,
      })).rejects.toMatchObject({ status: 422 });

      // A gap is allowed: the narrowed sample ends 2098-12-31 and this period starts 2099-02-01.
      const created = await commissions.createRatePeriod(admin, {
        product: "VIP", designation: "OST", role: "DSC", rateBp: 650,
        effectiveFrom: "2099-02-01", effectiveUntil: "2099-12-31", reason: "F6 period create",
      });
      createdPeriodIds.push(created.id);
      expect(created).toMatchObject({ rateBp: 650, version: 1 });

      await expect(commissions.createRatePeriod(admin, {
        product: "VIP", designation: "OST", role: "DSC", rateBp: 700,
        effectiveFrom: "2099-06-01", effectiveUntil: null,
      })).rejects.toMatchObject({ code: "rate_period_overlap" });

      const edited = await commissions.editRatePeriod(admin, created.id, {
        product: "VIP", designation: "OST", role: "DSC", rateBp: 675,
        effectiveFrom: "2099-02-01", effectiveUntil: "2099-12-31", version: 1, reason: "F6 period edit",
      });
      expect(edited).toMatchObject({ rateBp: 675, version: 2 });
      await expect(commissions.editRatePeriod(admin, created.id, {
        product: "VIP", designation: "OST", role: "DSC", rateBp: 700,
        effectiveFrom: "2099-02-01", effectiveUntil: "2099-12-31", version: 1,
      })).rejects.toMatchObject({ code: "rate_period_changed" });

      await commissions.removeRatePeriod(admin, created.id, { version: 2, reason: "F6 period remove" });
      createdPeriodIds.splice(createdPeriodIds.indexOf(created.id), 1);
      expect((await records.loadCommissionRatePeriods()).some((item) => item.id === created.id)).toBe(false);

      const audit = await db.dbRead<{ auditEvents: Array<{ action: string; actor: { id: string } | null; details: Record<string, unknown> | null }> }>(
        `query($id: String!) { auditEvents(where: { entityId: { eq: $id } }) { action actor { id } details } }`,
        { id: created.id },
      );
      const actions = audit.auditEvents.map((event) => event.action).sort();
      expect(actions).toEqual(["COMMISSION_RATE_PERIOD_CREATED", "COMMISSION_RATE_PERIOD_REMOVED", "COMMISSION_RATE_PERIOD_UPDATED"]);
      const createdAudit = audit.auditEvents.find((event) => event.action === "COMMISSION_RATE_PERIOD_CREATED");
      expect(createdAudit?.actor?.id).toBe(admin.userId);
      expect(createdAudit?.details).toMatchObject({
        module: "commissions",
        newValue: "VIP OST DSC: 650bp, 2099-02-01 to 2099-12-31",
        reason: "F6 period create",
      });
      expect(audit.auditEvents.find((event) => event.action === "COMMISSION_RATE_PERIOD_UPDATED")?.details).toMatchObject({
        previousValue: "VIP OST DSC: 650bp, 2099-02-01 to 2099-12-31",
        newValue: "VIP OST DSC: 675bp, 2099-02-01 to 2099-12-31",
        reason: "F6 period edit",
      });
      expect(audit.auditEvents.find((event) => event.action === "COMMISSION_RATE_PERIOD_REMOVED")?.details).toMatchObject({
        previousValue: "VIP OST DSC: 675bp, 2099-02-01 to 2099-12-31",
        reason: "F6 period remove",
      });

      // Expired periods are read-only, even for a Super Administrator; removal is blocked too.
      const expired = await commissions.createRatePeriod(admin, {
        product: "IGP", designation: "OST", role: "DSC", rateBp: 250,
        effectiveFrom: "2001-01-01", effectiveUntil: "2001-12-31", reason: "F6 expired period",
      });
      createdPeriodIds.push(expired.id);
      await expect(commissions.editRatePeriod(admin, expired.id, {
        product: "IGP", designation: "OST", role: "DSC", rateBp: 300,
        effectiveFrom: "2001-01-01", effectiveUntil: "2001-12-31", version: 1, reason: "Should be refused",
      })).rejects.toMatchObject({ code: "rate_period_expired" });
      await expect(commissions.removeRatePeriod(admin, expired.id, { version: 1, reason: "Should be refused" }))
        .rejects.toMatchObject({ code: "rate_period_expired" });
      expect((await records.loadCommissionRatePeriods()).find((item) => item.id === expired.id)).toMatchObject({ rateBp: 250, version: 1 });
    } finally {
      await commissions.editRatePeriod(admin, sample.id, {
        product: sample.product, designation: sample.designation, role: sample.role, rateBp: sample.rateBp,
        effectiveFrom: sample.effectiveFrom, effectiveUntil: null, version: narrowed.version, reason: "F6 test restore",
      }).catch(() => undefined);
    }
  });

  it("rejects a commission rate above 100% before saving it", async () => {
    const members = await records.loadMembersFull();
    const target = members.find((member) => member.designation === "OST")!;
    await expect(commissions.setRate(admin, { memberId: target.id, product: "VIP", role: "DSC", rateBp: 20_000 })).rejects.toMatchObject({ status: 422 });
    const settings = await records.loadCommissionRateSettings();
    expect(settings.some((item) => item.memberId === target.id && item.role === "DSC" && item.rateBp === 20_000)).toBe(false);
  });

  it("removes a seller override with an audit so the seller follows the schedule", async () => {
    const target = (await records.loadMembersFull()).find((member) => member.status === "active")!;
    const input = { memberId: target.id, product: "IGP" as const, role: "DRI" as const };
    await commissions.setRate(admin, { ...input, rateBp: 333, reason: "Override removal test" });
    try {
      await commissions.removeRate(admin, { ...input, reason: "Return to schedule" });
      expect((await records.loadCommissionRateSettings()).some((item) => item.memberId === target.id && item.product === "IGP" && item.role === "DRI")).toBe(false);
      const audit = await db.dbRead<{ auditEvents: Array<{ action: string; details: Record<string, unknown> | null }> }>(
        `query($id: String!) { auditEvents(where: { entityId: { eq: $id } }) { action details } }`, { id: target.id },
      );
      const removed = audit.auditEvents.find((event) => event.action === "COMMISSION_RATE_REMOVED");
      expect(removed?.details).toMatchObject({
        module: "commissions", previousValue: "IGP DRI: 333bp", newValue: "removed; follows the position schedule", reason: "Return to schedule",
      });
    } finally {
      await db.dbWrite(`mutation($m: UUID!) { commissionRateSetting_deleteMany(where: { member: { id: { eq: $m } }, product: { eq: "IGP" }, role: { eq: "DRI" } }) }`, { m: target.id }).catch(() => undefined);
    }
  });

  it("saves both of two concurrent first-time seller overrides without a duplicate-key failure", async () => {
    const targetId = randomUUID();
    try {
      await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, {
        d: { id: targetId, displayName: `Race Override ${targetId}`, designation: "OST", branchId: "branch-a", status: "active" },
      });
      const outcomes = await Promise.allSettled([
        commissions.setRate(admin, { memberId: targetId, product: "VIP", role: "DSC", rateBp: 250, reason: "Concurrent override A" }),
        commissions.setRate(admin, { memberId: targetId, product: "VIP", role: "DSC", rateBp: 350, reason: "Concurrent override B" }),
      ]);
      expect(outcomes.every((item) => item.status === "fulfilled")).toBe(true);
      const saved = (await records.loadCommissionRateSettings()).find(
        (item) => item.memberId.replaceAll("-", "") === targetId.replaceAll("-", "") && item.product === "VIP" && item.role === "DSC",
      );
      expect([250, 350]).toContain(saved?.rateBp);
      const audit = await db.dbRead<{ auditEvents: Array<{ details: { previousValue?: string | null; newValue?: string } | null }> }>(
        `query($id: String!) { auditEvents(where: { entityId: { eq: $id }, action: { eq: "COMMISSION_RATE_SET" } }) { details } }`, { id: targetId },
      );
      expect(audit.auditEvents).toHaveLength(2);
      const previous = audit.auditEvents.map((event) => event.details?.previousValue ?? null);
      expect(previous.filter((value) => value === null)).toHaveLength(1);
      const first = audit.auditEvents.find((event) => event.details?.previousValue === null)!;
      const second = audit.auditEvents.find((event) => event !== first)!;
      const firstRate = Number(/(\d+)bp$/.exec(first.details?.newValue ?? "")?.[1]);
      const secondRate = Number(/(\d+)bp$/.exec(second.details?.newValue ?? "")?.[1]);
      expect(second.details?.previousValue).toBe(`${firstRate}bp`);
      expect(secondRate).toBe(saved?.rateBp);
    } finally {
      await db.dbWrite(`mutation($m: UUID!) { commissionRateSetting_deleteMany(where: { member: { id: { eq: $m } } }) }`, { m: targetId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: String!) { auditEvent_deleteMany(where: { entityId: { eq: $id } }) }`, { id: targetId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: targetId }).catch(() => undefined);
    }
  });

  it("records a continuous old-to-new audit chain for concurrent updates to an existing override", async () => {
    const targetId = randomUUID();
    try {
      await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, {
        d: { id: targetId, displayName: `Race Existing Override ${targetId}`, designation: "OST", branchId: "branch-a", status: "active" },
      });
      await db.dbWrite(`mutation($d: CommissionRateSetting_Data!) { commissionRateSetting_insert(data: $d) }`, {
        d: { memberId: targetId, product: "VIP", role: "DSC", rateBp: 300 },
      });
      const outcomes = await Promise.allSettled([
        commissions.setRate(admin, { memberId: targetId, product: "VIP", role: "DSC", rateBp: 250, reason: "Concurrent existing override A" }),
        commissions.setRate(admin, { memberId: targetId, product: "VIP", role: "DSC", rateBp: 350, reason: "Concurrent existing override B" }),
      ]);
      expect(outcomes.every((item) => item.status === "fulfilled")).toBe(true);
      const saved = (await records.loadCommissionRateSettings()).find(
        (item) => item.memberId.replaceAll("-", "") === targetId.replaceAll("-", "") && item.product === "VIP" && item.role === "DSC",
      );
      expect([250, 350]).toContain(saved?.rateBp);
      expect(saved?.version).toBe(3);
      const audit = await db.dbRead<{ auditEvents: Array<{ details: { previousValue?: string | null; newValue?: string } | null }> }>(
        `query($id: String!) { auditEvents(where: { entityId: { eq: $id }, action: { eq: "COMMISSION_RATE_SET" } }) { details } }`, { id: targetId },
      );
      expect(audit.auditEvents).toHaveLength(2);
      expect(audit.auditEvents.filter((event) => event.details?.previousValue === "300bp")).toHaveLength(1);
      const first = audit.auditEvents.find((event) => event.details?.previousValue === "300bp")!;
      const second = audit.auditEvents.find((event) => event !== first)!;
      const firstRate = Number(/(\d+)bp$/.exec(first.details?.newValue ?? "")?.[1]);
      const secondRate = Number(/(\d+)bp$/.exec(second.details?.newValue ?? "")?.[1]);
      expect([250, 350]).toContain(firstRate);
      expect(second.details?.previousValue).toBe(`${firstRate}bp`);
      expect(secondRate).toBe(saved?.rateBp);
    } finally {
      await db.dbWrite(`mutation($m: UUID!) { commissionRateSetting_deleteMany(where: { member: { id: { eq: $m } } }) }`, { m: targetId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: String!) { auditEvent_deleteMany(where: { entityId: { eq: $id } }) }`, { id: targetId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: targetId }).catch(() => undefined);
    }
  });

  it("rejects one of two simultaneous overlapping rate periods", async () => {
    const sample = (await records.loadCommissionRatePeriods()).find(
      (item) => item.product === "VIP" && item.designation === "OST" && item.role === "DSC" && item.effectiveUntil === null,
    );
    if (!sample) throw new Error("Sample VIP OST DSC rate period is missing.");
    const narrowed = await commissions.editRatePeriod(admin, sample.id, {
      product: sample.product, designation: sample.designation, role: sample.role, rateBp: sample.rateBp,
      effectiveFrom: sample.effectiveFrom, effectiveUntil: "2098-12-31", version: sample.version, reason: "Concurrent overlap setup",
    });
    let createdId: string | null = null;
    try {
      const outcomes = await Promise.allSettled([
        commissions.createRatePeriod(admin, { product: "VIP", designation: "OST", role: "DSC", rateBp: 650, effectiveFrom: "2099-02-01", effectiveUntil: "2099-12-31" }),
        commissions.createRatePeriod(admin, { product: "VIP", designation: "OST", role: "DSC", rateBp: 700, effectiveFrom: "2099-06-01", effectiveUntil: null }),
      ]);
      const fulfilled = outcomes.filter((item): item is PromiseFulfilledResult<Awaited<ReturnType<typeof commissions.createRatePeriod>>> => item.status === "fulfilled");
      const rejected = outcomes.find((item): item is PromiseRejectedResult => item.status === "rejected");
      expect(fulfilled).toHaveLength(1);
      expect(rejected?.reason).toMatchObject({ code: "rate_period_overlap" });
      createdId = fulfilled[0]!.value.id;
      createdPeriodIds.push(createdId);
      const periods = await records.loadCommissionRatePeriods();
      const concurrentPeriods = periods.filter((item) => item.product === "VIP" && item.designation === "OST" && item.role === "DSC"
        && (item.effectiveFrom === "2099-02-01" || item.effectiveFrom === "2099-06-01"));
      expect(concurrentPeriods).toHaveLength(1);
    } finally {
      if (createdId) await db.dbWrite(`mutation($id: UUID!) { commissionRatePeriod_delete(id: $id) }`, { id: createdId }).catch(() => undefined);
      await commissions.editRatePeriod(admin, sample.id, {
        product: sample.product, designation: sample.designation, role: sample.role, rateBp: sample.rateBp,
        effectiveFrom: sample.effectiveFrom, effectiveUntil: null, version: narrowed.version, reason: "Concurrent overlap restore",
      }).catch(() => undefined);
    }
  });

  it("issues the number, freezes the rates, releases at 40%, pays out at month-end and claws back on cancellation", async () => {
    const fixtures = await setupFixtures();
    const { contract, sale } = await openContract(fixtures);
    // Manila business dates: the release month is the previous Manila month, so it can be closed and paid out.
    const todayISO = manilaToday();
    const [todayYear, todayMonth] = todayISO.split("-").map(Number);
    const lastMonthISO = new Date(Date.UTC(todayYear, todayMonth - 2, 10)).toISOString().slice(0, 10);
    const lastMonthKey = lastMonthISO.slice(0, 7);
    closedMonthKey = lastMonthKey;

    const { approveDealOnServer } = await import("@/server/services/deal-approval");
    const deal = await approveDealOnServer(admin, contract.id);
    expect(deal.contract.status).toBe("submitted");
    expect(deal.contract.signedAgreementRecordedDate).toBeUndefined();
    expect(deal.vipNumberIssued).toBe(false);
    await expect(contracts.recordSignedAgreement(admin, contract.id, { bytes: Buffer.from("%PDF-1.4\nsigned"), fileName: "signed.pdf" })).rejects.toMatchObject({ code: "vip_number_required" });

    const required = (await records.loadContract(contract.id))!.contract.requiredInitialCentavos!;
    await payAndVerify(contract.id, { purpose: "reservation", amountCentavos: 400_000, paidDate: `${lastMonthKey}-01`, tag: "res-partial" });
    expect((await records.loadContract(contract.id))!.contract.vipNumber).toBeUndefined();
    await payAndVerify(contract.id, { purpose: "installment", amountCentavos: 600_000, paidDate: `${lastMonthKey}-02`, tag: "res-rest" });
    const issued = (await records.loadContract(contract.id))!.contract;
    expect(issued.vipNumber).toHaveLength(17);
    expect(issued.signedAgreementRecordedDate).toBeUndefined();
    expect(issued.vipNumberIssuedDate).toBe(todayISO);
    expect(await records.loadMembershipForContract(contract.id)).toBeNull();
    expect(await records.loadCommissionsOfSale(sale.id)).toEqual([]);
    const signedPdf = { bytes: Buffer.from("%PDF-1.4\nsigned agreement"), fileName: "signed.pdf" };
    const signed = await contracts.recordSignedAgreement(admin, contract.id, signedPdf);
    expect(signed.signedAgreementRecordedDate).toBe(todayISO);
    expect(signed.vipNumber).toBe(issued.vipNumber);
    const retried = await contracts.recordSignedAgreement(admin, contract.id, signedPdf);
    expect(retried.history.filter((event) => event.event === "CONTRACT_RA_RECORDED")).toHaveLength(1);
    await payAndVerify(contract.id, { purpose: "installment", amountCentavos: required - 1_000_000, paidDate: `${lastMonthKey}-10`, tag: "inst" });
    expect(issued.vipNumber!.endsWith(`${productCode}C01S`)).toBe(true);
    const saleRow = await records.loadSale(sale.id);
    expect(saleRow!.commissionRates).toMatchObject([
      { memberId: sellerMemberId, role: "DSC", rateBp: 500 },
      { memberId: referrerMemberId, role: "DRI", rateBp: 200 },
    ]);
    const issuedAudit = await db.dbRead<{ auditEvents: Array<{ details: { newValue?: string } | null }> }>(
      `query($id: String!) { auditEvents(where: { entityId: { eq: $id }, action: { eq: "VIP_NUMBER_ISSUED" } }) { details } }`, { id: contract.id },
    );
    const frozenAuditText = issuedAudit.auditEvents.at(-1)?.details?.newValue ?? "";
    expect(frozenAuditText).toContain("rates:");
    expect(frozenAuditText).toContain(sellerMemberId);
    expect(frozenAuditText).toContain("500bp");

    // The receipt that first reaches 40% of the TCP releases the stage-1 commissions in its month (doc 08 §8.2).
    const released = await records.loadCommissionsOfSale(sale.id);
    expect(released).toHaveLength(2);
    const sellerCommission = released.find((item) => item.role === "DSC")!;
    expect(sellerCommission.amountCentavos).toBe(500_000);
    expect(sellerCommission.percentBp).toBe(500);
    expect(sellerCommission.status).toBe("released");
    expect(sellerCommission.releaseDate).toBe(`${lastMonthKey}-10`);

    // QA-015: the allowance assembly reads the verified date, so a leader with a confirmed sale is not left at zero.
    const assembled = await commissions.assembleAllowanceInputs(admin, lastMonthKey);
    expect(assembled.leaders.some((row) => row.ownTcpCentavos > 0 || row.teamTcpCentavos > 0)).toBe(true);

    // Closing the release month prepares the payout list automatically (2026-11-16 amendment).
    await payments.closeMonth(admin, lastMonthKey);
    const lists = await commissions.payoutLists(finance);
    const list = lists.find((item) => item.month === lastMonthKey)!;
    payoutListIds.push(list.id);
    expect(list.entries.map((entry) => entry.commissionId).sort()).toEqual(released.map((item) => item.id).sort());

    // Approval, then one bulk payout instruction and one bulk confirmation (doc 08 §11.6):
    // Approved is not Paid until disbursement is confirmed (doc 08 §12).
    const approvedList = await commissions.approvePayoutList(finance, list.id);
    expect(approvedList.approvedCommissionIds).toHaveLength(2);
    const afterApprove = await records.loadCommissionsOfSale(sale.id);
    expect(afterApprove.every((item) => item.status === "approved")).toBe(true);
    const proof = "data:image/png;base64,iVBORw0KGgo=";
    const recorded = await commissions.recordBulkPayout(finance, list.id, { reference: `F6-PAYOUT-${suffix}`, method: "Cash", payoutDate: todayISO, evidenceFileName: "proof.png", evidenceDataUrl: proof });
    expect(recorded).toMatchObject({ recorded: 2, skipped: [] });
    // The proof image is kept with the payout so the detail view can show it (owner instruction 2026-12-10).
    const paidIds = (await records.loadCommissionsOfSale(sale.id)).map((item) => item.id);
    for (const id of paidIds) expect((await records.loadCommission(id))?.payout?.evidenceFileDataUrl).toBe(proof);
    // Lists stay slim; the bytes load only for the open detail panel (review 2026-12-10).
    const listed = await commissions.list(finance);
    expect(listed.filter((item) => paidIds.includes(item.id)).every((item) => (item.payout?.evidenceFileDataUrl ?? null) === null)).toBe(true);
    expect((await commissions.getPayoutEvidence(finance, paidIds[0]))?.dataUrl).toBe(proof);
    // A repeated instruction never creates a duplicate settlement; the failures are reported.
    const duplicate = await commissions.recordBulkPayout(finance, list.id, { reference: `F6-DUP-${suffix}`, method: "Cash", payoutDate: todayISO, evidenceFileName: "proof.pdf" });
    expect(duplicate.recorded).toBe(0);
    expect(duplicate.skipped).toHaveLength(2);
    const confirmed = await commissions.confirmBulkPayout(finance, list.id);
    expect(confirmed).toMatchObject({ confirmed: 2, skipped: [] });
    for (const commission of await records.loadCommissionsOfSale(sale.id)) {
      expect(commission.status).toBe("paid");
      expect(commission.payout?.confirmedAt).toBeTruthy();
    }

    // Cancelling the sale after the payout takes the paid commission back as clawbacks owed (doc 08 §14.1).
    const ground = (await import("@/modules/contracts/types")).CANCELLATION_GROUNDS[0];
    await contracts.requestCancellation(admin, contract.id, ground, "F6 test cancellation ground");
    await expect(contracts.decideCancellation(admin, contract.id, "confirm", "Own request")).rejects.toMatchObject({ status: 403 });
    await contracts.decideCancellation(superAdmin, contract.id, "confirm", "F6 test cancellation decision");
    const clawbacks = (await commissions.clawbacks(admin)).filter((item) => item.saleId === sale.id);
    expect(clawbacks).toHaveLength(2);
    expect(clawbacks.every((item) => item.trigger === "cancellation" && item.amountCentavos > 0)).toBe(true);
    expect((await records.loadSale(sale.id))!.status).toBe("cancelled");

    // IR-8C34: two paybacks recorded at the same moment on one clawback must not erase each other. One saves, the other
    // is refused with a 409 "retry"; repeating it afterwards saves it, so both end up in the list.
    const target = clawbacks[0]!;
    const first = { amountCentavos: 100, reference: `F6-RACE-A-${suffix}` };
    const second = { amountCentavos: 100, reference: `F6-RACE-B-${suffix}` };
    const raced = await Promise.allSettled([commissions.recordRecovery(finance, target.id, first), commissions.recordRecovery(finance, target.id, second)]);
    expect(raced.filter((item) => item.status === "fulfilled")).toHaveLength(1);
    const refused = raced.find((item) => item.status === "rejected") as PromiseRejectedResult;
    expect(refused.reason).toMatchObject({ status: 409, code: "retry" });
    const lost = raced[0]!.status === "fulfilled" ? second : first;
    await commissions.recordRecovery(finance, target.id, lost);
    expect((await records.loadClawback(target.id))!.recoveries.map((entry) => entry.reference).sort()).toEqual([first.reference, second.reference]);

    // The sale is cancelled, so the correction refuses on the closed status; the released guard is on test 2's live sale.
    await expect(sales.correctSaleCommission(admin, sale.id, { reason: "Too late" })).rejects.toMatchObject({ code: "sale_closed" });
  }, 120_000);

  it("holds released commission when a reversal drops the sale back to Pending and restores it on reconfirmation", async () => {
    const fixtures = { schemeId: (await catalog.loadPaymentSchemes()).find((item) => item.label === `F6 Plan ${suffix}`)!.id, customerId: await freshCustomerId() };
    const { contract, sale } = await openContract(fixtures);
    const todayISO = manilaToday();

    const required = (await records.loadContract(contract.id))!.contract.requiredInitialCentavos ?? 1_000_000;
    await payAndVerify(contract.id, { purpose: "reservation", amountCentavos: 1_000_000, paidDate: todayISO, tag: "res2" });
    if (required > 1_000_000) {
      await payAndVerify(contract.id, { purpose: "installment", amountCentavos: required - 1_000_000, paidDate: todayISO, tag: "inst2" });
    }
    const balance = (await records.loadPaymentsOfContract(contract.id, sale.id)).find((item) => item.purpose !== "reservation")!;
    const vipNumber = (await records.loadContract(contract.id))!.contract.vipNumber;
    expect((await records.loadCommissionsOfSale(sale.id)).length).toBe(2);

    // Once any commission on the sale is released, the referrer and rates can never change (doc 08 §9.3).
    await expect(sales.correctSaleCommission(admin, sale.id, { reason: "Too late" })).rejects.toMatchObject({ code: "commission_released" });

    // Reversing the balance receipt drops the sale to Pending and holds the unpaid commission (doc 08 §13).
    await payments.adjustPayment(finance, balance.id, { kind: "reversal", amountCentavos: balance.amountCentavos, reason: "F6 test reversal" });
    const after = await records.loadSale(sale.id);
    expect(after!.status).toBe("pending");
    expect((await records.loadContract(contract.id))!.contract.vipNumber).toBe(vipNumber);
    const held = await records.loadCommissionsOfSale(sale.id);
    expect(held.length).toBe(2);
    expect(held.every((item) => item.status === "on_hold")).toBe(true);

    // A replacement receipt reconfirms the sale and restores the held commission (doc 08 §13).
    const replacement = await payAndVerify(contract.id, { purpose: "installment", amountCentavos: balance.amountCentavos, paidDate: todayISO, tag: "repl" });
    void replacement;
    const restored = await records.loadCommissionsOfSale(sale.id);
    expect(restored.some((item) => item.status === "released")).toBe(true);
  }, 120_000);

  it("records and clears an IST contract start date, and the allowance assembly splits the month by it", async () => {
    if (!referrerMemberId) await setupFixtures();
    const month = manilaToday().slice(0, 7);
    await commissions.setContractStartDate(admin, referrerMemberId, `${month}-01`);
    // Read the member itself: the rate directory lists accredited sellers only, and this test member has no accreditation.
    expect((await records.loadMembersFull()).find((member) => member.id === referrerMemberId)?.contractStartDate).toBe(`${month}-01`);
    // Started on the 1st: the Qualifying Period is the whole month and nothing is left for the Extended Period.
    const split = (await commissions.assembleAllowanceInputs(admin, month)).leaders.find((row) => row.memberId === referrerMemberId)!;
    expect(split.contractStartDate).toBe(`${month}-01`);
    expect(split.qualifying.days).toBeGreaterThan(0);
    await commissions.setContractStartDate(admin, referrerMemberId, null);
    const cleared = (await commissions.assembleAllowanceInputs(admin, month)).leaders.find((row) => row.memberId === referrerMemberId)!;
    expect(cleared.contractStartDate).toBeNull();
    expect(cleared.qualifying.days).toBe(0);
    expect(cleared.extended.days).toBeGreaterThan(0);
    await expect(commissions.setContractStartDate(finance, referrerMemberId, `${month}-01`)).rejects.toThrow();
  }, 60_000);

  it("records an IST addendum signing date and saves an allowance review with workbook figures", async () => {
    if (!referrerMemberId) await setupFixtures();
    await commissions.setClawbackAddendum(admin, referrerMemberId, `${manilaToday().slice(0, 7)}-01`);
    expect((await records.loadMembersFull()).find((member) => member.id === referrerMemberId)?.clawbackAddendumSignedDate).toBe(`${manilaToday().slice(0, 7)}-01`);
    const review = await commissions.saveAllowanceReview(finance, {
      month: manilaToday().slice(0, 7), memberId: referrerMemberId,
      qualifying: { days: 15, teamTcpCentavos: 2_500_000, collectionsCentavos: 1_200_000, assumedCreditCentavos: 0 },
      extended: { days: 15, teamTcpCentavos: 2_500_000, collectionsCentavos: 1_200_000, assumedCreditCentavos: 0 },
      workbook: { baCentavos: 12_500, paCentavos: 12_500, pbCentavos: 18_000 },
    });
    expect(review.position).toBe("SM");
    expect(review.result.baCentavos).toBeGreaterThan(0);
    expect(review.workbook).toEqual({ baCentavos: 12_500, paCentavos: 12_500, pbCentavos: 18_000 });
    allowanceReviewId = review.id;
  }, 120_000);

  it("records a rescission or downgrade through one status action and claws back released commission", async () => {
    const fixtures = { schemeId: (await catalog.loadPaymentSchemes()).find((item) => item.label === `F6 Plan ${suffix}`)!.id, customerId: await freshCustomerId() };
    const { contract, sale } = await openContract(fixtures);
    const todayISO = manilaToday();
    const required = (await records.loadContract(contract.id))!.contract.requiredInitialCentavos ?? 1_000_000;
    await payAndVerify(contract.id, { purpose: "reservation", amountCentavos: 1_000_000, paidDate: todayISO, tag: "res3" });
    if (required > 1_000_000) {
      await payAndVerify(contract.id, { purpose: "installment", amountCentavos: required - 1_000_000, paidDate: todayISO, tag: "inst3" });
    }
    expect((await records.loadCommissionsOfSale(sale.id)).length).toBe(2);

    // Clawback Addendum §2(d): a contract can only be rescinded ninety days after booking.
    await expect(sales.changeSaleStatus(admin, sale.id, { status: "rescinded", reason: "Too early" }))
      .rejects.toMatchObject({ code: "rescission_early" });

    // Backdate the test sale's own booking date, then rescind: the Closed Deal is removed, a dated reversal is
    // recorded, and the unpaid released commission is held (doc 08 §14.1, OCT R32).
    const backdated = new Date(Date.parse(todayISO) - 100 * 86_400_000).toISOString().slice(0, 10);
    await db.dbWrite(`mutation($id: UUID!, $d: Date!) { sale_update(id: $id, data: { recordedDate: $d }) }`, { id: sale.id, d: backdated });
    const rescinded = await sales.changeSaleStatus(admin, sale.id, { status: "rescinded", reason: "Legal rescission after the ninety-day window." });
    expect(rescinded.status).toBe("rescinded");
    expect(rescinded.adjustments.some((item) => item.kind === "reversal")).toBe(true);
    const heldByRescission = await records.loadCommissionsOfSale(sale.id);
    expect(heldByRescission.every((item) => item.status === "on_hold" && item.holdTrigger === "rescission")).toBe(true);

    // Downgrade: the buyer revised to a lower purchasing amount; the repurchase is a new sale from zero (doc 08 §14.1).
    const second = await openContract({ schemeId: fixtures.schemeId, customerId: await freshCustomerId() });
    await payAndVerify(second.contract.id, { purpose: "reservation", amountCentavos: 1_000_000, paidDate: todayISO, tag: "res4" });
    if (required > 1_000_000) {
      await payAndVerify(second.contract.id, { purpose: "installment", amountCentavos: required - 1_000_000, paidDate: todayISO, tag: "inst4" });
    }
    expect((await records.loadCommissionsOfSale(second.sale.id)).length).toBe(2);
    // Two simultaneous requests must not double the reversal and clawback: exactly one succeeds, the other gets a 409.
    const attempts = await Promise.allSettled([
      sales.changeSaleStatus(admin, second.sale.id, { status: "downgraded", reason: "Buyer revised to a lower purchasing amount." }),
      sales.changeSaleStatus(admin, second.sale.id, { status: "downgraded", reason: "Buyer revised to a lower purchasing amount (repeat)." }),
    ]);
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    expect((attempts.find((attempt) => attempt.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ status: 409 });
    const downgraded = (await records.loadSale(second.sale.id))!;
    expect(downgraded.adjustments.filter((item) => item.kind === "reversal").length).toBeLessThanOrEqual(1);
    expect(downgraded.status).toBe("downgraded");
    const heldByDowngrade = await records.loadCommissionsOfSale(second.sale.id);
    expect(heldByDowngrade.every((item) => item.status === "on_hold" && item.holdTrigger === "downgrade")).toBe(true);
  }, 120_000);
});
