// @vitest-environment node
// Early commission payout (owner decision 2026-12-08, doc 08 amendment): permission, one-step payment, payback offset, no double payment, list exclusion.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { manilaToday } from "@/shared/lib/dates";
import { centavosToInt64 } from "@/server/money";

configureEmulatorEnv();
const up = await emulatorsUp();
const { SEED_ACCOUNTS } = await import("@/data/seed/dev-credentials");
const account = (identityId: string) => SEED_ACCOUNTS.find((row) => row.identityId === identityId)!;

describe.skipIf(!up)("early commission payout (emulators)", () => {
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
  const productCode = "Z8";
  const createdContractIds: string[] = [];
  const createdSaleIds: string[] = [];
  const createdMemberIds: string[] = [];
  let createdProduct = false;
  let createdSchemeKey: string | null = null;
  let levelId: string | null = null;
  let sellerMemberId = "";
  let referrerMemberId = "";
  let closedMonthKey: string | null = null;
  const payoutListIds: string[] = [];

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
    superAdmin = await cookie("dev-super-admin");
    admin = await cookie("dev-admin");
    clerk = await cookie("dev-clerk");
    finance = await cookie("dev-finance");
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
    for (const contractId of createdContractIds) await db.dbWrite(`mutation($id: UUID!) { contract_delete(id: $id) }`, { id: contractId }).catch(() => undefined);
    for (const memberId of createdMemberIds) {
      await db.dbWrite(`mutation($m: UUID!) { commissionRateSetting_deleteMany(where: { member: { id: { eq: $m } } }) }`, { m: memberId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: memberId }).catch(() => undefined);
    }
    if (createdSchemeKey) await db.dbWrite(`mutation($k: String!) { paymentScheme_deleteMany(where: { key: { eq: $k } }) }`, { k: createdSchemeKey }).catch(() => undefined);
    if (createdProduct) await db.dbWrite(`mutation($c: String!) { product_deleteMany(where: { code: { eq: $c } }) }`, { c: productCode }).catch(() => undefined);
    if (levelId) await db.dbWrite(`mutation($k: String!) { tierLevel_deleteMany(where: { key: { eq: $k } }) }`, { k: levelId }).catch(() => undefined);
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
        d: { memberId, product: "VIP", role, rateBp, standardRateBp: rateBp },
      });
    }
    return { schemeId: scheme.id, customerId: await freshCustomerId() };
  }

  async function freshCustomerId(): Promise<string> {
    const [customerRows, usedRows] = await Promise.all([
      db.dbRead<{ customers: Array<{ id: string }> }>(`query { customers(where: { status: { eq: "approved" } }, limit: 100) { id } }`),
      db.dbRead<{ contracts: Array<{ customer: { id: string } | null }> }>(`query { contracts(limit: 1000) { customer { id } } }`),
    ]);
    const used = new Set(usedRows.contracts.map((row) => row.customer?.id));
    return customerRows.customers.find((row) => !used.has(row.id))!.id;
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

  /** Opens a contract and verifies the receipts that release both commissions (40%) in last month. */
  async function releasedSale() {
    const fixtures = await setupFixtures();
    const { contract, sale } = await openContract(fixtures);
    const [todayYear, todayMonth] = manilaToday().split("-").map(Number);
    const lastMonthKey = new Date(Date.UTC(todayYear, todayMonth - 2, 10)).toISOString().slice(0, 7);
    await contracts.recordSignedAgreement(admin, contract.id);
    const required = (await records.loadContract(contract.id))!.contract.requiredInitialCentavos ?? 1_000_000;
    await payAndVerify(contract.id, { purpose: "reservation", amountCentavos: 1_000_000, paidDate: `${lastMonthKey}-01`, tag: "res" });
    if (!(await records.loadContract(contract.id))!.contract.vipNumber && required > 1_000_000) {
      await payAndVerify(contract.id, { purpose: "installment", amountCentavos: required - 1_000_000, paidDate: `${lastMonthKey}-10`, tag: "inst" });
    }
    const released = await records.loadCommissionsOfSale(sale.id);
    return { sale, lastMonthKey, dsc: released.find((item) => item.role === "DSC")!, dri: released.find((item) => item.role === "DRI")! };
  }

  const early = (reference: string, extra: Record<string, unknown> = {}) => ({ reference, method: "Cash", payoutDate: manilaToday(), reason: "Seller needs the payout today", ...extra });

  it("pays a released commission at once, takes paybacks out first, refuses a second payment and keeps it off the payout list", async () => {
    const { sale, lastMonthKey, dsc, dri } = await releasedSale();
    expect(dsc.status).toBe("released");
    expect(dsc.amountCentavos).toBe(500_000);
    expect(dri.amountCentavos).toBe(200_000);

    // Permission: the Clerk does not hold it.
    await expect(commissions.payEarly(clerk, dri.id, early(`E-DENY-${suffix}`))).rejects.toMatchObject({ status: 403 });
    expect((await records.loadCommission(dri.id))!.status).toBe("released");

    // Validation: the reason and a method from the list are required.
    await expect(commissions.payEarly(finance, dri.id, early(`E-BAD-${suffix}`, { reason: "  " }))).rejects.toMatchObject({ status: 422 });
    await expect(commissions.payEarly(finance, dri.id, early(`E-BAD-${suffix}`, { method: "Barter" }))).rejects.toMatchObject({ status: 422 });

    // Payback math: the referrer (an SM) signed the addendum and owes PHP 500 raised after that date. PHP 2,000 - 500 = PHP 1,500 paid.
    await commissions.setClawbackAddendum(admin, referrerMemberId, `${lastMonthKey}-01`);
    await db.dbWrite(`mutation($d: CommissionClawback_Data!) { commissionClawback_insert(data: $d) }`, {
      d: { commissionId: dri.id, saleId: sale.id, recipientMemberId: referrerMemberId, trigger: "cancellation", raisedDate: `${lastMonthKey}-15`, amountCentavos: centavosToInt64(50_000), recoveries: [], writeOff: null },
    });
    const paid = await commissions.payEarly(finance, dri.id, early(`E-DRI-${suffix}`));
    expect(paid.paybackCentavos).toBe(50_000);
    expect(paid.commission.status).toBe("paid");
    const stored = (await records.loadCommission(dri.id))!;
    expect(stored.payout?.confirmedAt).toBeTruthy();
    expect(stored.amountCentavos - paid.paybackCentavos).toBe(150_000);
    const owed = (await records.loadCommissionClawbacks()).find((item) => item.recipientMemberId === referrerMemberId)!;
    expect(owed.recoveries).toHaveLength(1);
    expect(owed.recoveries[0]).toMatchObject({ amountCentavos: 50_000, reference: `EARLY-PAYOUT-OFFSET:${dri.id}:${owed.id}` });

    // No double payment.
    await expect(commissions.payEarly(finance, dri.id, early(`E-DUP-${suffix}`))).rejects.toMatchObject({ code: "payout_recorded" });

    // The paid commission stays off the month-end list; the other one is on it. Once approved it cannot be paid early.
    await payments.closeMonth(admin, lastMonthKey);
    closedMonthKey = lastMonthKey;
    const list = (await commissions.payoutLists(finance)).find((item) => item.month === lastMonthKey)!;
    payoutListIds.push(list.id);
    expect(list.entries.map((entry) => entry.commissionId)).toEqual([dsc.id]);
    await commissions.approvePayoutList(finance, list.id);
    await expect(commissions.payEarly(finance, dsc.id, early(`E-APP-${suffix}`))).rejects.toMatchObject({ code: "not_released" });
    expect((await records.loadCommission(dsc.id))!.status).toBe("approved");
  }, 180_000);
});
