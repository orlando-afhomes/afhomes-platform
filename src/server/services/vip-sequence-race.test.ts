// @vitest-environment node
// VIP Number sequence reservation (doc 06 section 6.1): the database, not a read-then-write scan, keeps two
// contracts from taking the same monthly sequence, even when their tiers or payment codes differ.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const { SEED_ACCOUNTS } = await import("@/data/seed/dev-credentials");
const account = (identityId: string) => SEED_ACCOUNTS.find((row) => row.identityId === identityId)!;

describe.skipIf(!up)("VIP Number sequence reservation (emulators)", () => {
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
  let sellerMemberId = "";
  let referrerMemberId = "";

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

    for (const [name, designation] of [[`VIP Race Seller ${suffix}`, "OST"], [`VIP Race Referrer ${suffix}`, "SM"]] as const) {
      await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, { d: { displayName: name, designation, branchId: "branch-a", status: "active" } });
    }
    const members = await records.loadMembersFull();
    sellerMemberId = members.find((member) => member.displayName === `VIP Race Seller ${suffix}`)!.id;
    referrerMemberId = members.find((member) => member.displayName === `VIP Race Referrer ${suffix}`)!.id;
    memberIds.push(sellerMemberId, referrerMemberId);
    for (const [memberId, role, rateBp] of [[sellerMemberId, "DSC", 500], [referrerMemberId, "DRI", 200]] as const) {
      await db.dbWrite(`mutation($d: CommissionRateSetting_Data!) { commissionRateSetting_insert(data: $d) }`, { d: { memberId, product: "VIP", role, rateBp, standardRateBp: rateBp } });
    }
  }, 60_000);

  afterAll(async () => {
    for (const saleId of saleIds) {
      const rows = await db.dbRead<{ commissions: Array<{ id: string }> }>(`query($s: UUID!) { commissions(where: { sale: { id: { eq: $s } } }) { id } }`, { s: saleId }).catch(() => ({ commissions: [] }));
      await db.dbWrite(`mutation($s: UUID!) { commissionClawback_deleteMany(where: { sale: { id: { eq: $s } } }) }`, { s: saleId }).catch(() => undefined);
      for (const { id } of rows.commissions) await db.dbWrite(`mutation($id: UUID!) { commission_delete(id: $id) }`, { id }).catch(() => undefined);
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
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id, displayName: `VIP Race Customer ${id}`, status: "approved" } });
    return id;
  }

  /** An approved sale with a signed agreement, waiting only for its first scheduled payment. */
  async function readyContract(productCode: string, schemeId: string) {
    const contract = await contracts.prepareContract(clerk, { customerId: await freshCustomerId(), schemeId, productCode, classification: "S", customerAccepted: true, sellerMemberId });
    contractIds.push(contract.id);
    const submitted = await contracts.submitContract(clerk, contract.id);
    saleIds.push(submitted.sale!.id);
    await sales.approveSale(admin, submitted.sale!.id);
    await sales.correctSaleCommission(admin, submitted.sale!.id, { referrerMemberId, reason: "VIP race test referral" });
    await contracts.recordSignedAgreement(admin, contract.id);
    return contract;
  }

  /** Frees the customers of a finished test case: the fixtures hold only a few approved customers without a contract. */
  async function discard(...ids: string[]) {
    for (const id of ids) {
      const sale = await records.loadSaleForContract(id);
      if (sale) {
        await db.dbWrite(`mutation($s: UUID!) { sale_delete(id: $s) }`, { s: sale.sale.id }).catch(() => undefined);
        saleIds.splice(saleIds.indexOf(sale.sale.id), 1);
      }
      await db.dbWrite(`mutation($id: UUID!) { contract_delete(id: $id) }`, { id }).catch(() => undefined);
      contractIds.splice(contractIds.indexOf(id), 1);
    }
  }

  const submitReceipt = async (contractId: string, purpose: string, amountCentavos: number, tag: string) =>
    (await payments.submitPayment(clerk, {
      contractId, purpose: purpose as never, amountCentavos, method: "Cash", paidDate: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }),
      referenceNo: `VIPRACE-${suffix}-${tag}-${Math.floor(Math.random() * 1_000_000)}`,
    })).id;

  /** Submits every receipt the first scheduled payment needs. The last one is returned unverified; the earlier ones are verified now. */
  async function prepareLastReceipt(contractId: string, tag: string): Promise<string> {
    const required = (await records.loadContract(contractId))!.contract.requiredInitialCentavos ?? 1_000_000;
    const steps = [{ purpose: "reservation", amount: 1_000_000 }, ...(required > 1_000_000 ? [{ purpose: "installment", amount: required - 1_000_000 }] : [])];
    let last = "";
    for (const [index, step] of steps.entries()) {
      if (last) await payments.verifyPayment(finance, last);
      last = await submitReceipt(contractId, step.purpose, step.amount, `${tag}${index}`);
    }
    return last;
  }

  it("refuses a second contract in the same month and sequence even when its number differs", async () => {
    const [first, second] = [await readyContract("B1", "scheme-spot-cash"), await readyContract("S1", "scheme-installment-4m")];
    const reserve = (id: string, number: string, sequence: number) =>
      db.dbWrite(`mutation($id: UUID!, $n: String!, $s: Int!) { contract_updateMany(where: { id: { eq: $id } }, data: { vipNumber: $n, vipMonth: "9901", vipSequence: $s }) }`, { id, n: number, s: sequence });

    await reserve(first.id, "990100007B1C01S", 7);
    // Different tier and payment code, so the full number is unique: only the month and sequence collide.
    const error = await reserve(second.id, "990100007S1T04S", 7).then(() => null, (cause) => cause);
    expect(error).not.toBeNull();
    expect(commissions.isVipNumberTaken(error)).toBe(true);
    // The next sequence in the same month is free, and the same sequence in another month is free.
    await expect(reserve(second.id, "990100008S1T04S", 8)).resolves.toBeDefined();
    await expect(db.dbWrite(`mutation($id: UUID!) { contract_updateMany(where: { id: { eq: $id } }, data: { vipNumber: "990200007S1T04S", vipMonth: "9902", vipSequence: 7 }) }`, { id: second.id })).resolves.toBeDefined();
    await discard(first.id, second.id);
  }, 120_000);

  it("gives two contracts with different tiers and payment codes different sequences when they issue at the same time", async () => {
    const [bronze, silver] = [await readyContract("B1", "scheme-spot-cash"), await readyContract("S1", "scheme-installment-4m")];
    const [lastBronze, lastSilver] = [await prepareLastReceipt(bronze.id, "b"), await prepareLastReceipt(silver.id, "s")];

    // Both approvals start together, so both scan the month's numbers before either one has written its own.
    const outcomes = await Promise.allSettled([payments.verifyPayment(finance, lastBronze), payments.verifyPayment(finance, lastSilver)]);
    expect(outcomes.map((item) => item.status)).toEqual(["fulfilled", "fulfilled"]);

    const issued = await Promise.all([bronze, silver].map(async (contract) => (await records.loadContract(contract.id))!.contract));
    const numbers = issued.map((contract) => contract.vipNumber!);
    expect(numbers.every((number) => number?.length === 17)).toBe(true);
    expect(numbers[0].endsWith("B1C01S")).toBe(true);
    expect(numbers[1].endsWith("S1T04S")).toBe(true);
    const sequences = numbers.map((number) => Number(number.slice(6, 11)));
    expect(new Set(sequences).size).toBe(2);
    expect(numbers[0].slice(0, 4)).toBe(numbers[1].slice(0, 4));

    // The database holds the reservation next to each number.
    const stored = await db.dbRead<{ contracts: Array<{ vipNumber: string; vipMonth: string; vipSequence: number }> }>(
      `query($ids: [UUID!]) { contracts(where: { id: { in: $ids } }) { vipNumber vipMonth vipSequence } }`, { ids: [bronze.id, silver.id] });
    for (const row of stored.contracts) {
      expect(row.vipMonth).toBe(row.vipNumber.slice(0, 4));
      expect(row.vipSequence).toBe(Number(row.vipNumber.slice(6, 11)));
    }
    const reservations = await db.dbRead<{ issuedNumberReservations: Array<{ number: string; month: string; sequence: number }> }>(
      `query($numbers: [String!]) { issuedNumberReservations(where: { numberType: { eq: "VIP" }, number: { in: $numbers } }) { number month sequence } }`,
      { numbers },
    );
    expect(reservations.issuedNumberReservations).toHaveLength(2);
    expect(reservations.issuedNumberReservations.map((row) => row.number)).toEqual(expect.arrayContaining(numbers));
  }, 180_000);
});
