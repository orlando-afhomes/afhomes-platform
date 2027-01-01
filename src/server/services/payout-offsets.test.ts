// @vitest-environment node
// Doc 08 section 14.5: a payback taken out of an approved payout list opens again when the commission it rested on is never paid.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { clawbackBalance } from "@/modules/commissions/rules";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { centavosToInt64 } from "@/server/money";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");
const newId = () => randomUUID().replaceAll("-", "");

describe.skipIf(!up)("payout list paybacks (emulators)", () => {
  let commissions: typeof import("@/server/services/commissions");
  let records: typeof import("@/server/repositories/records");
  let common: typeof import("@/server/services/common");
  let db: typeof import("@/server/db");
  let finance: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let svd: typeof finance;
  let sale: { id: string; contract: { id: string } };
  let memberId = "";
  let clawbackId = "";
  let listId = "";
  let first = "";
  let second = "";
  const ids = { member: [] as string[], commission: [] as string[], commissionClawback: [] as string[], commissionPayoutList: [] as string[] };
  let month = 0;
  let monthKey = "";
  const months: string[] = [];

  const insert = async (table: keyof typeof ids, type: string, data: Record<string, unknown>) => {
    const id = newId();
    ids[table].push(id);
    await db.dbWrite(`mutation($d: ${type}_Data!) { ${table}_insert(data: $d) }`, { d: { id, ...data } });
    return id;
  };
  const commission = (amount: number, extra: Record<string, unknown> = {}) => insert("commission", "Commission", {
    recipientMemberId: memberId, recipientName: "Offset Seller", recipientDesignation: "SM", product: "VIP", role: "DSC", stage: "stage1",
    basisCentavos: centavosToInt64(1_000_000), percentBp: 1000, amountCentavos: centavosToInt64(amount), releaseDate: `${monthKey}-10`, status: "released", ...extra,
  });
  const clawback = async () => (await records.loadClawback(clawbackId))!;
  const amounts = async () => (await clawback()).recoveries.map((item) => item.amountCentavos);
  const listOffsets = async () => (await commissions.payoutLists(finance)).find((list) => list.id === listId)!.offsets;

  beforeAll(async () => {
    commissions = await import("@/server/services/commissions");
    records = await import("@/server/repositories/records");
    common = await import("@/server/services/common");
    db = await import("@/server/db");
    const auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    const actor = async (id: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(id).email, account(id).password)))!;
    finance = await actor("sample-finance");
    svd = await actor("sample-svd");
    sale = (await db.dbRead<{ sales: (typeof sale)[] }>("query { sales(limit: 1) { id contract { id } } }")).sales[0];
  }, 60_000);

  // One seller with a signed addendum owes 120,000 and has two commissions (100,000 and 50,000) on one approved list.
  beforeEach(async () => {
    month += 1;
    monthKey = `2098-${String(month).padStart(2, "0")}`;
    months.push(monthKey);
    memberId = await insert("member", "Member", { displayName: `Offset Seller ${month} ${Date.now()}`, designation: "SM", branchId: "branch-a", status: "active", clawbackAddendumSignedDate: "2098-01-01" });
    first = await commission(100_000, { saleId: sale.id, contractId: sale.contract.id });
    second = await commission(50_000, { role: "DRI" });
    clawbackId = await insert("commissionClawback", "CommissionClawback", { commissionId: second, recipientMemberId: memberId, trigger: "cancellation", raisedDate: "2098-01-02", amountCentavos: centavosToInt64(120_000), recoveries: [], writeOff: null });
    listId = await insert("commissionPayoutList", "CommissionPayoutList", {
      month: monthKey, preparedAt: new Date().toISOString(),
      entries: [{ commissionId: first, saleId: sale.id, recipientMemberId: memberId, amountCentavos: 100_000 }, { commissionId: second, saleId: "", recipientMemberId: memberId, amountCentavos: 50_000 }],
    });
  }, 30_000);

  afterAll(async () => {
    const entityIds = [...ids.commission, ...ids.commissionPayoutList];
    await db.dbWrite("mutation($ids: [String!]!) { auditEvent_deleteMany(where: { entityId: { in: $ids } }) }", { ids: entityIds }).catch(() => undefined);
    for (const table of ["commissionClawback", "commissionPayoutList", "commission", "member"] as const) {
      for (const id of ids[table]) await db.dbWrite(`mutation($id: UUID!) { ${table}_delete(id: $id) }`, { id }).catch(() => undefined);
    }
    for (const key of months) await db.dbWrite("mutation($m: String!) { monthLock_deleteMany(where: { month: { eq: $m } }) }", { m: key }).catch(() => undefined);
  }, 60_000);

  /** Runs a sale event on the first commission only, in its own transaction as the sale and payment services do. */
  async function saleEvent(run: (fx: ReturnType<typeof commissions.commissionEffects>, state: Awaited<ReturnType<typeof commissions.loadSaleCommissionState>>) => void) {
    const state = await commissions.loadSaleCommissionState(sale.id);
    state.commissions = state.commissions.filter((item) => item.id === first);
    const fx = commissions.commissionEffects();
    run(fx, state);
    if (fx.fields.length) await common.transact(finance, { variableDefinitions: fx.definitions.join(", "), fields: fx.fields.join("\n"), variables: fx.variables, audit: fx.audits });
  }
  const hold = () => saleEvent((fx, state) => commissions.applyCommissionTriggerFx(fx, finance, state, { saleId: sale.id, trigger: "default", date: "2098-02-01" }));
  const restore = () => saleEvent((fx, state) => commissions.releaseCommissionsFx(fx, finance, state, {
    saleId: sale.id, contractId: sale.contract.id, product: "VIP", valueCentavos: 1_000_000, stage1Date: `${monthKey}-10`, fullPaymentDate: null,
    rates: [{ memberId, role: "DSC", rateBp: 1000 }] as never,
  }));

  it("opens only what the rest of the list cannot cover when a commission is cancelled, once, with a dated entry and an audit event", async () => {
    // The review before approval shows the same paybacks that approval then takes out.
    const planned = await listOffsets();
    const approved = await commissions.approvePayoutList(finance, listId);
    expect(approved.offsets).toEqual([{ recipientMemberId: memberId, clawbackId, amountCentavos: 120_000 }]);
    expect(planned).toEqual(approved.offsets);
    expect(clawbackBalance(await clawback())).toBe(0);

    await commissions.cancel(finance, first, "Buyer backed out");
    const opened = await clawback();
    expect(clawbackBalance(opened)).toBe(70_000);
    expect(opened.recoveries).toMatchObject([
      { amountCentavos: 120_000, reference: `PAYOUT-OFFSET:${listId}:${clawbackId}` },
      { amountCentavos: -70_000, reference: `PAYOUT-OFFSET-REVERSED:${listId}:${clawbackId}`, actorId: finance.userId, date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
    ]);
    expect(await listOffsets()).toEqual([{ recipientMemberId: memberId, clawbackId, amountCentavos: 50_000 }]);
    // The list itself stays as approved.
    expect((await records.loadCommissionPayoutList(listId))!.offsets).toEqual(approved.offsets);
    const audit = await db.dbRead<{ auditEvents: { details: { newValue: string } }[] }>(
      `query($id: String!) { auditEvents(where: { entityId: { eq: $id }, action: { eq: "COMMISSION_CLAWBACK_OFFSET" } }) { details } }`, { id: second });
    expect(audit.auditEvents.map((item) => item.details.newValue).sort()).toEqual(["-70000", "120000"]);

    await expect(commissions.cancel(finance, first, "Again")).rejects.toMatchObject({ code: "not_cancellable" });
    expect(await amounts()).toEqual([120_000, -70_000]);
    await commissions.cancel(finance, second, "Buyer backed out");
    expect(await amounts()).toEqual([120_000, -70_000, -50_000]);
    expect(clawbackBalance(await clawback())).toBe(120_000);
  }, 60_000);

  it("holds, cancels after the hold and holds again without opening the payback twice", async () => {
    await commissions.approvePayoutList(finance, listId);
    await hold();
    expect(await amounts()).toEqual([120_000, -70_000]);
    await saleEvent((fx, state) => {
      commissions.applyCommissionTriggerFx(fx, finance, state, { saleId: sale.id, trigger: "cancellation", date: "2098-02-02" });
      commissions.holdUnpaidCommissionsFx(fx, finance, state, sale.id, "The sale is no longer Confirmed.");
    });
    expect(await amounts()).toEqual([120_000, -70_000]);
    await commissions.resolveHold(finance, first, "cancel", "The sale is gone");
    expect(await amounts()).toEqual([120_000, -70_000]);
  }, 60_000);

  it("takes the payback out again on restore, but only what is still owed", async () => {
    await commissions.approvePayoutList(finance, listId);
    await hold();
    await restore();
    expect((await records.loadCommission(first))!.status).toBe("approved");
    expect(await amounts()).toEqual([120_000, -70_000, 70_000]);
    expect(await listOffsets()).toMatchObject([{ amountCentavos: 120_000 }]);

    await hold();
    await commissions.recordRecovery(finance, clawbackId, { amountCentavos: 60_000, reference: `CASH-${listId}` });
    await restore();
    expect(await amounts()).toEqual([120_000, -70_000, 70_000, -70_000, 60_000, 10_000]);
    expect(clawbackBalance(await clawback())).toBe(0);
    expect(await listOffsets()).toMatchObject([{ amountCentavos: 60_000 }]);
  }, 60_000);

  it("keeps the payback while a recorded payout waits, and opens it when that payout is voided", async () => {
    await commissions.approvePayoutList(finance, listId);
    await db.dbWrite(`mutation($id: UUID!, $at: Timestamp!, $by: UUID!) { commission_update(id: $id, data: { payoutReference: "REF-1", payoutMethod: "Cash", payoutDate: "2026-12-15", payoutInitiatedAt: $at, payoutProcessedById: $by }) }`, { id: first, at: "2026-12-15T01:00:00.000Z", by: finance.userId });
    await hold();
    expect(await amounts()).toEqual([120_000]);
    await commissions.voidPayout(finance, first, "The transfer was not sent");
    expect(await amounts()).toEqual([120_000, -70_000]);
  }, 60_000);

  it("takes the payback out again when a payout recorded at the same moment as the hold is confirmed", async () => {
    await commissions.approvePayoutList(finance, listId);
    await hold();
    expect(await amounts()).toEqual([120_000, -70_000]);
    // The payout that carried the payback was saved just before the hold, which did not see it.
    await db.dbWrite(`mutation($id: UUID!, $at: Timestamp!, $by: UUID!) { commission_update(id: $id, data: { payoutReference: "REF-2", payoutMethod: "Cash", payoutDate: "2026-12-15", payoutInitiatedAt: $at, payoutProcessedById: $by }) }`, { id: first, at: new Date().toISOString(), by: finance.userId });
    try {
      await commissions.confirmPayout(finance, first);
      expect(await amounts()).toEqual([120_000, -70_000, 70_000]);
    } finally {
      await db.dbWrite("mutation($id: UUID!) { commissionClawback_deleteMany(where: { commission: { id: { eq: $id } } }) }", { id: first });
    }
  }, 60_000);

  it("never loses part of the payback when two commissions on one list are cancelled at the same moment", async () => {
    await commissions.approvePayoutList(finance, listId);
    const outcomes = await Promise.allSettled([commissions.cancel(finance, first, "Race A"), commissions.cancel(finance, second, "Race B")]);
    for (const [index, id] of [first, second].entries()) {
      const outcome = outcomes[index];
      if (outcome.status === "rejected") {
        expect(outcome.reason).toMatchObject({ status: 409 });
        await commissions.cancel(finance, id, "Race retry");
      }
    }
    expect(clawbackBalance(await clawback())).toBe(120_000);
  }, 60_000);

  it("gives a team leader the paid dates of a team member's commission without reference, method or proof", async () => {
    const { visibleMemberIdsFor } = await import("@/server/auth/authorize");
    const teamMember = [...await visibleMemberIdsFor(svd)].find((id) => id !== svd.identity.memberId)!;
    expect(teamMember).toBeTruthy();
    const paid = {
      payoutReference: "TEAM-SECRET", payoutMethod: "Cash", payoutDate: "2026-12-15", payoutCountedDate: "2026-12-16", payoutEvidenceFileName: "proof.png",
      payoutInitiatedAt: "2026-12-15T01:00:00.000Z", payoutProcessedById: finance.userId,
    };
    const confirmed = await commission(25_000, { recipientMemberId: teamMember, status: "paid", ...paid, payoutConfirmedAt: "2026-12-16T01:00:00.000Z" });
    const waiting = await commission(25_000, { recipientMemberId: teamMember, role: "DRI", status: "approved", ...paid });
    const rows = await commissions.list(svd);
    expect(rows.find((item) => item.id === confirmed)?.payout).toEqual({
      reference: "", method: null, payoutDate: "2026-12-15", countedDate: "2026-12-16", processedBy: "", initiatedAt: "", confirmedAt: expect.stringMatching(/^2026-12-16/),
    });
    expect(JSON.stringify(rows.filter((item) => item.recipientMemberId === teamMember))).not.toMatch(/TEAM-SECRET|proof\.png/);
    expect(rows.find((item) => item.id === waiting)?.payout).toBeNull();
  }, 60_000);
});
