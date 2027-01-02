// @vitest-environment node
// Property sales (IGP; docs 13 and 14): what a cancellation, its refund and a reissued number do to the sales and collection totals.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { IgpSale } from "@/modules/igp/types";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { testCustomers } from "@/server/testing/sample-customers";
import { manilaToday } from "@/shared/lib/dates";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("property sale cancellation and reissue (emulators)", () => {
  const buyers = testCustomers();
  const today = manilaToday();
  const PRICE = 200_000_000;
  const FEE = 5_000_000;
  const DOWN = 25_000_000;
  let igp: typeof import("@/server/services/igp");
  let receipts: typeof import("@/server/services/igp-receipts");
  let reports: typeof import("@/server/services/reports");
  let db: typeof import("@/server/db");
  let admin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let clerk: typeof admin;
  let finance: typeof admin;
  let sellerId = "";
  const jadNumber = `JAI${today.slice(2, 4)}${today.slice(5, 7)}${1000 + (Date.now() % 9000)}`;
  const ids: string[] = [];
  const numbers: string[] = [];
  const units: string[] = [];
  let projectId = "";

  beforeAll(async () => {
    igp = await import("@/server/services/igp");
    receipts = await import("@/server/services/igp-receipts");
    reports = await import("@/server/services/reports");
    db = await import("@/server/db");
    const auth = await import("@/server/auth/actor");
    const catalog = await import("@/server/services/igp-catalog");
    const session = await import("@/app/api/v1/session/route");
    const signIn = async (id: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(id).email, account(id).password)))!;
    admin = await signIn("sample-admin");
    clerk = await signIn("sample-clerk");
    finance = await signIn("sample-finance");
    // A seller who already holds a JA&D accreditation, or the sample SM with one of this test's own.
    const accredited = await db.listAll<{ member: { id: string } }>("igpAccreditations", "member { id }", { where: `{ approvedDate: { le: "${today}" } }` });
    sellerId = accredited[0]?.member.id ?? (await db.listAll<{ id: string }>("members", "id", { where: '{ designation: { eq: "SM" }, status: { eq: "active" } }' }))[0].id;
    if (!accredited.length) await igp.actIgp(admin, { type: "accredit", memberId: sellerId, number: jadNumber, approvedDate: today });
    projectId = (await catalog.createIgpProject(admin, { name: `Cancel Test ${randomUUID().slice(0, 8)}`, location: "Test City" })).id;
    for (const unitOrLot of ["Lot 1", "Lot 2"]) units.push((await catalog.createIgpUnit(admin, { projectId, unitOrLot, propertyOwner: "Test Owner" })).id);
  }, 90_000);

  afterAll(async () => {
    for (const id of ids) await db.dbWrite("mutation($id: UUID!) { igpSale_delete(id: $id) }", { id });
    if (numbers.length) await db.dbWrite("mutation($n: [String!]!) { issuedNumberReservation_deleteMany(where: { number: { in: $n } }) }", { n: numbers });
    for (const id of units) await db.dbWrite("mutation($id: UUID!) { igpUnit_delete(id: $id) }", { id });
    await db.dbWrite("mutation($n: String!) { igpAccreditation_deleteMany(where: { number: { eq: $n } }) }", { n: jadNumber });
    if (projectId) await db.dbWrite("mutation($id: UUID!) { igpProject_delete(id: $id) }", { id: projectId });
    await buyers.remove();
  });

  /** An approved sale as the system stores it: no adjustments, and receipts still waiting. */
  async function openSale(): Promise<string> {
    const id = randomUUID().replaceAll("-", "");
    const receipt = (purpose: string, amountCentavos: number) => ({
      id: randomUUID().replaceAll("-", ""), purpose, amountCentavos, method: "Bank Transfer", paidDate: today, referenceNo: null, documentNo: `CT-${randomUUID()}`,
      status: "submitted", submittedBy: null, submittedAt: `${today}T01:00:00Z`, verifiedAt: null, verifiedDate: null, history: [],
    });
    await db.dbWrite("mutation($d: IgpSale_Data!) { igpSale_insert(data: $d) }", { d: {
      id, customerId: (await buyers.create()).id, projectId, unitId: units[0], priceCentavos: String(PRICE), scheme: "T", termMonths: 12, clauses: "S", date: today,
      sellerMemberId: sellerId, seriesNumber: `TEST-${id}`, sequence: -ids.length - 1, status: "approved", createdById: clerk.userId,
      details: { project: "Cancel Test", unit: "Lot 1", propertyOwner: "Test Owner", entry: "reservation", thresholdBp: 1_000, adjustments: [], genealogy: [{ memberId: `team-${id}`, displayName: "Cancel Test Team", designation: "SVD" }], documents: [], commissionRates: [], receipts: [receipt("reservation", FEE), receipt("down_payment", DOWN)] },
    } });
    ids.push(id);
    return id;
  }
  const load = async (id: string) => (await igp.igpRegister(admin)).sales.find((sale) => sale.id === id)!;
  const verifyAll = async (id: string) => {
    for (const receipt of (await load(id)).receipts) await igp.actIgp(finance, { type: "verifyReceipt", saleId: id, receiptId: receipt.id });
  };
  /** The figures of one sale's own team in the Teams report. */
  const teamRow = async (team: string) => {
    const rows = (await reports.teamsReport(admin, { from: today, to: today })).rows.filter((row) => row.svdId === team);
    return { closedDeal: rows.reduce((sum, row) => sum + row.closedDealCentavos, 0), collections: rows.reduce((sum, row) => sum + row.collectionsCentavos, 0), reservations: rows.reduce((sum, row) => sum + row.reservations, 0) };
  };
  const stored = async (id: string) => (await db.dbRead<{ igpSale: { details: Partial<IgpSale> } }>("query($id: UUID!) { igpSale(id: $id) { details } }", { id })).igpSale.details;

  it("counts a Closed Deal at its price, then takes back the value and the refund once when it is cancelled", async () => {
    const id = await openSale();
    await verifyAll(id);
    expect(await teamRow(`team-${id}`)).toEqual({ closedDeal: PRICE, collections: FEE + DOWN, reservations: 1 });
    expect((await load(id)).adjustments).toMatchObject([{ date: today, amountCentavos: PRICE, kind: "confirmation" }]);

    const cancel = (refundCentavos: number) => igp.actIgp(admin, { type: "cancel", id, reason: "Buyer withdrew.", refundCentavos, refundDate: today });
    await expect(cancel(FEE + DOWN + 1)).rejects.toMatchObject({ status: 422, message: expect.stringContaining("₱300,000.00") });
    expect((await load(id)).status).toBe("approved");
    await cancel(FEE + DOWN);

    // The reservation itself stays counted after a cancellation (doc 13, 2026-12-23).
    expect(await teamRow(`team-${id}`)).toEqual({ closedDeal: 0, collections: 0, reservations: 1 });
    expect((await load(id)).adjustments.map((entry) => entry.amountCentavos)).toEqual([PRICE, -PRICE]);
    expect(await stored(id)).toMatchObject({ adjustments: [{ amountCentavos: PRICE }, { amountCentavos: -PRICE }], valueSettled: true, cancelledDate: today, refund: { amountCentavos: FEE + DOWN, date: today, countedDate: today } });
    const payroll = await igp.listIgpPayrollSources();
    expect(payroll.payments.filter((payment) => payment.saleId === id)).toEqual([]);
    expect(await receipts.loadVerifiedIgpPayments().then((all) => all.filter((payment) => payment.saleId === id).reduce((sum, payment) => sum + payment.adjustments.reduce((total, entry) => total + entry.amountCentavos, 0), 0))).toBe(FEE + DOWN);

    // A sale cancelled before its value and date were kept on it is worked out from its receipts and its history.
    const details: Partial<IgpSale> = { ...(await stored(id)), adjustments: [] };
    delete details.cancelledDate;
    delete details.valueSettled;
    await db.dbWrite("mutation($id: UUID!, $d: Any!) { igpSale_update(id: $id, data: { details: $d }) }", { id, d: details });
    expect((await load(id)).adjustments.at(-1)).toMatchObject({ amountCentavos: -PRICE, date: today });
  }, 120_000);

  it("moves a refund dated in a closed month to the first open month", async () => {
    const month = "2024-02";
    await db.dbWrite("mutation($d: ClosedMonth_Data!) { closedMonth_insert(data: $d) }", { d: { month, closedAt: `${today}T00:00:00Z`, closedById: admin.userId, snapshot: {} } });
    try {
      const id = await openSale();
      await verifyAll(id);
      await igp.actIgp(admin, { type: "cancel", id, reason: "Buyer withdrew.", refundCentavos: DOWN, refundDate: `${month}-10` });
      expect((await stored(id)).refund).toMatchObject({ date: `${month}-10`, countedDate: "2024-03-01" });
      const refunds = (await receipts.loadVerifiedIgpPayments()).filter((payment) => payment.saleId === id).flatMap((payment) => payment.adjustments);
      expect(refunds).toMatchObject([{ kind: "refund", amountCentavos: DOWN, date: "2024-03-01" }]);
    } finally {
      await db.dbWrite("mutation($m: String!) { closedMonth_deleteMany(where: { month: { eq: $m } }) }", { m: month });
    }
  }, 60_000);

  it("lets Finance reject a receipt left waiting on a cancelled sale, and nothing else", async () => {
    const id = await openSale();
    await expect(igp.actIgp(admin, { type: "cancel", id, reason: "Buyer withdrew.", refundCentavos: 1, refundDate: today })).rejects.toMatchObject({ status: 422, message: expect.stringContaining("No payment is approved") });
    await igp.actIgp(admin, { type: "cancel", id, reason: "Buyer withdrew.", refundCentavos: 0, refundDate: null });
    const [waiting, second] = (await load(id)).receipts;
    await expect(igp.actIgp(finance, { type: "verifyReceipt", saleId: id, receiptId: waiting.id })).rejects.toMatchObject({ code: "sale_closed" });
    await expect(igp.actIgp(clerk, { type: "rejectReceipt", saleId: id, receiptId: waiting.id, reason: "Not allowed" })).rejects.toMatchObject({ status: 403 });
    await igp.actIgp(finance, { type: "rejectReceipt", saleId: id, receiptId: waiting.id, reason: "Sale cancelled before approval." });
    const after = await load(id);
    expect(after.status).toBe("cancelled");
    expect(after.receipts.map((receipt) => receipt.status)).toEqual(["rejected", second.status]);
  }, 120_000);

  it("counts a moved payment once, on the new number only, and keeps what the old number already reported", async () => {
    const id = await openSale();
    await verifyAll(id);
    const next = (await igp.actIgp(admin, { type: "reissue", id, input: { projectId, unitId: units[1], priceCentavos: PRICE, scheme: "T", termMonths: 12, clauses: "S", date: today, reason: "Moved to Lot 2." } }))!;
    ids.push(next.id);
    numbers.push(next.seriesNumber);
    await igp.actIgp(admin, { type: "approve", id: next.id });

    const payroll = await igp.listIgpPayrollSources();
    // Payroll holds moved receipts for review; the issue names the Series Number.
    expect(payroll.unverifiedSaleIds).toContain(next.seriesNumber);
    expect(payroll.payments.filter((payment) => payment.saleId === id || payment.saleId === next.id)).toEqual([]);
    const counted = (await receipts.loadVerifiedIgpPayments()).filter((payment) => payment.saleId === id || payment.saleId === next.id);
    expect(counted.map((payment) => payment.saleId)).toEqual([next.id, next.id]);
    expect((await load(id)).adjustments.map((entry) => entry.amountCentavos)).toEqual([PRICE, -PRICE]);
    expect((await load(next.id)).adjustments.map((entry) => entry.amountCentavos)).toEqual([PRICE]);
  }, 120_000);

  it("adds nothing for a new number that is cancelled before it is approved", async () => {
    const id = await openSale();
    await verifyAll(id);
    const next = (await igp.actIgp(admin, { type: "reissue", id, input: { projectId, unitId: units[1], priceCentavos: PRICE, scheme: "T", termMonths: 12, clauses: "S", date: today, reason: "Moved to Lot 2." } }))!;
    ids.push(next.id);
    numbers.push(next.seriesNumber);
    await igp.actIgp(admin, { type: "cancel", id: next.id, reason: "Buyer withdrew.", refundCentavos: 0, refundDate: null });
    expect((await load(id)).adjustments.map((entry) => entry.amountCentavos)).toEqual([PRICE, -PRICE]);
    expect((await load(next.id)).adjustments).toEqual([]);
  }, 120_000);

  it("adds a corrected price as a difference today and leaves the month already reported as it was", async () => {
    const id = await openSale();
    await verifyAll(id);
    const past = "2025-10-20";
    const details = await stored(id) as { receipts: object[] };
    await db.dbWrite("mutation($id: UUID!, $d: Any!) { igpSale_update(id: $id, data: { details: $d }) }", { id, d: { ...details, receipts: details.receipts.map((receipt) => ({ ...receipt, countedDate: past })) } });
    const entries = async () => (await load(id)).adjustments.map((entry) => [entry.date, entry.amountCentavos]);
    expect(await entries()).toEqual([[past, PRICE]]);

    const correct = (priceCentavos: number) => igp.actIgp(admin, { type: "correct", id, input: { priceCentavos, referrerMemberId: null, reason: "Typing mistake." } });
    await correct(PRICE - 1_000_000);
    expect(await entries()).toEqual([[past, PRICE], [today, -1_000_000]]);
    await igp.actIgp(admin, { type: "cancel", id, reason: "Buyer withdrew.", refundCentavos: 0, refundDate: null });
    expect(await entries()).toEqual([[past, PRICE], [today, -1_000_000], [today, 1_000_000 - PRICE]]);
  }, 120_000);

  it("tells the Clerk who must save a sale whose closing seller is also the referrer", async () => {
    await expect(igp.actIgp(clerk, { type: "record", input: {
      customerId: (await buyers.create()).id, projectId, unitId: units[0], priceCentavos: PRICE, scheme: "T", termMonths: 12, clauses: "S", sellerMemberId: sellerId, referrerMemberId: sellerId,
      entry: "reservation", date: today, payment: { amountCentavos: FEE, method: "Bank Transfer", paidDate: today, documentNo: `CT-${randomUUID()}` },
    } })).rejects.toMatchObject({ status: 403, message: "The closing seller is also the referrer. Ask an Administrator to save this sale." });
  }, 60_000);
});
