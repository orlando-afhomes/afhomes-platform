// @vitest-environment node
// Follow-up notes, paid refunds, the duplicate check, waiting payment slips and property payments. Runs against the LOCAL emulators.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { manilaToday, addDaysToDate } from "@/shared/lib/dates";
import { centavosToInt64 } from "@/server/money";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

/** The database gives ids back without dashes. */
const newId = () => randomUUID().replaceAll("-", "");
type Actor = import("@/server/auth/actor").Actor;
/** The same person with one more permission through a Custom role. */
const withExtra = (actor: Actor, operation: string) => ({ ...actor, identity: { ...actor.identity, customRoles: [...(actor.identity.customRoles ?? []), { id: "extra", name: "Extra", status: "active", grants: [`op:${operation}`] }] } }) as Actor;
const WHO = ["sample-finance", "sample-clerk", "sample-admin", "sample-svd", "sample-ost"] as const;

describe.skipIf(!up)("daily follow-up work (emulators)", () => {
  let db: typeof import("@/server/db");
  let followUps: typeof import("./follow-ups");
  let commissions: typeof import("./commissions");
  let summaries: typeof import("./summaries");
  let records: typeof import("@/server/repositories/records");
  const actors = {} as Record<(typeof WHO)[number], Actor>;
  const made = { customer: [] as string[], commission: [] as string[], commissionClawback: [] as string[], sale: [] as string[], collectionFollowUp: [] as string[], contract: [] as string[], igpSale: [] as string[] };
  const today = manilaToday();
  const suffix = newId().slice(0, 8);

  const customer = async (status: string, profile: Record<string, unknown>, ownerMemberId?: string | null) => {
    const id = newId();
    made.customer.push(id);
    await db.dbWrite("mutation($d: Customer_Data!) { customer_insert(data: $d) }", { d: { id, displayName: `${profile.firstName} ${profile.lastName}`, branchId: "branch-a", status, profile, ...(ownerMemberId ? { ownerMemberId } : {}) } });
    return id;
  };

  /** A property sale of this customer with one counted receipt, one without its accounting date, one waiting, and a refund. */
  const propertySale = async (customerId: string, refundCentavos = 0) => {
    const { members } = await db.dbRead<{ members: { id: string }[] }>("query { members(limit: 1) { id } }");
    const id = newId();
    made.igpSale.push(id);
    const receipt = (amountCentavos: number, extra: Record<string, unknown>) => ({ id: newId(), purpose: "down_payment", amountCentavos, method: "Cash", paidDate: today, referenceNo: null, documentNo: null, status: "verified", submittedAt: new Date(Date.now() + 1_000).toISOString(), verifiedAt: null, verifiedDate: null, history: [], ...extra });
    await db.dbWrite("mutation($d: IgpSale_Data!) { igpSale_insert(data: $d) }", { d: {
      id, customerId, priceCentavos: "100000000", scheme: "T", termMonths: 12, clauses: "S", date: today, sellerMemberId: members[0].id, seriesNumber: `TEST-${id}`, sequence: -Math.floor(Math.random() * 1e6) - 1, status: "approved",
      details: { project: "Follow Test", unit: "Lot 1", receipts: [receipt(5_000_000, { verifiedDate: today, countedDate: today }), receipt(700_000, {}), receipt(900_000, { status: "submitted" })], ...(refundCentavos ? { refund: { amountCentavos: refundCentavos, date: today, countedDate: today, reason: "Cancelled" } } : {}) },
    } });
    return id;
  };

  beforeAll(async () => {
    db = await import("@/server/db");
    followUps = await import("./follow-ups");
    commissions = await import("./commissions");
    summaries = await import("./summaries");
    records = await import("@/server/repositories/records");
    const auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    for (const who of WHO) actors[who] = (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(who).email, account(who).password)))!;
  }, 60_000);
  afterAll(async () => {
    await db.dbWrite("mutation($ids: [String!]!) { auditEvent_deleteMany(where: { entityId: { in: $ids } }) }", { ids: [...made.customer, ...made.contract, ...made.commission] });
    for (const table of ["collectionFollowUp", "commissionClawback", "commission", "sale", "contract", "igpSale", "customer"] as const) {
      for (const id of made[table]) await db.dbWrite(`mutation($id: UUID!) { ${table}_delete(id: $id) }`, { id });
    }
  }, 60_000);

  it("keeps follow-up notes of finalized contracts, newest first, and never in the list", async () => {
    const finance = actors["sample-finance"];
    const rows = (await summaries.collectionsPage(finance, { limit: 500, page: 1 })).items;
    const settled = rows.find((row) => row.state === "settled")?.contract.id;
    const contract = async (status: string) => {
      const id = newId();
      made.contract.push(id);
      await db.dbWrite("mutation($d: Contract_Data!) { contract_insert(data: $d) }", { d: { id, customerId: await customer("approved", { firstName: "Open", lastName: "Contract" }), productCode: "B1", priceCentavos: "100000", classification: "S", status, createdAt: new Date().toISOString(), details: { schedule: [], genealogy: [] } } });
      return id;
    };
    const [open, other] = [await contract("finalized"), await contract("submitted")];
    const note = { contactDate: today, result: "no_answer" as const, note: `Private ${suffix}`, nextCallDate: null };
    made.collectionFollowUp.push((await followUps.recordFollowUp(finance, open, note)).id);
    made.collectionFollowUp.push((await followUps.recordFollowUp(finance, open, { ...note, result: "promised", nextCallDate: today })).id);
    expect((await followUps.listFollowUps(finance, open)).slice(0, 2)).toMatchObject([{ result: "promised", nextCallDate: today, recordedByName: finance.identity.displayName }, { result: "no_answer", note: `Private ${suffix}` }]);

    const due = await summaries.collectionsPage(finance, { limit: 500, page: 1, status: "call-due" });
    expect(due.items.find((row) => row.contract.id === open)?.followUp).toMatchObject({ result: "promised" });
    expect(JSON.stringify(due)).not.toContain(suffix);
    // A customer who paid in full needs no more calls, whatever the last note says.
    if (settled) {
      made.collectionFollowUp.push((await followUps.recordFollowUp(finance, settled, { ...note, nextCallDate: today })).id);
      expect((await summaries.collectionsPage(finance, { limit: 500, page: 1, status: "call-due" })).items.some((row) => row.contract.id === settled)).toBe(false);
    }
    const { auditEvents } = await db.dbRead<{ auditEvents: unknown[] }>(`query($id: String!) { auditEvents(where: { entityId: { eq: $id }, action: { eq: "COLLECTION_FOLLOW_UP_RECORDED" } }) { details } }`, { id: open });
    expect(auditEvents.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(auditEvents)).not.toContain(suffix);

    await expect(followUps.recordFollowUp(finance, open, { ...note, contactDate: addDaysToDate(today, 1)! })).rejects.toMatchObject({ status: 422 });
    await expect(followUps.recordFollowUp(finance, other, note)).rejects.toMatchObject({ code: "not_followable" });
    for (const who of ["sample-clerk", "sample-svd"] as const) await expect(followUps.recordFollowUp(actors[who], open, note)).rejects.toMatchObject({ status: 403 });
  }, 60_000);

  it("records a refund once for the full amount, and only an Administrator undoes it", async () => {
    const { members } = await db.dbRead<{ members: { id: string }[] }>("query { members(limit: 1) { id } }");
    const [commission, clawback] = [newId(), newId()];
    made.commission.push(commission); made.commissionClawback.push(clawback);
    await db.dbWrite("mutation($c: Commission_Data!, $k: CommissionClawback_Data!) @transaction { commission_insert(data: $c) commissionClawback_insert(data: $k) }", {
      c: { id: commission, recipientMemberId: members[0].id, recipientName: "Refund Seller", recipientDesignation: "SM", product: "VIP", role: "DSC", stage: "stage1", basisCentavos: centavosToInt64(1_000_000), percentBp: 1000, amountCentavos: centavosToInt64(100_000), releaseDate: today, status: "paid" },
      k: { id: clawback, commissionId: commission, recipientMemberId: members[0].id, trigger: "cancellation", raisedDate: today, amountCentavos: centavosToInt64(0), refundDueCentavos: centavosToInt64(45_000), recoveries: [], writeOff: null },
    });
    const finance = actors["sample-finance"];
    const input = { date: today, method: "Cash", reference: `RF-${suffix}` };
    await expect(commissions.recordRefundPaid(actors["sample-clerk"], clawback, input)).rejects.toMatchObject({ status: 403 });
    await expect(commissions.recordRefundPaid(finance, clawback, { ...input, reference: " " })).rejects.toMatchObject({ status: 422 });
    await expect(commissions.recordRefundPaid(finance, clawback, { ...input, date: addDaysToDate(today, 1)! })).rejects.toMatchObject({ status: 422 });

    const twice = await Promise.allSettled([commissions.recordRefundPaid(finance, clawback, input), commissions.recordRefundPaid(finance, clawback, input)]);
    expect(twice.filter((item) => item.status === "fulfilled")).toHaveLength(1);
    expect((await records.loadClawback(clawback))!.refundPaid).toMatchObject({ amountCentavos: 45_000, reference: `RF-${suffix}`, actorId: finance.userId });
    await expect(commissions.recordRefundPaid(finance, clawback, input)).rejects.toMatchObject({ code: "refund_recorded" });

    await expect(commissions.undoRefundPaid(finance, clawback, "Wrong reference")).rejects.toMatchObject({ status: 403 });
    await expect(commissions.undoRefundPaid(actors["sample-admin"], clawback, " ")).rejects.toMatchObject({ status: 422 });
    await commissions.undoRefundPaid(actors["sample-admin"], clawback, "Wrong reference");
    const after = (await records.loadClawback(clawback))!;
    expect(after.refundPaid ?? null).toBeNull();
    expect(after.refundDueCentavos).toBe(45_000);
    await commissions.recordRefundPaid(finance, clawback, input);
    const { auditEvents } = await db.dbRead<{ auditEvents: { action: string }[] }>("query($id: String!) { auditEvents(where: { entityId: { eq: $id } }) { action } }", { id: commission });
    expect(auditEvents.map((event) => event.action).sort()).toEqual(["COMMISSION_REFUND_PAID", "COMMISSION_REFUND_PAID", "COMMISSION_REFUND_UNDONE"]);
  }, 60_000);

  it("warns about the same mobile number, but never tells a seller about another team's customer", async () => {
    const { checkDuplicates } = await import("./duplicates");
    const mobileNumber = `0917${String(Date.now()).slice(-7)}`;
    const saved = await customer("approved", { firstName: "Dora", lastName: `Twin ${suffix}`, mobileNumber });
    const fields = { firstName: "Other", lastName: "Name", mobileNumber };
    const warned = await checkDuplicates(actors["sample-clerk"], { fields });
    expect(warned.items).toMatchObject([{ id: saved, reasons: ["same mobile number"] }]);
    expect(Object.keys(warned.items[0]).sort()).toEqual(["customerNumber", "displayName", "id", "reasons", "status"]);
    expect((await checkDuplicates(actors["sample-clerk"], { customerId: saved })).items).toEqual([]);
    expect((await checkDuplicates(actors["sample-clerk"], { fields: { firstName: "Dora", lastName: `Twin ${suffix}` } })).items).toEqual([]);
    // A seller without the permission is refused; whoever may check sees only their own customers.
    for (const who of ["sample-ost", "sample-svd"] as const) {
      const answer = await checkDuplicates(actors[who], { fields }).catch((error: { status: number }) => error.status);
      if (answer !== 403) expect(answer).toMatchObject({ items: [] });
    }
  }, 60_000);

  it("lists the customers whose payment slip waits, for the office only, and never a rejected one", async () => {
    const { listCustomers } = await import("./customers");
    const { customersWithWaitingSlips } = await import("./waiting-slips");
    const [waiting, rejected, old] = [await customer("approved", { firstName: "Slip", lastName: suffix }), await customer("rejected", { firstName: "Slip", lastName: suffix }), await customer("approved", { firstName: "Slip", lastName: suffix })];
    const upload = (entityId: string, occurredAt: string) => db.dbWrite("mutation($d: AuditEvent_Data!) { auditEvent_insert(data: $d) }", { d: { id: newId(), action: "PAYMENT_EVIDENCE_UPLOADED", entityType: "customer", entityId, module: "customers", occurredAt, correlationId: newId(), details: {} } });
    await upload(waiting, new Date().toISOString());
    await upload(rejected, new Date().toISOString());
    await upload(old, new Date(Date.now() - 91 * 86_400_000).toISOString());
    const all = await customersWithWaitingSlips();
    expect([all.has(waiting), all.has(old)]).toEqual([true, false]);
    const idsFor = async (who: (typeof WHO)[number]) => ((await listCustomers(actors[who], { limit: 500, page: 1, status: "payment-slips" } as never)) as { items: { id: string }[] }).items.map((item) => item.id);
    const clerk = await idsFor("sample-clerk");
    expect([clerk.includes(waiting), clerk.includes(rejected), clerk.includes(old)]).toEqual([true, false, false]);
    expect(await idsFor("sample-svd")).toEqual([]);
    const overview = await summaries.dashboardOverview(actors["sample-clerk"], { from: today, to: today });
    expect(overview.payments.slipsWaiting).toBe(clerk.length);
    // A property receipt entered after the slip answers it too.
    await propertySale(waiting);
    expect((await customersWithWaitingSlips()).has(waiting)).toBe(false);
  }, 60_000);

  it("refuses a refund while the sale is stopped again, and its undo to Finance even with an extra permission", async () => {
    const { members } = await db.dbRead<{ members: { id: string }[] }>("query { members(limit: 1) { id } }");
    const [contract, sale, commission, clawback] = [newId(), newId(), newId(), newId()];
    made.contract.push(contract); made.sale.push(sale); made.commission.push(commission); made.commissionClawback.push(clawback);
    const common = { customerId: await customer("approved", { firstName: "Stopped", lastName: suffix }), productCode: "B1", sellerMemberId: members[0].id };
    await db.dbWrite("mutation($c: Contract_Data!, $s: Sale_Data!, $m: Commission_Data!, $k: CommissionClawback_Data!) @transaction { contract_insert(data: $c) sale_insert(data: $s) commission_insert(data: $m) commissionClawback_insert(data: $k) }", {
      c: { ...common, id: contract, priceCentavos: "100000", classification: "S", status: "finalized", createdAt: new Date().toISOString(), details: { schedule: [], genealogy: [] } },
      s: { ...common, id: sale, contractId: contract, branchId: "branch-b", valueCentavos: "100000", recordedDate: today, status: "defaulted", details: { team: [] } },
      m: { id: commission, recipientMemberId: members[0].id, recipientName: "Refund Seller", recipientDesignation: "SM", product: "VIP", role: "DSC", stage: "stage1", basisCentavos: "100000", percentBp: 1000, amountCentavos: "10000", releaseDate: today, status: "paid" },
      k: { id: clawback, commissionId: commission, saleId: sale, recipientMemberId: members[0].id, trigger: "default", raisedDate: today, amountCentavos: "10000", refundDueCentavos: "3000", recoveries: [], writeOff: null },
    });
    const finance = actors["sample-finance"];
    const input = { date: today, method: "Cash", reference: `RS-${suffix}` };
    await expect(commissions.recordRefundPaid(finance, clawback, input)).rejects.toMatchObject({ code: "sale_stopped" });
    await db.dbWrite("mutation($id: UUID!) { sale_update(id: $id, data: { status: \"confirmed\" }) }", { id: sale });
    await commissions.recordRefundPaid(finance, clawback, input);
    await expect(commissions.undoRefundPaid(withExtra(finance, "commission.clawback.writeOff"), clawback, "Wrong reference")).rejects.toMatchObject({ status: 403 });
  }, 60_000);

  it("tells only the person who prints and may open the customer what to check on the Grant", async () => {
    const { getContractView } = await import("./views");
    const id = newId();
    made.contract.push(id);
    const { members } = await db.dbRead<{ members: { id: string }[] }>("query($id: UUID!) { members(where: { id: { eq: $id } }) { id } }", { id: actors["sample-ost"].identity.memberId });
    const customerId = await customer("approved", { firstName: "Grant", lastName: suffix, citizenship: "American", citizenshipCodes: ["US"] }, members[0].id);
    await db.dbWrite("mutation($d: Contract_Data!) { contract_insert(data: $d) }", { d: { id, customerId, sellerMemberId: members[0].id, productCode: "B1", priceCentavos: "100000", classification: "S", status: "submitted", createdAt: new Date().toISOString(), details: { schedule: [], genealogy: [{ memberId: actors["sample-svd"].identity.memberId, displayName: "Leader", designation: "SVD" }] } } });
    expect((await getContractView(withExtra(actors["sample-clerk"], "vip-documents.print"), id)).grantCitizenship).toMatchObject({ block: true });
    expect(await getContractView(actors["sample-clerk"], id)).not.toHaveProperty("grantCitizenship");
    // A leader may see the contract but only a shortened customer record, even when printing is granted by mistake.
    const leader = actors["sample-svd"];
    for (const actor of [leader, withExtra(leader, "vip-documents.print")]) expect(await getContractView(actor, id)).not.toHaveProperty("grantCitizenship");
  }, 60_000);

  it("shows each home page number only to the people who do that work", async () => {
    const range = { from: "2020-01-01", to: today };
    const [seller, admin, finance] = await Promise.all([summaries.dashboardOverview(actors["sample-svd"], range), summaries.dashboardOverview(actors["sample-admin"], range), summaries.dashboardOverview(actors["sample-finance"], range)]);
    expect([seller.customers?.submitted ?? null, seller.contracts.awaitingAgreement, seller.payments.slipsWaiting, seller.payments.property]).toEqual([null, null, null, null]);
    expect([typeof admin.customers?.submitted, typeof admin.contracts.awaitingAgreement]).toEqual(["number", "number"]);
    const { listContractViews } = await import("./views");
    const waiting = (await listContractViews(actors["sample-admin"], { limit: 500, page: 1, status: "awaiting-agreement", sort: "agreement", dir: "asc" } as never)) as { items: { agreementWaitingSince: string }[]; total: number };
    expect(waiting.total).toBe(admin.contracts.awaitingAgreement);
    expect(waiting.items.map((item) => item.agreementWaitingSince)).toEqual(waiting.items.map((item) => item.agreementWaitingSince).sort());

    const { loadVerifiedIgpPayments, propertyPaymentsReport } = await import("./igp-receipts");
    const sale = await propertySale(await customer("approved", { firstName: "Property", lastName: suffix }), 2_000_000);
    const before = await propertyPaymentsReport(actors["sample-finance"], { from: addDaysToDate(today, 1)!, to: addDaysToDate(today, 2)! });
    expect(before).toMatchObject({ received: 0, refunded: 0, net: 0, rows: [] });
    const report = await propertyPaymentsReport(actors["sample-finance"], range);
    const ours = report.rows.filter((row) => row.seriesNumber === `TEST-${sale}`);
    expect(ours).toMatchObject([{ customerName: `Property ${suffix}`, property: "Follow Test, Lot 1", amountCentavos: 5_000_000, refundedCentavos: 2_000_000 }]);
    expect(report.undated).toBeGreaterThanOrEqual(1);
    expect((await loadVerifiedIgpPayments()).reduce((sum, row) => sum + row.amountCentavos, 0)).toBe(report.received);
    expect(report.received).toBe(report.rows.reduce((sum, row) => sum + row.amountCentavos, 0));
    expect(report.refunded).toBe(report.rows.reduce((sum, row) => sum + row.refundedCentavos, 0));
    expect(report.net).toBe(report.received - report.refunded);
    expect(finance.payments.property).not.toBeNull();
    expect((await summaries.dashboardOverview(actors["sample-finance"], range)).payments).toMatchObject({ property: { gross: report.received, adjusted: report.refunded }, gross: finance.payments.gross });
    await expect(propertyPaymentsReport(actors["sample-clerk"], range)).rejects.toMatchObject({ status: 403 });
    await expect(propertyPaymentsReport(actors["sample-svd"], range)).rejects.toMatchObject({ status: 403 });
  }, 60_000);
});
