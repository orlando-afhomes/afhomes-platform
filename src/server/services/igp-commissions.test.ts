// @vitest-environment node
// Property seller commission (doc 14 §8, doc 08 §8 to §14): created once, to the centavo, and never lost or paid twice.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FrozenCommissionRate } from "@/modules/commissions/types";
import type { IgpAction, ReissueIgpSale } from "@/data/contracts/igp-repository";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { testCustomers } from "@/server/testing/sample-customers";
import { manilaToday } from "@/shared/lib/dates";

/** `race` runs once, just before the first write that contains `at`: another person's change saved at that moment. */
const control = vi.hoisted(() => ({ off: false, race: null as null | { at: string; run: () => Promise<unknown> } }));
vi.mock("@/server/db", async (original) => {
  const real = await original<typeof import("@/server/db")>();
  return {
    ...real,
    dbWrite: async (query: string, variables?: Record<string, unknown>) => {
      const race = control.race;
      if (race && query.includes(race.at)) {
        control.race = null;
        await race.run();
      }
      return real.dbWrite(query, variables as never);
    },
  };
});
vi.mock("@/server/services/vip-work/store", async (original) => {
  const real = await original<typeof import("@/server/services/vip-work/store")>();
  return { ...real, switchedOn: (name: string) => name === "AFHOMES_IGP_COMMISSION_LIVE" ? !control.off : real.switchedOn(name) };
});

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");
const newId = () => randomUUID().replaceAll("-", "");

const TWO_M = 200_000_000;
const THREE_M = 300_000_000;
/** Closed by these tests only; nothing else uses 2023. */
const MONTHS = ["2023-03", "2023-05", "2023-09"];

describe.skipIf(!up)("property seller commission (emulators)", () => {
  const buyers = testCustomers();
  const today = manilaToday();
  let igp: typeof import("@/server/services/igp");
  let commissions: typeof import("@/server/services/commissions");
  let payments: typeof import("@/server/services/payments");
  let reports: typeof import("@/server/services/reports");
  let db: typeof import("@/server/db");
  type Actor = Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let admin: Actor, clerk: Actor, finance: Actor, leader: Actor, ost: Actor;
  const seller = newId();
  const referrer = newId();
  const tag = `${today.slice(2, 4)}${today.slice(5, 7)}`;
  const first = 1000 + (Date.now() % 8000);
  const jad = [`JAI${tag}${first}`, `JAI${tag}${first + 1}`];
  const saleIds: string[] = [];
  const numbers: string[] = [];
  const units: string[] = [];
  let projectId = "";
  let buyerId = "";

  const rate = (memberId: string, role: "DSC" | "DRI", rateBp: number): FrozenCommissionRate => ({ memberId, role, rateBp, source: "schedule", effectiveFrom: "2023-01-01", effectiveUntil: null, issuedOn: "2023-01-10" });

  beforeAll(async () => {
    igp = await import("@/server/services/igp");
    commissions = await import("@/server/services/commissions");
    payments = await import("@/server/services/payments");
    reports = await import("@/server/services/reports");
    db = await import("@/server/db");
    const auth = await import("@/server/auth/actor");
    const catalog = await import("@/server/services/igp-catalog");
    const session = await import("@/app/api/v1/session/route");
    const signIn = async (id: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(id).email, account(id).password)))!;
    [admin, clerk, finance, leader, ost] = [await signIn("sample-admin"), await signIn("sample-clerk"), await signIn("sample-finance"), await signIn("sample-svd"), await signIn("sample-ost")];
    for (const [id, designation, displayName] of [[seller, "SM", "Igp Seller"], [referrer, "SSM", "Igp Referrer"]] as const) {
      await db.dbWrite("mutation($d: Member_Data!) { member_insert(data: $d) }", { d: { id, displayName, designation, branchId: "branch-a", status: "active", parentId: leader.identity.memberId } });
    }
    await igp.actIgp(admin, { type: "accredit", memberId: seller, number: jad[0], approvedDate: `${today.slice(0, 7)}-01` });
    await igp.actIgp(admin, { type: "accredit", memberId: referrer, number: jad[1], approvedDate: `${today.slice(0, 7)}-01` });
    projectId = (await catalog.createIgpProject(admin, { name: `Commission Test ${newId().slice(0, 8)}`, location: "Test City" })).id;
    for (const unitOrLot of ["Lot 1", "Lot 2", "Lot 3"]) units.push((await catalog.createIgpUnit(admin, { projectId, unitOrLot, propertyOwner: "Test Owner" })).id);
    buyerId = (await buyers.create()).id;
  }, 120_000);

  beforeEach(() => { control.off = false; control.race = null; });

  afterAll(async () => {
    for (const id of saleIds) {
      await db.dbWrite(`mutation($id: UUID!) @transaction {
        commissionClawback_deleteMany(where: { igpSale: { id: { eq: $id } } })
        commission_deleteMany(where: { igpSale: { id: { eq: $id } } })
        igpSale_delete(id: $id)
      }`, { id });
    }
    for (const month of MONTHS) {
      await db.dbWrite("mutation($m: String!) { commissionPayoutList_deleteMany(where: { month: { eq: $m } }) closedMonth_deleteMany(where: { month: { eq: $m } }) monthLock_deleteMany(where: { month: { eq: $m } }) }", { m: month });
    }
    if (numbers.length) await db.dbWrite("mutation($n: [String!]!) { issuedNumberReservation_deleteMany(where: { number: { in: $n } }) }", { n: numbers });
    await db.dbWrite("mutation($n: [String!]!) { igpAccreditation_deleteMany(where: { number: { in: $n } }) }", { n: jad });
    for (const id of units) await db.dbWrite("mutation($id: UUID!) { igpUnit_delete(id: $id) }", { id });
    if (projectId) await db.dbWrite("mutation($id: UUID!) { igpProject_delete(id: $id) }", { id: projectId });
    for (const id of [seller, referrer]) await db.dbWrite("mutation($id: UUID!) { member_delete(id: $id) }", { id });
    await buyers.remove();
  }, 120_000);

  /** A waiting receipt, or one Finance already approved before the system created property commissions. */
  const receipt = (amountCentavos: number, paidDate = today, approved = false) => ({
    id: newId(), purpose: "installment", amountCentavos, method: "Bank Transfer", paidDate, referenceNo: null, documentNo: `IC-${randomUUID()}`,
    status: approved ? "verified" : "submitted", submittedBy: null, submittedAt: `${paidDate}T01:00:00Z`, verifiedBy: null, verifiedAt: approved ? `${paidDate}T02:00:00Z` : null, verifiedDate: approved ? paidDate : null, countedDate: approved ? paidDate : null, history: [],
  });

  async function openSale(receipts: ReturnType<typeof receipt>[], overrides: { priceCentavos?: number; date?: string; status?: string; referrerMemberId?: string | null; details?: Record<string, unknown> } = {}): Promise<string> {
    const id = newId();
    const { details, priceCentavos = TWO_M, referrerMemberId = null, ...columns } = overrides;
    saleIds.push(id);
    await db.dbWrite("mutation($d: IgpSale_Data!) { igpSale_insert(data: $d) }", { d: {
      id, customerId: buyerId, projectId, unitId: units[0], priceCentavos: String(priceCentavos), scheme: "T", termMonths: 12, clauses: "S", date: today, sellerMemberId: seller, referrerMemberId,
      seriesNumber: `TEST-${id}`, sequence: -saleIds.length - 100, status: "approved", createdById: clerk.userId, ...columns,
      details: {
        project: "Commission Test", unit: "Lot 1", propertyOwner: "Test Owner", entry: "reservation", thresholdBp: 1_000, adjustments: [], documents: [],
        genealogy: [{ memberId: seller, displayName: "Igp Seller", designation: "SM" }, { memberId: leader.identity.memberId, displayName: "Leader", designation: "SVD" }],
        commissionRates: [rate(seller, "DSC", 300), ...(referrerMemberId ? [rate(referrerMemberId, "DRI", 100)] : [])], receipts, ...details,
      },
    } });
    return id;
  }
  const act = (actor: Actor, action: IgpAction) => igp.actIgp(actor, action);
  const view = async (id: string, actor = admin) => (await igp.igpRegister(actor)).sales.find((sale) => sale.id === id)!;
  const rows = async (id: string) => (await import("@/server/repositories/records")).loadCommissionsOfSale(id)
    .then((items) => items.sort((a, b) => `${b.stage}${a.role}`.localeCompare(`${a.stage}${b.role}`)));
  const brief = async (id: string) => (await rows(id)).map((item) => [item.role, item.stage, item.amountCentavos, item.status]);
  const paybacks = async (id: string) => (await import("@/server/repositories/records")).loadCommissionClawbacks().then((items) => items.filter((item) => item.saleId === id));
  const verify = async (id: string, index = 0) => act(finance, { type: "verifyReceipt", saleId: id, receiptId: (await view(id)).receipts.filter((item) => item.status === "submitted")[index].id });
  const payNow = (commissionId: string) => commissions.payEarly(admin, commissionId, { reference: `REF-${newId()}`, method: "GCash", payoutDate: today, reason: "Test payout", evidenceFileName: "proof.jpg" });
  const reissue = async (id: string, input: Partial<ReissueIgpSale> = {}) => {
    const next = (await act(admin, { type: "reissue", id, input: { projectId, unitId: units[1], priceCentavos: THREE_M, scheme: "T", termMonths: 12, clauses: "S", date: today, reason: "Moved to another lot.", ...input } }))!;
    saleIds.push(next.id);
    numbers.push(next.seriesNumber);
    return next;
  };
  const addReceipt = async (id: string, amountCentavos: number) => {
    await act(clerk, { type: "submitReceipt", saleId: id, purpose: "installment", amountCentavos, method: "Bank Transfer", paidDate: today, documentNo: `IC-${randomUUID()}` });
    await verify(id);
  };
  const cancel = (id: string) => act(admin, { type: "cancel", id, reason: "Buyer withdrew.", refundCentavos: 0, refundDate: null });

  it("creates nothing below 40%, then 40% for both parties, then the exact rest at full payment", async () => {
    const id = await openSale([receipt(79_999_999), receipt(1), receipt(120_000_000)], { referrerMemberId: referrer });
    await verify(id);
    expect(await brief(id)).toEqual([]);
    await verify(id);
    expect(await brief(id)).toEqual([["DRI", "stage1", 800_000, "released"], ["DSC", "stage1", 2_400_000, "released"]]);
    expect((await rows(id))[1]).toMatchObject({ product: "IGP", percentBp: 300, basisCentavos: TWO_M, releaseDate: today, recipientMemberId: seller, recipientName: "Igp Seller" });
    await verify(id);
    const all = await rows(id);
    expect(all).toHaveLength(4);
    const sum = (role: string) => all.filter((item) => item.role === role).reduce((total, item) => total + item.amountCentavos, 0);
    expect([sum("DSC"), sum("DRI")]).toEqual([6_000_000, 2_000_000]);
    const sale = await view(id);
    expect(sale.commissionReviewReason).toBeNull();
    expect(sale.commission).toMatchObject({ due: [], problem: null });
    expect(sale.commission!.rows).toHaveLength(4);
  }, 120_000);

  it("creates all four at once when one receipt pays everything, in the first open month", async () => {
    await db.dbWrite("mutation($d: ClosedMonth_Data!) { closedMonth_insert(data: $d) }", { d: { month: "2023-05", closedAt: `${today}T00:00:00Z`, closedById: admin.userId, snapshot: {} } });
    const id = await openSale([receipt(TWO_M, "2023-05-12")], { referrerMemberId: referrer, date: "2023-05-12" });
    await verify(id);
    const all = await rows(id);
    expect(all).toHaveLength(4);
    expect(new Set(all.map((item) => item.releaseDate))).toEqual(new Set(["2023-06-01"]));
    await db.dbWrite('mutation { monthLock_deleteMany(where: { month: { eq: "2023-06" } }) }');
  }, 120_000);

  it("never creates a stage twice when two receipts are approved at the same moment", async () => {
    const id = await openSale([receipt(80_000_000), receipt(80_000_000)]);
    const waiting = (await view(id)).receipts.map((item) => item.id);
    const results = await Promise.allSettled(waiting.map((receiptId) => act(finance, { type: "verifyReceipt", saleId: id, receiptId })));
    expect(results.some((item) => item.status === "fulfilled")).toBe(true);
    for (const item of results) if (item.status === "rejected") expect(item.reason).toMatchObject({ status: 409 });
    expect(await brief(id)).toEqual([["DSC", "stage1", 2_400_000, "released"]]);
    if ((await view(id)).receipts.some((item) => item.status === "submitted")) await verify(id);
    expect(await brief(id)).toEqual([["DSC", "stage1", 2_400_000, "released"]]);
    expect((await view(id)).collectedCentavos).toBe(160_000_000);
  }, 120_000);

  it("goes through the month-end payout list to Paid, with the month totals", async () => {
    const id = await openSale([receipt(80_000_000, "2023-03-10")], { date: "2023-03-01" });
    await verify(id);
    const closed = await payments.closeMonth(admin, "2023-03");
    expect(closed.releasedCommissionCentavos).toBe(2_400_000);
    const list = (await commissions.payoutLists(finance)).find((item) => item.month === "2023-03")!;
    expect(list.entries).toMatchObject([{ saleId: id, recipientMemberId: seller, amountCentavos: 2_400_000 }]);
    await commissions.approvePayoutList(finance, list.id);
    const [row] = await rows(id);
    // The stage date saved before this fix was older than the receipt that reached it.
    const details = (await db.dbRead<{ igpSale: { details: Record<string, unknown> } }>("query($id: UUID!) { igpSale(id: $id) { details } }", { id })).igpSale.details;
    await db.dbWrite("mutation($id: UUID!, $d: Any!) { igpSale_update(id: $id, data: { details: $d }) }", { id, d: { ...details, stage1Date: null } });
    await commissions.recordPayout(finance, row.id, { reference: "BANK-1", method: "Bank Transfer", payoutDate: "2023-04-05", evidenceFileName: "proof.jpg" });
    expect((await commissions.confirmPayout(finance, row.id)).status).toBe("paid");
    await db.dbWrite('mutation { monthLock_deleteMany(where: { month: { eq: "2023-04" } }) }');
  }, 120_000);

  it("edits the rate of one stage only", async () => {
    const id = await openSale([receipt(TWO_M)]);
    await verify(id);
    const [stage1] = await rows(id);
    expect(stage1.stage).toBe("stage1");
    await commissions.adjust(admin, stage1.id, 400, "Approved rate.");
    expect(await brief(id)).toEqual([["DSC", "stage1", 3_200_000, "released"], ["DSC", "full", 3_600_000, "released"]]);
  }, 120_000);

  it("holds the unpaid and takes back the paid when a sale is cancelled, each once", async () => {
    const id = await openSale([receipt(TWO_M)]);
    await verify(id);
    const [stage1] = await rows(id);
    await payNow(stage1.id);
    await cancel(id);
    expect(await brief(id)).toEqual([["DSC", "stage1", 2_400_000, "paid"], ["DSC", "full", 3_600_000, "on_hold"]]);
    expect(await paybacks(id)).toMatchObject([{ commissionId: stage1.id, trigger: "cancellation", amountCentavos: 2_400_000, raisedDate: today }]);
  }, 120_000);

  it("does the same for Stopped Paying and creates nothing for later receipts", async () => {
    const id = await openSale([receipt(80_000_000, "2023-09-10"), receipt(120_000_000)], { date: "2023-09-01" });
    await verify(id);
    await payNow((await rows(id))[0].id);
    await act(admin, { type: "default", id, reason: "No payment for months." });
    expect(await paybacks(id)).toMatchObject([{ trigger: "default", amountCentavos: 2_400_000 }]);
    await verify(id);
    expect(await brief(id)).toEqual([["DSC", "stage1", 2_400_000, "paid"]]);
    expect((await view(id)).commissionReviewReason).toBe("Payments reached 100% after this sale stopped paying. No commission was created.");
    await expect(act(admin, { type: "createCommissions", id, reason: "Try" })).rejects.toMatchObject({ code: "sale_not_approved" });
  }, 120_000);

  it("never leaves a paid commission of a cancelled sale without a payback, whoever saves first", async () => {
    // The payout is saved after the cancellation was prepared: the cancellation is refused and done again.
    const id = await openSale([receipt(80_000_000)]);
    await verify(id);
    const [row] = await rows(id);
    control.race = { at: "igpSale_updateMany", run: () => payNow(row.id) };
    await expect(cancel(id)).rejects.toMatchObject({ code: "igp_commission_changed" });
    expect((await view(id)).status).toBe("approved");
    await cancel(id);
    expect(await paybacks(id)).toHaveLength(1);

    // The cancellation is saved after the payout confirmation was prepared: the confirmation is refused and done again.
    const second = await openSale([receipt(80_000_000)]);
    await verify(second);
    const [approved] = await rows(second);
    await db.dbWrite(`mutation($id: UUID!, $by: UUID!, $at: Timestamp!) { commission_update(id: $id, data: { status: "approved", approvedById: $by, approvedAt: $at, payoutReference: "BANK-2", payoutMethod: "Cash", payoutDate: "${today}", payoutProcessedById: $by, payoutInitiatedAt: $at }) }`, { id: approved.id, by: finance.userId, at: new Date().toISOString() });
    control.race = { at: "payoutConfirmedAt: $at", run: () => cancel(second) };
    await expect(commissions.confirmPayout(finance, approved.id)).rejects.toMatchObject({ status: 409 });
    expect(await brief(second)).toEqual([["DSC", "stage1", 2_400_000, "on_hold"]]);
    await commissions.confirmPayout(finance, approved.id);
    expect(await brief(second)).toEqual([["DSC", "stage1", 2_400_000, "paid"]]);
    expect(await paybacks(second)).toHaveLength(1);

    // Both at once, with no order forced.
    const third = await openSale([receipt(80_000_000)]);
    await verify(third);
    const [open] = await rows(third);
    const outcome = await Promise.allSettled([payNow(open.id), cancel(third)]);
    expect(outcome.some((item) => item.status === "fulfilled")).toBe(true);
    const [after] = await rows(third);
    if ((await view(third)).status === "cancelled") expect(after.status === "paid" ? (await paybacks(third)).length : after.status).toBe(after.status === "paid" ? 1 : "on_hold");
    else expect(after.status).toBe("paid");
  }, 240_000);

  it("recalculates on the new number less what was paid, to exactly the new commission", async () => {
    const id = await openSale([receipt(80_000_000)], { referrerMemberId: referrer });
    await verify(id);
    const before = await rows(id);
    await payNow(before.find((item) => item.role === "DSC")!.id);
    const next = await reissue(id);
    expect(await brief(id)).toEqual([["DRI", "stage1", 800_000, "cancelled"], ["DSC", "stage1", 2_400_000, "paid"]]);
    expect((await rows(id))[0].history.at(-1)?.note).toBe(`Replaced by ${next.seriesNumber}. Recalculated on the new number.`);
    expect(await paybacks(id)).toEqual([]);
    // ₱800,000.00 is 26.7% of the new price: nothing yet.
    await act(admin, { type: "approve", id: next.id });
    expect(await brief(next.id)).toEqual([]);
    await addReceipt(next.id, 40_000_000);
    // The referrer's cancelled row on the old number never blocks the new one.
    expect(await brief(next.id)).toEqual([["DRI", "stage1", 1_200_000, "released"], ["DSC", "stage1", 1_200_000, "released"]]);
    await addReceipt(next.id, 180_000_000);
    expect(await brief(next.id)).toEqual([["DRI", "stage1", 1_200_000, "released"], ["DSC", "stage1", 1_200_000, "released"], ["DRI", "full", 1_800_000, "released"], ["DSC", "full", 5_400_000, "released"]]);
    const stage1 = (await commissions.list(admin)).find((item) => item.saleId === next.id && item.role === "DSC" && item.stage === "stage1")!;
    expect(stage1.carriedCentavos).toBe(2_400_000);
    await expect(commissions.adjust(admin, stage1.id, 100, "Too low.")).rejects.toMatchObject({ status: 422, message: "The old number already paid more than this rate gives. Finance must decide." });
    expect((await commissions.adjust(admin, stage1.id, 400, "Approved rate.")).amountCentavos).toBe(4_800_000 - 2_400_000);

    // Cancelling the new number also takes back what the old number paid.
    await cancel(next.id);
    expect(await paybacks(id)).toMatchObject([{ trigger: "cancellation", amountCentavos: 2_400_000 }]);
    expect((await rows(next.id)).every((item) => item.status === "on_hold")).toBe(true);
  }, 240_000);

  it("releases moved payments at the approval, in the open month, and flags money paid over the new commission", async () => {
    const id = await openSale([receipt(80_000_000, "2023-09-11")], { date: "2023-09-02" });
    await verify(id);
    await payNow((await rows(id))[0].id);
    const same = await reissue(id, { priceCentavos: TWO_M });
    await act(admin, { type: "approve", id: same.id });
    // 40% of the same commission is already paid, so no row; the rest comes at full payment.
    expect(await brief(same.id)).toEqual([]);
    expect((await view(same.id)).commissionReviewReason).toBeNull();
    const lower = await reissue(same.id, { priceCentavos: 80_000_000, unitId: units[2] });
    await act(admin, { type: "approve", id: lower.id });
    // 3% of ₱800,000.00 is ₱24,000.00: both stages are covered by what the first number paid.
    expect(await brief(lower.id)).toEqual([]);
    expect((await view(lower.id)).commissionReviewReason).toBeNull();

    const over = await openSale([receipt(80_000_000)]);
    await verify(over);
    await commissions.adjust(admin, (await rows(over))[0].id, 400, "Approved rate.");
    await payNow((await rows(over))[0].id);
    const cheap = await reissue(over, { priceCentavos: 80_000_000 });
    await act(admin, { type: "approve", id: cheap.id });
    expect((await view(cheap.id)).commissionReviewReason).toBe("Commission already paid on the old number is ₱8,000.00 more than the new number earns. Finance must decide.");

    const unpaid = await openSale([receipt(80_000_000, "2023-09-12")], { date: "2023-09-03" });
    await verify(unpaid);
    const moved = await reissue(unpaid, { priceCentavos: TWO_M });
    await act(admin, { type: "approve", id: moved.id });
    expect(await rows(moved.id)).toMatchObject([{ stage: "stage1", amountCentavos: 2_400_000, releaseDate: today }]);
  }, 300_000);

  it("refuses a reissue while a payout is not confirmed", async () => {
    const id = await openSale([receipt(80_000_000)]);
    await verify(id);
    const [row] = await rows(id);
    await db.dbWrite(`mutation($id: UUID!, $by: UUID!, $at: Timestamp!) { commission_update(id: $id, data: { status: "approved", approvedById: $by, approvedAt: $at, payoutReference: "BANK-3", payoutDate: "${today}", payoutInitiatedAt: $at }) }`, { id: row.id, by: finance.userId, at: new Date().toISOString() });
    await expect(act(admin, { type: "reissue", id, input: { projectId, unitId: units[1], priceCentavos: THREE_M, scheme: "T", termMonths: 12, clauses: "S", date: today, reason: "Moved." } })).rejects.toMatchObject({ code: "payout_unresolved" });
    expect((await view(id)).status).toBe("approved");
  }, 120_000);

  it("does not create a stage an old number reached without a row, because Excel may have paid it", async () => {
    // ₱2.0M reached 40% and was paid outside the system; the new ₱3.0M number reaches 40% with its next receipt.
    const id = await openSale([receipt(80_000_000, today, true)]);
    const next = await reissue(id);
    await act(admin, { type: "approve", id: next.id });
    await addReceipt(next.id, 40_000_000);
    expect(await brief(next.id)).toEqual([]);
    const sale = await view(next.id);
    expect(sale.commissionReviewReason).toBe("The 40% commission was not created yet. Check if it was already paid, then use Create Commissions.");
    expect(sale.commission!.due).toMatchObject([{ stage: "stage1", amountCentavos: 3_600_000, checkFirst: true, recipientName: "Igp Seller" }]);
    // The same rule at the approval and at a price correction of a new number.
    const again = await openSale([receipt(80_000_000, today, true)]);
    const same = await reissue(again, { priceCentavos: TWO_M });
    await act(admin, { type: "approve", id: same.id });
    expect(await brief(same.id)).toEqual([]);
    expect((await view(same.id)).commissionReviewReason).toContain("was not created yet");
    const third = await openSale([receipt(84_000_000, today, true)]);
    const higher = await reissue(third, { priceCentavos: 220_000_000 });
    await act(admin, { type: "approve", id: higher.id });
    expect((await view(higher.id)).commissionReviewReason).toBeNull();
    await act(admin, { type: "correct", id: higher.id, input: { priceCentavos: 210_000_000, referrerMemberId: null, reason: "Typing mistake." } });
    expect(await brief(higher.id)).toEqual([]);
    expect((await view(higher.id)).commissionReviewReason).toContain("was not created yet");
    // The full payment is new on this number, so only that stage is created.
    await addReceipt(next.id, 180_000_000);
    expect(await brief(next.id)).toEqual([["DSC", "full", 5_400_000, "released"]]);
  }, 300_000);

  it("refuses an approval that was worked out on a price corrected meanwhile", async () => {
    const id = await openSale([receipt(80_000_000)]);
    await verify(id);
    const next = await reissue(id, { priceCentavos: 190_000_000 });
    control.race = { at: "approvedById: $by", run: () => act(admin, { type: "correct", id: next.id, input: { priceCentavos: 180_000_000, referrerMemberId: null, reason: "Typing mistake." } }) };
    await expect(act(admin, { type: "approve", id: next.id })).rejects.toMatchObject({ code: "igp_sale_changed" });
    expect(await brief(next.id)).toEqual([]);
    await act(admin, { type: "approve", id: next.id });
    expect(await brief(next.id)).toEqual([["DSC", "stage1", 2_160_000, "released"]]);
  }, 180_000);

  it("creates on a price correction only for an approved sale", async () => {
    const correct = (id: string, priceCentavos: number) => act(admin, { type: "correct", id, input: { priceCentavos, referrerMemberId: null, reason: "Typing mistake." } });
    const receipts = () => [receipt(76_000_000, "2023-09-13", true)];
    const approved = await openSale(receipts(), { date: "2023-09-04" });
    await correct(approved, 190_000_000);
    expect(await rows(approved)).toMatchObject([{ stage: "stage1", amountCentavos: 2_280_000, releaseDate: today }]);
    await expect(correct(approved, 189_000_000)).rejects.toMatchObject({ status: 422, message: "A sale cannot be corrected after its commission is ready to pay." });

    const pending = await openSale(receipts(), { date: "2023-09-04", status: "pending" });
    await correct(pending, 190_000_000);
    expect(await brief(pending)).toEqual([]);

    const stopped = await openSale(receipts(), { date: "2023-09-04", status: "defaulted" });
    await correct(stopped, 190_000_000);
    expect(await brief(stopped)).toEqual([]);
    expect((await view(stopped)).commissionReviewReason).toBe("Payments reached 40% after this sale stopped paying. No commission was created.");
  }, 180_000);

  it("keeps the referrer of a new number when the old number already paid one", async () => {
    const id = await openSale([receipt(80_000_000)], { referrerMemberId: referrer });
    await verify(id);
    await payNow((await rows(id)).find((item) => item.role === "DRI")!.id);
    const next = await reissue(id);
    await expect(act(admin, { type: "correct", id: next.id, input: { priceCentavos: THREE_M, referrerMemberId: null, reason: "Remove." } })).rejects.toMatchObject({ code: "referrer_paid" });
  }, 120_000);

  it("approves a receipt of an older sale without rates, then creates its commission once by hand", async () => {
    const id = await openSale([receipt(80_000_000)], { details: { commissionRates: [] } });
    await verify(id);
    expect(await brief(id)).toEqual([]);
    const sale = await view(id);
    expect(sale.commissionReviewReason).toBe("No commission rate is saved on this sale. Use Create Commissions.");
    expect(sale.commission).toMatchObject({ rows: [], due: [{ role: "DSC", stage: "stage1", rateBp: 300, amountCentavos: 2_400_000, checkFirst: false }], problem: null });
    const create = (actor: Actor) => act(actor, { type: "createCommissions", id, reason: "Not paid outside the system." });
    await expect(create(clerk)).rejects.toMatchObject({ status: 403 });
    await expect(create(finance)).rejects.toMatchObject({ status: 403 });
    const clicks = await Promise.allSettled([create(admin), create(admin)]);
    expect(clicks.filter((item) => item.status === "fulfilled")).toHaveLength(1);
    expect(await brief(id)).toEqual([["DSC", "stage1", 2_400_000, "released"]]);
    expect(await view(id)).toMatchObject({ commissionReviewReason: null, commissionRates: [{ memberId: seller, rateBp: 300 }], commission: { due: [] } });
    await expect(create(admin)).rejects.toMatchObject({ code: "nothing_due", message: "There is no commission to create for this sale." });
  }, 120_000);

  it("never stops a receipt because of a commission that is not a whole centavo", async () => {
    const id = await openSale([receipt(81_000_000)], { priceCentavos: 200_000_001 });
    await verify(id);
    expect((await view(id)).collectedCentavos).toBe(81_000_000);
    expect(await brief(id)).toEqual([]);
    expect((await view(id)).commissionReviewReason).toContain("The closing seller's commission is not a whole centavo.");
  }, 120_000);

  it("shows a seller only their own commission and a leader their team's without payout proof", async () => {
    const id = await openSale([receipt(80_000_000)], { referrerMemberId: ost.identity.memberId, details: { commissionReviewReason: "Somebody else's amount." } });
    await verify(id);
    const own = (await rows(id)).find((item) => item.recipientMemberId === seller)!;
    await payNow(own.id);
    expect((await commissions.list(ost)).filter((item) => item.saleId === id).map((item) => item.role)).toEqual(["DRI"]);
    const team = (await commissions.list(leader)).find((item) => item.id === own.id)!;
    expect(team).toMatchObject({ status: "paid", history: [], payout: { reference: "", method: null } });
    const sale = await view(id, ost);
    expect(sale.commission).toBeUndefined();
    expect(sale.commissionReviewReason).toBeNull();
    expect((await view(id, finance)).commission!.due).toEqual([]);
  }, 120_000);

  it("adds property commissions to the management graphs while the switch is on", async () => {
    const id = await openSale([receipt(80_000_000)]);
    await verify(id);
    await payNow((await rows(id))[0].id);
    const mine = async () => (await reports.commissionGraphsReport(admin, { from: today, to: today }));
    const on = await mine();
    expect(on.property).toBe(true);
    expect(on.rows.some((row) => row.recipientId === seller && row.svdId === leader.identity.memberId)).toBe(true);
    control.off = true;
    const off = await mine();
    expect(off.property).toBeUndefined();
    expect(off.rows.some((row) => row.recipientId === seller)).toBe(false);
  }, 120_000);

  it("creates nothing while the switch is off, but still holds what exists", async () => {
    const id = await openSale([receipt(80_000_000), receipt(120_000_000)]);
    await verify(id);
    control.off = true;
    await verify(id);
    expect(await brief(id)).toEqual([["DSC", "stage1", 2_400_000, "released"]]);
    const sale = await view(id);
    expect(sale.commissionReviewReason).toBeNull();
    expect(sale.commission).toMatchObject({ due: [], rows: [{ stage: "stage1" }] });
    await expect(act(admin, { type: "createCommissions", id, reason: "Try" })).rejects.toMatchObject({ code: "igp_commission_off" });
    const other = await openSale([receipt(80_000_000)]);
    await verify(other);
    expect(await brief(other)).toEqual([]);
    expect((await view(other)).commission).toBeUndefined();
    await cancel(id);
    expect(await brief(id)).toEqual([["DSC", "stage1", 2_400_000, "on_hold"]]);
    // Nothing is lost: once the switch is on, the older stage waits for Create Commissions.
    control.off = false;
    expect((await view(other)).commission!.due).toMatchObject([{ stage: "stage1", amountCentavos: 2_400_000 }]);
  }, 180_000);
});
