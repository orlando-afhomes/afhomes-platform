// @vitest-environment node
// Payout confirmation and month close (doc 08 section 11 and 12): a payout counts in the month it was disbursed unless
// that month has closed, in which case it counts in the first open month. Both orders must give correct frozen totals:
//   payout first  -> the closed month's totals include it;
//   close first   -> the payout counts in the next open month and the closed totals do not include it;
//   at the same moment -> whichever way it lands, the closed totals and the payout's counted month agree.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const { SEED_ACCOUNTS } = await import("@/data/seed/dev-credentials");
const account = (identityId: string) => SEED_ACCOUNTS.find((row) => row.identityId === identityId)!;

// The test claims four old months that hold no receipts, lock rows, closed-month rows or payout lists before it starts:
// one release month and three payout months. Everything it finds in them afterwards is its own to delete.
const CANDIDATE_MONTHS = Array.from({ length: 12 }, (_, index) => `2025-${String(index + 1).padStart(2, "0")}`);

describe.skipIf(!up)("payout confirmation against month close (emulators)", () => {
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
  const contractIds: string[] = [];
  const saleIds: string[] = [];
  const memberIds: string[] = [];
  const payoutListIds: string[] = [];
  let sellerMemberId = "";
  let months: string[] = [];

  async function claimEmptyMonths(count: number): Promise<string[]> {
    const claimed: string[] = [];
    for (const month of CANDIDATE_MONTHS) {
      const [year, number] = month.split("-").map(Number);
      const next = number === 12 ? `${year + 1}-01-01` : `${year}-${String(number + 1).padStart(2, "0")}-01`;
      const found = await db.dbRead<{ closedMonths: unknown[]; monthLocks: unknown[]; payments: unknown[]; commissionPayoutLists: unknown[] }>(
        `query($m: String!, $f: Date!, $t: Date!) { closedMonths(where: { month: { eq: $m } }) { month } monthLocks(where: { month: { eq: $m } }) { month } commissionPayoutLists(where: { month: { eq: $m } }) { id } payments(where: { _or: [{ countedDate: { ge: $f, lt: $t } }, { paidDate: { ge: $f, lt: $t } }] }, limit: 1) { id } }`,
        { m: month, f: `${month}-01`, t: next });
      if (!found.closedMonths.length && !found.monthLocks.length && !found.payments.length && !found.commissionPayoutLists.length) claimed.push(month);
      if (claimed.length === count) return claimed;
    }
    throw new Error("The test database has no empty months left for this test. Restart the disposable test emulators.");
  }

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
    admin = await cookie("dev-admin");
    clerk = await cookie("dev-clerk");
    finance = await cookie("dev-finance");
    await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, { d: { displayName: `Payout Lock Seller ${suffix}`, designation: "OST", branchId: "branch-a", status: "active" } });
    const rows = await db.dbRead<{ members: Array<{ id: string }> }>(`query($n: String!) { members(where: { displayName: { eq: $n } }) { id } }`, { n: `Payout Lock Seller ${suffix}` });
    sellerMemberId = rows.members[0].id;
    memberIds.push(sellerMemberId);
    await db.dbWrite(`mutation($d: CommissionRateSetting_Data!) { commissionRateSetting_insert(data: $d) }`, { d: { memberId: sellerMemberId, product: "VIP", role: "DSC", rateBp: 500, standardRateBp: 500 } });
    months = await claimEmptyMonths(4);
  }, 60_000);

  afterAll(async () => {
    for (const saleId of saleIds) {
      await db.dbWrite(`mutation($s: UUID!) { commissionClawback_deleteMany(where: { sale: { id: { eq: $s } } }) }`, { s: saleId }).catch(() => undefined);
      await db.dbWrite(`mutation($s: UUID!) { commission_deleteMany(where: { sale: { id: { eq: $s } } }) }`, { s: saleId }).catch(() => undefined);
    }
    for (const id of payoutListIds) await db.dbWrite(`mutation($id: UUID!) { commissionPayoutList_delete(id: $id) }`, { id }).catch(() => undefined);
    // Only the claimed months: each was empty before this test started, so whatever is there now was created by it.
    for (const month of months) {
      await db.dbWrite(`mutation($m: String!) { closedMonth_deleteMany(where: { month: { eq: $m } }) }`, { m: month }).catch(() => undefined);
      await db.dbWrite(`mutation($m: String!) { monthLock_deleteMany(where: { month: { eq: $m } }) }`, { m: month }).catch(() => undefined);
    }
    for (const contractId of contractIds) await db.dbWrite(`mutation($c: UUID!) { payment_deleteMany(where: { contract: { id: { eq: $c } } }) }`, { c: contractId }).catch(() => undefined);
    for (const saleId of saleIds) await db.dbWrite(`mutation($id: UUID!) { sale_delete(id: $id) }`, { id: saleId }).catch(() => undefined);
    for (const contractId of contractIds) await db.dbWrite(`mutation($id: UUID!) { contract_delete(id: $id) }`, { id: contractId }).catch(() => undefined);
    for (const memberId of memberIds) {
      await db.dbWrite(`mutation($m: UUID!) { commissionRateSetting_deleteMany(where: { member: { id: { eq: $m } } }) }`, { m: memberId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: memberId }).catch(() => undefined);
    }
  }, 60_000);

  async function freshCustomerId(): Promise<string> {
    const [customerRows, usedRows] = await Promise.all([
      db.dbRead<{ customers: Array<{ id: string }> }>(`query { customers(where: { status: { eq: "approved" } }, limit: 100) { id } }`),
      db.dbRead<{ contracts: Array<{ customer: { id: string } | null }> }>(`query { contracts(limit: 1000) { customer { id } } }`),
    ]);
    const used = new Set(usedRows.contracts.map((row) => row.customer?.id));
    const free = customerRows.customers.find((row) => !used.has(row.id));
    if (free) return free.id;
    // The shared test database may have used every seeded customer; make one so the suite never depends on seed leftovers.
    const id = crypto.randomUUID();
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id, displayName: `Payout Lock Customer ${id}`, status: "approved" } });
    return id;
  }

  /** A confirmed sale whose seller commission was released in the release month, then waits on the payout list. */
  async function releasedSale(releaseMonth: string, tag: string) {
    const contract = await contracts.prepareContract(clerk, { customerId: await freshCustomerId(), schemeId: "scheme-spot-cash", productCode: "B1", classification: "S", customerAccepted: true, sellerMemberId });
    contractIds.push(contract.id);
    const submitted = await contracts.submitContract(clerk, contract.id);
    saleIds.push(submitted.sale!.id);
    await sales.approveSale(admin, submitted.sale!.id);
    await contracts.recordSignedAgreement(admin, contract.id);
    const loaded = (await records.loadContract(contract.id))!.contract;
    // Reservation first, then one receipt that takes the verified total past both the first scheduled payment and 40%.
    const target = Math.max(loaded.requiredInitialCentavos ?? 0, Math.ceil(Number(loaded.priceCentavos) * 0.4) + 1_000);
    for (const [index, step] of [{ purpose: "reservation", amount: 1_000_000 }, { purpose: "installment", amount: target - 1_000_000 }].entries()) {
      const receipt = await payments.submitPayment(clerk, {
        contractId: contract.id, purpose: step.purpose as never, amountCentavos: step.amount, method: "Cash", paidDate: `${releaseMonth}-15`,
        referenceNo: `PAYLOCK-${suffix}-${tag}-${index}`,
      });
      await payments.verifyPayment(finance, receipt.id);
    }
    const commission = (await records.loadCommissionsOfSale(submitted.sale!.id)).find((item) => item.role === "DSC")!;
    expect(commission, "the seller commission was released").toBeDefined();
    return commission.id;
  }

  /** The seller commissions this test created that were confirmed paid and counted in `month`. */
  async function paidIn(month: string, ids: string[]): Promise<number> {
    let total = 0;
    for (const id of ids) {
      const commission = (await records.loadCommission(id))!;
      const counted = commission.payout?.countedDate ?? commission.payout?.payoutDate;
      if (commission.payout?.confirmedAt && counted?.startsWith(month)) total += commission.amountCentavos;
    }
    return total;
  }

  it("counts a payout in the month it was paid, or in the first open month when that month has closed, in either order", async () => {
    const [release, monthA, monthB, monthC] = months;
    const ids = [await releasedSale(release, "a"), await releasedSale(release, "b"), await releasedSale(release, "c")];
    await payments.closeMonth(admin, release);
    const list = (await commissions.payoutLists(finance)).find((item) => item.month === release)!;
    payoutListIds.push(list.id);
    await commissions.approvePayoutList(finance, list.id);
    const [commissionA, commissionB, commissionC] = ids;
    for (const [id, month, tag] of [[commissionA, monthA, "a"], [commissionB, monthB, "b"], [commissionC, monthC, "c"]] as const) {
      await commissions.recordPayout(finance, id, { reference: `PAYLOCK-PAY-${suffix}-${tag}`, method: "Cash", payoutDate: `${month}-10`, evidenceFileName: "proof.pdf" });
    }
    const amount = (await records.loadCommission(commissionA))!.amountCentavos;
    expect(amount).toBeGreaterThan(0);

    // Order 1: the payout is confirmed first, so the month's frozen totals include it.
    await commissions.confirmPayout(finance, commissionA);
    expect((await records.loadCommission(commissionA))!.payout!.countedDate!.startsWith(monthA)).toBe(true);
    const closedA = await payments.closeMonth(admin, monthA);
    expect(closedA.paidCommissionCentavos).toBe(await paidIn(monthA, ids));
    expect(closedA.paidCommissionCentavos).toBe(amount);

    // Order 2: the month closes first, so the payout counts in the next open month and the frozen totals do not include it.
    const closedB = await payments.closeMonth(admin, monthB);
    expect(closedB.paidCommissionCentavos).toBe(0);
    await commissions.confirmPayout(finance, commissionB);
    const countedB = (await records.loadCommission(commissionB))!.payout!.countedDate!;
    expect(countedB.slice(0, 7)).not.toBe(monthB);
    expect(countedB > `${monthB}-31`).toBe(true);
    const closedMonthKeys = new Set((await payments.listClosedMonths(finance)).map((item) => item.month));
    expect(closedMonthKeys.has(countedB.slice(0, 7))).toBe(false);
    expect((await payments.listClosedMonths(finance)).find((item) => item.month === monthB)!.paidCommissionCentavos).toBe(0);

    // Order 3: the confirmation and the close start together; the frozen totals and the payout's counted month must agree.
    const outcomes = await Promise.allSettled([payments.closeMonth(admin, monthC), commissions.confirmPayout(finance, commissionC)]);
    expect(outcomes.map((item) => item.status), JSON.stringify(outcomes.filter((item) => item.status === "rejected"))).toEqual(["fulfilled", "fulfilled"]);
    const closedC = (await payments.listClosedMonths(finance)).find((item) => item.month === monthC)!;
    const detail = JSON.stringify({ monthC, frozenPaid: closedC.paidCommissionCentavos, countedIn: (await records.loadCommission(commissionC))!.payout!.countedDate });
    expect(closedC.paidCommissionCentavos, detail).toBe(await paidIn(monthC, ids));
  }, 300_000);
});
