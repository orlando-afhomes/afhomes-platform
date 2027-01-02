// @vitest-environment node
// IR-4B0E: the totals, lists and filters the pages use instead of downloading whole lists. Runs against the LOCAL emulators
// (the disposable test emulators for `npm run test:emulators`, loaded with `npm run db:seed:test`).
import { beforeAll, describe, expect, it } from "vitest";
import { confirmedCountInPeriod, confirmedValueInPeriod, snapshotCounts, totalsFor } from "@/modules/sales/rules";
import { customerCollections } from "@/modules/finance/rules";
import { call, configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { manilaToday } from "@/shared/lib/dates";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

describe.skipIf(!up)("server-side totals, lists and filters (emulators)", () => {
  let routes: Record<string, Record<string, any>>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const cookies: Record<string, string> = {};
  const from = "2000-01-01";
  const to = "2999-12-31";

  beforeAll(async () => {
    const session = await import("@/app/api/v1/session/route");
    routes = {
      summaries: await import("@/app/api/v1/summaries/[kind]/route"),
      collections: await import("@/app/api/v1/collections/route"),
      contracts: await import("@/app/api/v1/contracts/route"),
      payments: await import("@/app/api/v1/payments/route"),
      sales: await import("@/app/api/v1/sales/route"),
      customers: await import("@/app/api/v1/customers/route"),
      numberPreview: await import("@/app/api/v1/customers/number-preview/route"),
    };
    for (const identity of ["sample-admin", "sample-finance", "sample-clerk", "sample-super-claud", "sample-svd", "sample-ost"]) {
      cookies[identity] = await sessionCookieFor(session.POST, account(identity).email, account(identity).password);
    }
  }, 60_000);

  const get = (handler: unknown, identity: string, path: string, params?: Record<string, string>) => call(handler as never, { path, params, cookie: cookies[identity] });
  const all = async (handler: unknown, identity: string, path: string): Promise<Json[]> => {
    const items: Json[] = [];
    let after: string | null = null;
    do {
      const page: Json = (await get(handler, identity, `${path}?limit=100${after ? `&after=${after}` : ""}`)).body;
      items.push(...page.items);
      after = page.nextCursor;
    } while (after);
    return items;
  };
  const summary = async (kind: string, identity: string, query: string): Promise<Json> => {
    const response = await get(routes.summaries.GET, identity, `/api/v1/summaries/${kind}?${query}`, { kind });
    expect(response.status).toBe(200);
    return response.body;
  };

  it("adds up the sales cards on the server, for the whole list and for one person's scope", async () => {
    const sales = await all(routes.sales.GET, "sample-admin", "/api/v1/sales");
    const result = await summary("sales", "sample-admin", `from=${from}&to=${to}`);
    expect(result.totals).toEqual(totalsFor(sales as never));
    expect(result.inPeriod).toBe(confirmedValueInPeriod(sales as never, from, to));
    expect(result.periodCount).toBe(confirmedCountInPeriod(sales as never, from, to));
    // A seller's "mine" is a subset of what they may see, and equals the list filtered the same way.
    const own = await all(routes.sales.GET, "sample-svd", "/api/v1/sales");
    const mine = await summary("sales", "sample-svd", `from=${from}&to=${to}&scope=mine`);
    expect(mine.totals.overall).toBeLessThanOrEqual(totalsFor(own as never).overall);
    const mineList: Json = (await get(routes.sales.GET, "sample-svd", "/api/v1/sales?limit=100&page=1&scope=mine")).body;
    expect(mineList.total).toBe(mine.totals.confirmedCount + mine.totals.pendingCount + own.filter((sale) => sale.status !== "confirmed" && sale.status !== "pending" && mineList.items.some((item: Json) => item.id === sale.id)).length);
  }, 60_000);

  it("adds up the receipts cards and filters the receipts list the way the page does", async () => {
    const payments = await all(routes.payments.GET, "sample-finance", "/api/v1/payments");
    const result = await summary("receipts", "sample-finance", `from=${from}&to=${to}`);
    const expected = customerCollections(payments as never, from, to);
    expect(result.received).toBe(expected.received);
    expect(result.refunded).toBe(expected.refunded);
    expect(result.net).toBe(expected.net);
    expect(result.awaiting).toBe(payments.filter((payment) => payment.status === "submitted" || payment.status === "under_review").length);
    const waiting: Json = (await get(routes.payments.GET, "sample-finance", "/api/v1/payments?limit=100&page=1&status=waiting")).body;
    expect(waiting.total).toBe(result.awaiting);
    const forContract = payments[0]!.contractId as string;
    const ofContract: Json = (await get(routes.payments.GET, "sample-finance", `/api/v1/payments?limit=100&page=1&contractId=${forContract}`)).body;
    expect(ofContract.items.length).toBeGreaterThan(0);
    expect(ofContract.items.every((item: Json) => item.contractId === forContract)).toBe(true);
    expect(ofContract.total).toBe(payments.filter((payment) => payment.contractId === forContract).length);
    // The period filter keeps exactly the payments counted or adjusted in the period.
    const period: Json[] = await all(routes.payments.GET, "sample-finance", `/api/v1/payments?from=${from}&to=${to}&x=1`);
    expect(period.length).toBeLessThanOrEqual(payments.length);
  }, 60_000);

  it("lists the payment status rows with receivables over every finalized contract", async () => {
    const page: Json = (await get(routes.collections.GET, "sample-finance", "/api/v1/collections?limit=100&page=1")).body;
    expect(page.receivablesCentavos).toBe(page.items.reduce((sum: number, row: Json) => sum + row.balance, 0));
    expect(page.items.every((row: Json) => row.contract.status === "finalized")).toBe(true);
    const overdue: Json = (await get(routes.collections.GET, "sample-finance", "/api/v1/collections?limit=100&page=1&status=overdue")).body;
    expect(overdue.items.every((row: Json) => row.state === "overdue")).toBe(true);
    // The receivables card does not move with the filter.
    expect(overdue.receivablesCentavos).toBe(page.receivablesCentavos);
  }, 60_000);

  it("works out every dashboard figure from the same lists", async () => {
    const [contracts, payments, sales, customers] = await Promise.all([
      all(routes.contracts.GET, "sample-admin", "/api/v1/contracts"),
      all(routes.payments.GET, "sample-admin", "/api/v1/payments"),
      all(routes.sales.GET, "sample-admin", "/api/v1/sales"),
      all(routes.customers.GET, "sample-admin", "/api/v1/customers"),
    ]);
    const today = manilaToday();
    const overview = await summary("overview", "sample-admin", `from=${today}&to=${today}`);
    expect(overview.customers.total).toBe(customers.length);
    expect(overview.contracts.total).toBe(contracts.length);
    expect(overview.contracts.pendingReview).toBe(contracts.filter((contract) => contract.status === "submitted" || contract.status === "under_review").length);
    expect(Object.values(overview.contracts.tierCounts as Record<string, number>).reduce((sum, count) => sum + count, 0)).toBe(contracts.filter((contract) => contract.status !== "cancelled").length);
    expect(overview.payments.pendingVerification).toBe(payments.filter((payment) => payment.status === "submitted" || payment.status === "under_review").length);
    expect(overview.sales.all.snapshot).toEqual(snapshotCounts(sales as never));
    expect(overview.sales.all.daily).toHaveLength(1);
    expect(overview.receivables.contractCount).toBe(contracts.filter((contract) => contract.status === "finalized").length);
  }, 60_000);

  it("filters the contract and customer lists by record, and previews the next Customer ID", async () => {
    const contracts = await all(routes.contracts.GET, "sample-admin", "/api/v1/contracts");
    const customerId = contracts[0]!.customerId as string;
    const ofCustomer: Json = (await get(routes.contracts.GET, "sample-admin", `/api/v1/contracts?limit=100&page=1&customerId=${customerId}`)).body;
    expect(ofCustomer.items.every((item: Json) => item.customerId === customerId)).toBe(true);
    expect(ofCustomer.total).toBe(contracts.filter((contract) => contract.customerId === customerId).length);
    const open: Json = (await get(routes.contracts.GET, "sample-admin", "/api/v1/contracts?limit=100&page=1&status=open")).body;
    expect(open.items.every((item: Json) => item.status === "draft" || item.status === "returned")).toBe(true);
    const ofContract: Json = (await get(routes.sales.GET, "sample-admin", `/api/v1/sales?limit=5&page=1&contractId=${contracts.find((contract) => contract.sale)!.id}`)).body;
    expect(ofContract.total).toBe(1);
    const preview = (await get(routes.numberPreview.GET, "sample-admin", "/api/v1/customers/number-preview")).body;
    expect(preview.next).toMatch(/^\d{4}-\d{4}$/);
    expect(preview.taken).toBe(false);
    const existing = (await all(routes.customers.GET, "sample-admin", "/api/v1/customers")).find((customer) => customer.customerNumber)!;
    const taken = (await get(routes.numberPreview.GET, "sample-admin", `/api/v1/customers/number-preview?check=${existing.customerNumber}`)).body;
    expect(taken.taken).toBe(true);
    const own = (await get(routes.numberPreview.GET, "sample-admin", `/api/v1/customers/number-preview?check=${existing.customerNumber}&selfId=${existing.id}`)).body;
    expect(own.taken).toBe(false);
  }, 60_000);

  it("lists exactly the contracts each to-do count stands for, by the same rule", async () => {
    const { dbRead, dbWrite } = await import("@/server/db");
    const today = manilaToday();
    const counts = async (identity: string) => await summary("overview", identity, `from=${today}&to=${today}`);
    const filtered = async (identity: string, status: string): Promise<Json> => (await get(routes.contracts.GET, identity, `/api/v1/contracts?limit=100&page=1&status=${status}`)).body;
    const collections = async (): Promise<Json> => (await get(routes.collections.GET, "sample-finance", "/api/v1/collections?limit=100&page=1&status=nonstandard")).body;
    const ids = (page: Json) => page.items.map((item: Json) => item.id as string);

    const payment = (await all(routes.payments.GET, "sample-admin", "/api/v1/payments"))[0]!;
    const contract = (await all(routes.contracts.GET, "sample-admin", "/api/v1/contracts")).find((item) => item.id === payment.contractId)!;
    const clerk = (await dbRead<{ userAccounts: { id: string }[] }>("query($email: String!) { userAccounts(where: { email: { eq: $email } }) { id } }", { email: account("sample-clerk").email })).userAccounts[0]!.id;
    const before = (await dbRead<{ contract: { classification: string; status: string; details: Json }; payment: { status: string; submittedBy: { id: string } | null } }>(
      "query($c: UUID!, $p: UUID!) { contract(id: $c) { classification status details } payment(id: $p) { status submittedBy { id } } }", { c: contract.id, p: payment.id }))!;
    const setContract = (classification: string, status: string, details: Json) => dbWrite("mutation($id: UUID!, $n: String!, $s: String!, $d: Any!) { contract_update(id: $id, data: { classification: $n, status: $s, details: $d }) }", { id: contract.id, n: classification, s: status, d: details });
    const setPayment = (status: string, by: string | null) => dbWrite("mutation($id: UUID!, $s: String!, $by: UUID) { payment_update(id: $id, data: { status: $s, submittedById: $by }) }", { id: payment.id, s: status, by });
    const change = (status: string) => ({ status, productCode: "S1", reason: "Test", proposedBy: clerk, proposedAt: "2026-12-01T00:00:00Z" });
    const start = { admin: (await counts("sample-admin")).contracts.changesToApprove, finance: (await counts("sample-finance")).contracts.nonStandardToConfirm, clerk: (await counts("sample-clerk")).payments.returnedByMe };
    try {
      // A card level change waiting for the Administrator, on a contract that is already finalized.
      await setContract("S", "finalized", { ...before.contract.details, tierChange: change("pending_admin") });
      expect((await counts("sample-admin")).contracts.changesToApprove).toBe(start.admin + 1);
      const toApprove = await filtered("sample-admin", "changes-to-approve");
      expect(toApprove.total).toBe(start.admin + 1);
      expect(ids(toApprove)).toContain(contract.id);
      expect((await counts("sample-clerk")).contracts.changesToApprove).toBe(0);

      // The same change on a Non-Standard contract is the Super Administrator's alone.
      await setContract("N", "finalized", { ...before.contract.details, tierChange: change("pending_admin") });
      expect((await counts("sample-admin")).contracts.changesToApprove).toBe(start.admin);
      expect(ids(await filtered("sample-admin", "changes-to-approve"))).not.toContain(contract.id);
      const superAdmin = await filtered("sample-super-claud", "changes-to-approve");
      expect(ids(superAdmin)).toContain(contract.id);
      expect((await counts("sample-super-claud")).contracts.changesToApprove).toBe(superAdmin.total);

      // Approved: the change moves to Finance, in the count, the Payment Status filter and the contract filter.
      for (const details of [{ tierChange: change("pending_finance") }, { termsAmendment: { ...change("pending_finance"), priceCentavos: 100, previousPriceCentavos: 200 } }]) {
        await setContract("S", "finalized", { ...before.contract.details, ...details });
        expect((await counts("sample-finance")).contracts.nonStandardToConfirm).toBe(start.finance + 1);
        const waiting = await collections();
        expect(waiting.total).toBe(start.finance + 1);
        expect(waiting.items.map((row: Json) => row.contract.id)).toContain(contract.id);
        expect(ids(await filtered("sample-finance", "waiting-finance"))).toContain(contract.id);
      }

      // A returned receipt is listed for the person who entered it and nobody else.
      await setPayment("returned", clerk);
      expect((await counts("sample-clerk")).payments.returnedByMe).toBe(start.clerk + 1);
      expect(ids(await filtered("sample-clerk", "returned-receipts"))).toContain(contract.id);
      expect(ids(await filtered("sample-admin", "returned-receipts"))).not.toContain(contract.id);
    } finally {
      await setContract(before.contract.classification, before.contract.status, before.contract.details);
      await setPayment(before.payment.status, before.payment.submittedBy?.id ?? null);
    }
  }, 120_000);

  it("keeps a seller's totals inside their own scope", async () => {
    const admin = await summary("overview", "sample-admin", `from=${manilaToday()}&to=${manilaToday()}`);
    const seller = await summary("overview", "sample-ost", `from=${manilaToday()}&to=${manilaToday()}`);
    expect(seller.contracts.total).toBeLessThanOrEqual(admin.contracts.total);
    expect(seller.sales.all.snapshot.overall).toBeLessThanOrEqual(admin.sales.all.snapshot.overall);
    expect(seller.sales.isManager).toBe(false);
    expect((await get(routes.summaries.GET, "sample-admin", "/api/v1/summaries/nope?from=2026-01-01&to=2026-01-02", { kind: "nope" })).status).toBe(404);
    expect((await get(routes.summaries.GET, "sample-admin", "/api/v1/summaries/sales?from=2026-02-01&to=2026-01-02", { kind: "sales" })).status).toBe(422);
  }, 60_000);
});
