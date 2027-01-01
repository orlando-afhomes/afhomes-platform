// @vitest-environment node
// The read endpoints the screens use. Runs against the disposable emulators (npm run emulators:test, then npm run db:seed:test).
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { call, configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { testCustomers } from "@/server/testing/sample-customers";
import { manilaToday } from "@/shared/lib/dates";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account, addTestAccount } = await import("@/server/testing/sample-accounts");

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

describe.skipIf(!up)("read endpoints for the screens (emulators)", () => {
  let routes: Record<string, Record<string, any>>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const cookies: Record<string, string> = {};
  const buyers = testCustomers();
  const contractIds = [randomUUID().replaceAll("-", ""), randomUUID().replaceAll("-", "")];
  const scope = { identity: "sample-ost", contracts: [] as Json[], outsider: "test-outsider" };

  let removeOutsider: (() => Promise<void>) | undefined;
  afterAll(async () => {
    if (!removeOutsider) return;
    const { dbWrite } = await import("@/server/db");
    await dbWrite(`mutation($ids: [UUID!]!) @transaction {
      payment_deleteMany(where: { contract: { id: { in: $ids } } })
      sale_deleteMany(where: { contract: { id: { in: $ids } } })
      contract_deleteMany(where: { id: { in: $ids } })
    }`, { ids: contractIds });
    await buyers.remove();
    await removeOutsider();
  });
  beforeAll(async () => {
    removeOutsider = await addTestAccount("outsider");
    const session = await import("@/app/api/v1/session/route");
    routes = {
      contracts: await import("@/app/api/v1/contracts/route"),
      contract: await import("@/app/api/v1/contracts/[id]/route"),
      payments: await import("@/app/api/v1/payments/route"),
      payment: await import("@/app/api/v1/payments/[id]/route"),
      sales: await import("@/app/api/v1/sales/route"),
      sale: await import("@/app/api/v1/sales/[id]/route"),
      customers: await import("@/app/api/v1/customers/route"),
      customer: await import("@/app/api/v1/customers/[id]/route"),
      members: await import("@/app/api/v1/members/route"),
      products: await import("@/app/api/v1/products/route"),
      schemes: await import("@/app/api/v1/payment-schemes/route"),
      tierLevels: await import("@/app/api/v1/tier-levels/route"),
      experiences: await import("@/app/api/v1/experiences/route"),
      referenceLists: await import("@/app/api/v1/reference-lists/route"),
      outlets: await import("@/app/api/v1/outlets/route"),
      printTemplates: await import("@/app/api/v1/print-templates/route"),
    };
    for (const identity of ["sample-admin", "sample-finance", "sample-svd", scope.identity, scope.outsider]) {
      cookies[identity] = await sessionCookieFor(session.POST, account(identity).email, account(identity).password);
    }
    const { dbRead, dbWrite } = await import("@/server/db");
    const { userAccounts } = await dbRead<{ userAccounts: { id: string; member: { id: string } }[] }>(
      `query($email: String!) { userAccounts(where: { email: { eq: $email } }, limit: 1) { id member { id } } }`, { email: account(scope.outsider).email });
    const ownerMemberId = userAccounts[0].member.id;
    const buyer = await buyers.create({ ownerMemberId, branchId: "branch-b" });
    await buyers.create({ ownerMemberId, branchId: "branch-b", status: "draft" });
    const sellerMemberId = ownerMemberId;
    const date = manilaToday();
    const createdAt = new Date().toISOString();
    const common = { customerId: buyer.id, productCode: "B1", sellerMemberId };
    const details = { genealogy: [{ memberId: sellerMemberId, displayName: "Outside Team Seller", designation: "OST" }], schedule: [], history: [], schemeId: "scheme-spot-cash", schemeLabel: "Spot Cash" };
    await dbWrite(`mutation($cancelled: Contract_Data!, $requested: Contract_Data!, $sale: Sale_Data!, $payment: Payment_Data!) @transaction {
      cancelled: contract_insert(data: $cancelled)
      requested: contract_insert(data: $requested)
      sale_insert(data: $sale)
      payment_insert(data: $payment)
    }`, {
      cancelled: { ...common, id: contractIds[0], classification: "S", priceCentavos: "7200000", status: "cancelled", createdAt, details: { genealogy: details.genealogy } },
      requested: { ...common, id: contractIds[1], classification: "S", priceCentavos: "7200000", status: "under_review", createdAt, details: { ...details, cancellation: { status: "requested", requestedBy: userAccounts[0].id } } },
      sale: { ...common, contractId: contractIds[1], branchId: "branch-b", valueCentavos: "7200000", recordedDate: date, status: "pending", details: { team: details.genealogy } },
      payment: { customerId: buyer.id, contractId: contractIds[1], purpose: "reservation", amountCentavos: "100000", method: "Cash", paidDate: date, status: "submitted", submittedById: userAccounts[0].id, submittedAt: createdAt },
    });
    scope.contracts = await all(routes.contracts.GET, scope.identity, "/api/v1/contracts");
    expect(scope.contracts.length).toBeGreaterThan(0);
  }, 60_000);

  const get = (handler: unknown, identity: string, path: string, params?: Record<string, string>) =>
    call(handler as never, { path, params, cookie: cookies[identity] });
  const all = async (handler: unknown, identity: string, path: string, size = 500): Promise<Json[]> => {
    const items: Json[] = [];
    let after: string | null = null;
    do {
      const page: Json = (await get(handler, identity, `${path}?limit=${size}${after ? `&after=${after}` : ""}`)).body;
      items.push(...page.items);
      after = page.nextCursor;
    } while (after);
    return items;
  };

  it("lists contracts with the names and holds the screens show, limited to the person's scope", async () => {
    const admin = await all(routes.contracts.GET, "sample-admin", "/api/v1/contracts");
    expect(admin.map(({ id }) => id)).toEqual(expect.arrayContaining(contractIds));
    expect(admin.find(({ id }) => id === contractIds[0])).toMatchObject({
      schedule: [],
      holds: expect.arrayContaining(["The payment schedule is empty."]),
    });
    for (const contract of admin) {
      expect(typeof contract.customerName).toBe("string");
      expect(Array.isArray(contract.holds)).toBe(true);
      expect(Array.isArray(contract.missingCommissionRates)).toBe(true);
    }
    expect(scope.contracts.length).toBeLessThan(admin.length);
    const ostMember = (await get(routes.members.GET, scope.identity, "/api/v1/members")).body.items[0].id as string;
    for (const contract of scope.contracts) expect(contract.genealogy.some((entry: Json) => entry.memberId === ostMember)).toBe(true);
    const outsider = await all(routes.contracts.GET, scope.outsider, "/api/v1/contracts");
    expect(outsider.map((item) => item.id)).not.toEqual(expect.arrayContaining(scope.contracts.map((item) => item.id)));
  }, 60_000);

  it("opens one contract, and hides it from someone outside its team", async () => {
    const id = scope.contracts[0].id as string;
    const one = await get(routes.contract.GET, scope.identity, `/api/v1/contracts/${id}`, { id });
    expect(one.status).toBe(200);
    expect(one.body.contract.id).toBe(id);
    expect((await get(routes.contract.GET, scope.outsider, `/api/v1/contracts/${id}`, { id })).status).toBe(404);
    expect((await get(routes.contract.GET, scope.identity, "/api/v1/contracts/nope", { id: "nope" })).status).toBe(404);
  }, 60_000);

  it("names the person who asked for a cancellation", async () => {
    const one = await get(routes.contract.GET, "sample-admin", `/api/v1/contracts/${contractIds[1]}`, { id: contractIds[1] });
    expect(one.status).toBe(200);
    const { dbRead } = await import("@/server/db");
    const { userAccounts } = await dbRead<{ userAccounts: { displayName: string }[] }>("query($ids: [UUID!]!) { userAccounts(where: { id: { in: $ids } }) { displayName } }", { ids: [one.body.contract.cancellation.requestedBy] });
    expect(userAccounts[0]?.displayName).toBeTruthy();
    expect(one.body.contract.cancellationRequesterName).toBe(userAccounts[0]!.displayName);
  }, 60_000);

  it("lists receipts with the label, submitter and approval-blocked flag", async () => {
    const finance = await all(routes.payments.GET, "sample-finance", "/api/v1/payments");
    expect(finance.some((payment) => payment.contractId === contractIds[1])).toBe(true);
    for (const payment of finance) {
      expect(payment.contractLabel).toMatch(/·/);
      expect(typeof payment.submitterName).toBe("string");
      expect(typeof payment.approvalBlocked).toBe("boolean");
      expect(payment.genealogy).toBeUndefined(); // scope data never leaves the server
    }
    const ost = await all(routes.payments.GET, "sample-ost", "/api/v1/payments");
    expect(ost.length).toBeLessThan(finance.length);
    const id = finance[0].id as string;
    expect((await get(routes.payment.GET, "sample-finance", `/api/v1/payments/${id}`, { id })).status).toBe(200);
  }, 60_000);

  it("lists sales by recorded team and opens one", async () => {
    const admin = await all(routes.sales.GET, "sample-admin", "/api/v1/sales");
    expect(admin.some((sale) => sale.contractId === contractIds[1])).toBe(true);
    for (const sale of admin.slice(0, 5)) {
      expect(typeof sale.customerName).toBe("string");
      expect(typeof sale.schemeLabel).toBe("string");
      expect(Array.isArray(sale.adjustments)).toBe(true);
    }
    const ost = await all(routes.sales.GET, "sample-ost", "/api/v1/sales");
    expect(ost.length).toBeLessThan(admin.length);
    const id = admin[0].id as string;
    expect((await get(routes.sale.GET, "sample-admin", `/api/v1/sales/${id}`, { id })).status).toBe(200);
  }, 60_000);

  it("pages every list without repeating or dropping a row", async () => {
    const full = await all(routes.contracts.GET, "sample-admin", "/api/v1/contracts");
    const seen: string[] = [];
    let after: string | null = null;
    do {
      const page: Json = (await get(routes.contracts.GET, "sample-admin", `/api/v1/contracts?limit=1${after ? `&after=${after}` : ""}`)).body;
      expect(page.items.length).toBeLessThanOrEqual(1);
      seen.push(...page.items.map((item: Json) => item.id));
      after = page.nextCursor;
    } while (after);
    // Other test files add contracts at the same time, so compare as "nothing dropped, nothing repeated".
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toEqual(expect.arrayContaining(full.map((item) => item.id)));
  }, 60_000);

  it("searches, filters, sorts and pages the contract and customer lists on the server (IR-4B0E)", async () => {
    const full = await all(routes.contracts.GET, "sample-admin", "/api/v1/contracts");
    const name = full[0].customerName as string;
    const word = name.split(" ")[0]!.toLowerCase();
    const found: Json = (await get(routes.contracts.GET, "sample-admin", `/api/v1/contracts?limit=10&page=1&q=${encodeURIComponent(word)}`)).body;
    expect(found.total).toBe(full.filter((item) => (item.customerName as string).toLowerCase().includes(word)).length);
    expect(found.items.length).toBeLessThanOrEqual(10);
    // Newest first, with the flags each row's menu needs for exactly this page.
    const dates = found.items.map((item: Json) => item.createdAt as string);
    expect([...dates].sort().reverse()).toEqual(dates);
    for (const item of found.items) expect(typeof found.rowFlags[item.id].hasVerifiedMoney).toBe("boolean");
    const cancelled: Json = (await get(routes.contracts.GET, "sample-admin", "/api/v1/contracts?limit=500&page=1&status=cancelled")).body;
    expect(cancelled.items.map(({ id }: Json) => id)).toContain(contractIds[0]);
    expect(cancelled.items.every((item: Json) => item.status === "cancelled")).toBe(true);
    const requested: Json = (await get(routes.contracts.GET, "sample-admin", "/api/v1/contracts?limit=500&page=1&status=cancellation-requested")).body;
    expect(requested.items.map(({ id }: Json) => id)).toContain(contractIds[1]);
    expect(requested.items.every((item: Json) => item.cancellation?.status === "requested")).toBe(true);
    // A seller still sees only the contracts of their team, whatever they search for.
    const own: Json = (await get(routes.contracts.GET, scope.identity, "/api/v1/contracts?limit=500&page=1")).body;
    expect(own.total).toBe(scope.contracts.length);

    const customers: Json = (await get(routes.customers.GET, "sample-admin", "/api/v1/customers?limit=10&page=1")).body;
    expect(customers.counts).toEqual({ submitted: expect.any(Number), draft: expect.any(Number) });
    for (const customer of customers.items) expect(typeof customers.contractLinks[customer.id].hasContract).toBe("boolean");
    const drafts: Json = (await get(routes.customers.GET, "sample-admin", "/api/v1/customers?limit=100&page=1&status=draft")).body;
    expect(drafts.items.every((item: Json) => item.status === "draft")).toBe(true);
    expect(drafts.total).toBe(customers.counts.draft);
    // Page 2 continues where page 1 stopped; without `page` the old cursor read is unchanged.
    const second: Json = (await get(routes.customers.GET, "sample-admin", "/api/v1/customers?limit=10&page=2")).body;
    expect(second.items.map((item: Json) => item.id).filter((id: string) => customers.items.some((row: Json) => row.id === id))).toEqual([]);
    expect((await get(routes.customers.GET, "sample-admin", "/api/v1/customers?limit=3")).body.contractLinks).toBeUndefined();
  }, 60_000);

  it("shows members by scope and the confirmed catalog to any signed-in person", async () => {
    const admin = (await get(routes.members.GET, "sample-admin", "/api/v1/members")).body.items as Json[];
    expect(admin.map((member) => member.designation)).toEqual(expect.arrayContaining(["SVD", "SSM", "SM", "OST"]));
    expect(admin.every((member) => typeof member.displayName === "string" && "parentId" in member)).toBe(true);
    expect(((await get(routes.members.GET, "sample-ost", "/api/v1/members")).body.items as Json[]).length).toBe(1);
    const products = (await get(routes.products.GET, "test-outsider", "/api/v1/products")).body.items as Json[];
    expect(products.map((item) => item.code)).toEqual(["B1", "S1", "G1"]);
    expect(products.map((item) => item.tier)).toEqual(["Bronze", "Silver", "Gold"]);
    expect(products[0]).toMatchObject({ priceCentavos: 7_200_000, status: "active", approvalStatus: "approved" });
    const levels = (await get(routes.tierLevels.GET, "test-outsider", "/api/v1/tier-levels")).body.items as Json[];
    const baselineLevels = ["Bronze", "Silver", "Gold"];
    expect(levels.map((item) => item.name).filter((name) => baselineLevels.includes(name))).toEqual(baselineLevels);
    expect(((await get(routes.schemes.GET, "test-outsider", "/api/v1/payment-schemes")).body.items as Json[]).map((item) => item.id)).toContain("scheme-spot-cash");
    expect((await call(routes.products.GET as never, { path: "/api/v1/products" })).status).toBe(401);

    const experiences = (await get(routes.experiences.GET, "sample-admin", "/api/v1/experiences")).body.items as Json[];
    expect(experiences.map((item) => item.slug)).toEqual(expect.arrayContaining(["hotspring-ecofarm-resort", "smart-wellness-hotel"]));
    const references = (await get(routes.referenceLists.GET, "test-outsider", "/api/v1/reference-lists")).body.items as Json[];
    expect(references.some((item) => item.list === "bank" && item.label === "BDO Unibank")).toBe(true);
    const outlets = (await get(routes.outlets.GET, "test-outsider", "/api/v1/outlets")).body.items as Json[];
    expect(outlets.map((item) => item.id)).toEqual(expect.arrayContaining(["venue-wellness-hotel", "venue-hotspring-resort", "outlet-teppanyaki", "outlet-spa", "outlet-shop"]));
    const templates = (await get(routes.printTemplates.GET, "sample-admin", "/api/v1/print-templates")).body.items as Json[];
    expect(templates.map((item) => item.key)).toEqual(expect.arrayContaining(["application", "reservation-gold", "grant-gold", "vip-card"]));
    expect(templates).toHaveLength(8);
  }, 60_000);

  it("gives the owner the full customer and a seller above them only the restricted view", async () => {
    const mine = await all(routes.customers.GET, "sample-ost", "/api/v1/customers", 100);
    const id = mine.find((item) => !item.restricted)!.id as string;
    const owner = await get(routes.customer.GET, "sample-ost", `/api/v1/customers/${id}`, { id });
    expect(owner.status).toBe(200);
    expect(owner.body.customer.restricted).toBeUndefined();
    const upline = await get(routes.customer.GET, "sample-svd", `/api/v1/customers/${id}`, { id });
    expect(upline.status).toBe(200);
    expect(upline.body.customer.restricted).toBe(true);
    expect(upline.body.customer.mobileNumber).toBeUndefined();
    expect((await get(routes.customer.GET, "test-outsider", `/api/v1/customers/${id}`, { id })).status).toBe(404);
  }, 60_000);
});
