// @vitest-environment node
// Closing a month while receipts are being approved (doc 07 and 13): every receipt counted in the closed month must
// be inside its frozen totals, and a receipt that loses the race counts in the first open month instead.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const { SEED_ACCOUNTS } = await import("@/data/seed/dev-credentials");
const account = (identityId: string) => SEED_ACCOUNTS.find((row) => row.identityId === identityId)!;

// The test claims three old months that hold no receipts, no lock row and no closed-month row before it starts, so the
// frozen totals hold only its own receipts and everything it finds in those months afterwards is its own to delete.
const CANDIDATE_MONTHS = Array.from({ length: 12 }, (_, index) => `2025-${String(index + 1).padStart(2, "0")}`);

describe.skipIf(!up)("month close against receipt approval (emulators)", () => {
  let contracts: typeof import("@/server/services/contracts");
  let sales: typeof import("@/server/services/sales");
  let payments: typeof import("@/server/services/payments");
  let db: typeof import("@/server/db");
  let admin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let clerk: typeof admin;
  let finance: typeof admin;

  const suffix = Date.now();
  const contractIds: string[] = [];
  const saleIds: string[] = [];
  const memberIds: string[] = [];
  let sellerMemberId = "";
  let months: string[] = [];

  async function claimEmptyMonths(count: number): Promise<string[]> {
    const claimed: string[] = [];
    for (const month of CANDIDATE_MONTHS) {
      const [year, number] = month.split("-").map(Number);
      const next = number === 12 ? `${year + 1}-01-01` : `${year}-${String(number + 1).padStart(2, "0")}-01`;
      const found = await db.dbRead<{ closedMonths: unknown[]; monthLocks: unknown[]; payments: unknown[] }>(
        `query($m: String!, $f: Date!, $t: Date!) { closedMonths(where: { month: { eq: $m } }) { month } monthLocks(where: { month: { eq: $m } }) { month } payments(where: { _or: [{ countedDate: { ge: $f, lt: $t } }, { paidDate: { ge: $f, lt: $t } }] }, limit: 1) { id } }`,
        { m: month, f: `${month}-01`, t: next });
      if (!found.closedMonths.length && !found.monthLocks.length && !found.payments.length) claimed.push(month);
      if (claimed.length === count) return claimed;
    }
    throw new Error("The test database has no empty months left for this test. Restart the disposable test emulators.");
  }

  beforeAll(async () => {
    contracts = await import("@/server/services/contracts");
    sales = await import("@/server/services/sales");
    payments = await import("@/server/services/payments");
    db = await import("@/server/db");
    const auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    const cookie = async (identityId: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(identityId).email, account(identityId).password)))!;
    admin = await cookie("dev-admin");
    clerk = await cookie("dev-clerk");
    finance = await cookie("dev-finance");
    await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, { d: { displayName: `Close Race Seller ${suffix}`, designation: "OST", branchId: "branch-a", status: "active" } });
    const rows = await db.dbRead<{ members: Array<{ id: string }> }>(`query($n: String!) { members(where: { displayName: { eq: $n } }) { id } }`, { n: `Close Race Seller ${suffix}` });
    sellerMemberId = rows.members[0].id;
    memberIds.push(sellerMemberId);
    months = await claimEmptyMonths(3);
  }, 60_000);

  afterAll(async () => {
    // Only the claimed months: each was empty before this test started, so whatever is there now was created by it.
    for (const month of months) {
      await db.dbWrite(`mutation($m: String!) { closedMonth_deleteMany(where: { month: { eq: $m } }) }`, { m: month }).catch(() => undefined);
      await db.dbWrite(`mutation($m: String!) { monthLock_deleteMany(where: { month: { eq: $m } }) }`, { m: month }).catch(() => undefined);
    }
    for (const contractId of contractIds) await db.dbWrite(`mutation($c: UUID!) { payment_deleteMany(where: { contract: { id: { eq: $c } } }) }`, { c: contractId }).catch(() => undefined);
    for (const saleId of saleIds) await db.dbWrite(`mutation($id: UUID!) { sale_delete(id: $id) }`, { id: saleId }).catch(() => undefined);
    for (const contractId of contractIds) await db.dbWrite(`mutation($id: UUID!) { contract_delete(id: $id) }`, { id: contractId }).catch(() => undefined);
    for (const memberId of memberIds) await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: memberId }).catch(() => undefined);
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
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id, displayName: `Month Close Customer ${id}`, status: "approved" } });
    return id;
  }

  async function approvedContract() {
    const contract = await contracts.prepareContract(clerk, { customerId: await freshCustomerId(), schemeId: "scheme-spot-cash", productCode: "B1", classification: "S", customerAccepted: true, sellerMemberId });
    contractIds.push(contract.id);
    const submitted = await contracts.submitContract(clerk, contract.id);
    saleIds.push(submitted.sale!.id);
    await sales.approveSale(admin, submitted.sale!.id);
    return contract.id;
  }

  it("keeps every receipt counted in a closing month inside the frozen totals", async () => {
    const owners = [await approvedContract(), await approvedContract(), await approvedContract()];
    let tag = 0;
    const allReceiptIds: string[] = [];
    for (const month of months) {
      // One small receipt per contract, all dated in the month that is about to close.
      const receiptIds: string[] = [];
      for (const contractId of owners) {
        tag += 1;
        const receipt = await payments.submitPayment(clerk, {
          contractId, purpose: tag <= owners.length ? ("reservation" as never) : ("installment" as never), amountCentavos: tag <= owners.length ? 1_000_000 : 100_000 + tag,
          method: "Cash", paidDate: `${month}-15`, referenceNo: `CLOSERACE-${suffix}-${tag}`,
        });
        receiptIds.push(receipt.id);
        allReceiptIds.push(receipt.id);
      }
      const outcomes = await Promise.allSettled([payments.closeMonth(admin, month), ...receiptIds.map((id) => payments.verifyPayment(finance, id))]);
      expect(outcomes.map((item) => item.status), JSON.stringify(outcomes.filter((item) => item.status === "rejected"))).toEqual(outcomes.map(() => "fulfilled"));

      const stored = await db.dbRead<{ payments: Array<{ countedDate: string | null; paidDate: string; amountCentavos: string }> }>(
        `query($ids: [UUID!]) { payments(where: { id: { in: $ids } }) { countedDate paidDate amountCentavos } }`, { ids: allReceiptIds });
      // Receipts that lost an earlier race were counted in the first open month, which is this one.
      const inClosedMonth = stored.payments.filter((row) => String(row.countedDate ?? row.paidDate).startsWith(month)).reduce((sum, row) => sum + Number(row.amountCentavos), 0);
      const snapshot = (await payments.listClosedMonths(finance)).find((item) => item.month === month)!;
      expect(snapshot, "the month closed").toBeDefined();
      // Frozen totals equal the receipts counted in the month: none counted there is missing from them.
      const detail = JSON.stringify({ month, snapshotGross: snapshot.grossCollectionsCentavos, inClosedMonth, receipts: stored.payments.map((row) => `${row.paidDate}>${row.countedDate}`) });
      expect(snapshot.grossCollectionsCentavos, detail).toBe(inClosedMonth);
    }
  }, 300_000);
});
