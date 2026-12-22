// @vitest-environment node
// Owner decision 2026-12-18: edit one seller commission row's recorded rate until payout list approval.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";
import { centavosToInt64 } from "@/server/money";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

const MONTHS = ["2099-01", "2099-02", "2099-03", "2099-04", "2099-05", "2099-06", "2019-01"] as const;
const newId = () => randomUUID().replaceAll("-", "");

describe.skipIf(!up)("commission recorded rate edit (emulators)", () => {
  let commissions: typeof import("@/server/services/commissions");
  let payments: typeof import("@/server/services/payments");
  let records: typeof import("@/server/repositories/records");
  let db: typeof import("@/server/db");
  let admin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let finance: typeof admin;
  let clerk: typeof admin;
  let memberId = "";
  const memberIds: string[] = [];
  const commissionIds: string[] = [];
  const clawbackIds: string[] = [];

  const cleanupIds = async (table: string, ids: readonly string[]) => {
    for (const id of ids) await db.dbWrite(`mutation($id: UUID!) { ${table}_delete(id: $id) }`, { id }).catch(() => undefined);
  };

  beforeAll(async () => {
    commissions = await import("@/server/services/commissions");
    payments = await import("@/server/services/payments");
    records = await import("@/server/repositories/records");
    db = await import("@/server/db");
    const auth = await import("@/server/auth/actor");
    const session = await import("@/app/api/v1/session/route");
    const cookie = async (identityId: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(identityId).email, account(identityId).password)))!;
    admin = await cookie("sample-admin");
    finance = await cookie("sample-finance");
    clerk = await cookie("sample-clerk");
    memberId = newId();
    memberIds.push(memberId);
    await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, {
      d: {
        id: memberId, displayName: `Rate Edit Seller ${Date.now()}`, designation: "SM", branchId: "branch-a", status: "active",
        clawbackAddendumSignedDate: "2099-01-01",
      },
    });
  }, 60_000);

  afterAll(async () => {
    const found = await db.dbRead<{ commissionPayoutLists: Array<{ id: string }> }>(
      `query($ms: [String!]!) { commissionPayoutLists(where: { month: { in: $ms } }) { id } }`, { ms: [...MONTHS] }).catch(() => ({ commissionPayoutLists: [] }));
    const listIds = found.commissionPayoutLists.map((item) => item.id);
    const entityIds = [...commissionIds, ...listIds, ...MONTHS];
    if (entityIds.length) {
      await db.dbWrite(`mutation($ids: [String!]!) { auditEvent_deleteMany(where: { entityId: { in: $ids } }) }`, { ids: entityIds }).catch(() => undefined);
    }
    await cleanupIds("commissionClawback", clawbackIds);
    for (const month of MONTHS) {
      await db.dbWrite(`mutation($m: String!) { commissionPayoutList_deleteMany(where: { month: { eq: $m } }) }`, { m: month }).catch(() => undefined);
      await db.dbWrite(`mutation($m: String!) { closedMonth_deleteMany(where: { month: { eq: $m } }) }`, { m: month }).catch(() => undefined);
      await db.dbWrite(`mutation($m: String!) { monthLock_deleteMany(where: { month: { eq: $m } }) }`, { m: month }).catch(() => undefined);
    }
    await cleanupIds("commission", commissionIds);
    await cleanupIds("member", memberIds);
  }, 60_000);

  async function insertCommission(overrides: Record<string, unknown> = {}, insertId = newId()): Promise<string> {
    commissionIds.push(insertId);
    await db.dbWrite(`mutation($d: Commission_Data!) { commission_insert(data: $d) }`, {
      d: {
        id: insertId, recipientMemberId: memberId, recipientName: "Rate Edit Seller", recipientDesignation: "SM",
        product: "VIP", role: "DSC", stage: "stage1", basisCentavos: centavosToInt64(1_000_000),
        percentBp: 1000, amountCentavos: centavosToInt64(100_000), releaseDate: "2099-01-10", status: "released",
        ...overrides,
      },
    });
    return insertId;
  }

  async function insertList(month: string, entries: Array<Record<string, unknown>>, overrides: Record<string, unknown> = {}): Promise<string> {
    const id = newId();
    await db.dbWrite(`mutation($d: CommissionPayoutList_Data!) { commissionPayoutList_insert(data: $d) }`, {
      d: { id, month, preparedAt: new Date().toISOString(), entries, ...overrides },
    });
    return id;
  }

  async function insertClosedMonth(month: string, releasedCommissionCentavos: number): Promise<void> {
    await db.dbWrite(`mutation($d: ClosedMonth_Data!) { closedMonth_insert(data: $d) }`, {
      d: {
        month, closedAt: new Date().toISOString(),
        snapshot: {
          month, closedAt: new Date().toISOString(), closedBy: admin.userId,
          recognizedSalesCentavos: 0, grossCollectionsCentavos: 0, adjustedCollectionsCentavos: 0,
          releasedCommissionCentavos, paidCommissionCentavos: 123, allowanceReviewCentavos: null, allowanceReviewCount: 0,
          calculationPolicy: "approved-receipt-date-v1",
        },
      },
    });
  }

  async function readClosedMonth(month: string): Promise<{ snapshot: Record<string, unknown> | null } | null> {
    const read = await db.dbRead<{ closedMonths: Array<{ snapshot: Record<string, unknown> | null }> }>(
      `query($m: String!) { closedMonths(where: { month: { eq: $m } }, limit: 1) { snapshot } }`, { m: month });
    return read.closedMonths[0] ?? null;
  }

  async function insertClawback(commissionId: string, amountCentavos: number): Promise<string> {
    const id = newId();
    clawbackIds.push(id);
    await db.dbWrite(`mutation($d: CommissionClawback_Data!) { commissionClawback_insert(data: $d) }`, {
      d: {
        id, commissionId, recipientMemberId: memberId, trigger: "cancellation", raisedDate: "2099-01-02",
        amountCentavos: centavosToInt64(amountCentavos), recoveries: [], writeOff: null,
      },
    });
    return id;
  }

  it("edits a released rate, recalculates its amount, updates a prepared payout list and logs old and new values", async () => {
    const id = await insertCommission({ releaseDate: "2099-01-10" });
    const otherId = newId();
    const listId = await insertList("2099-01", [
      { commissionId: id, saleId: "sale-x", recipientMemberId: memberId, amountCentavos: 100_000 },
      { commissionId: otherId, saleId: "sale-y", recipientMemberId: memberId, amountCentavos: 777 },
    ]);

    const updated = await commissions.adjust(admin, id, 850, "Correct sales rate");
    expect(updated).toMatchObject({ percentBp: 850, amountCentavos: 85_000 });
    expect(updated.history.at(-1)).toMatchObject({ event: "COMMISSION_ADJUSTED", note: "Correct sales rate" });

    const listed = await records.loadCommissionPayoutList(listId);
    expect(listed?.entries).toEqual([
      { commissionId: id, saleId: "sale-x", recipientMemberId: memberId, amountCentavos: 85_000 },
      { commissionId: otherId, saleId: "sale-y", recipientMemberId: memberId, amountCentavos: 777 },
    ]);
    const audit = await db.dbRead<{ auditEvents: Array<{ action: string; details: Record<string, unknown> }> }>(
      `query($id: String!) { auditEvents(where: { entityId: { eq: $id }, action: { eq: "COMMISSION_ADJUSTED" } }) { action details } }`,
      { id },
    );
    expect(audit.auditEvents.at(-1)).toMatchObject({
      action: "COMMISSION_ADJUSTED",
      details: expect.objectContaining({ previousValue: "1000bp / 100000", newValue: "850bp / 85000", reason: "Correct sales rate" }),
    });
  });

  it("allows an unapproved held commission but locks approved, payout-recorded, paid and clerk edits", async () => {
    const heldId = await insertCommission({ status: "on_hold", holdReason: "Review hold", releaseDate: "2099-01-10" });
    expect(await commissions.adjust(admin, heldId, 750, "Correct held rate")).toMatchObject({ percentBp: 750, amountCentavos: 75_000 });

    const approvedId = await insertCommission({ status: "approved", approvedAt: "2026-12-17T01:00:00.000Z", releaseDate: "2099-01-10" });
    await expect(commissions.adjust(admin, approvedId, 900, "After approval")).rejects.toMatchObject({ status: 409, code: "rate_locked" });

    const legacyHeldApprovedId = await insertCommission({
      status: "on_hold", holdReason: "Held after approval", approvedById: admin.userId, releaseDate: "2099-01-10",
    });
    await expect(commissions.adjust(admin, legacyHeldApprovedId, 900, "After legacy approval")).rejects.toMatchObject({ status: 409, code: "rate_locked" });

    const recordedPayoutId = await insertCommission({
      status: "on_hold", holdReason: "Payout check", payoutReference: "REF-1", payoutMethod: "Cash",
      payoutDate: "2026-12-15", payoutInitiatedAt: "2026-12-15T01:00:00.000Z", releaseDate: "2099-01-10",
    });
    await expect(commissions.adjust(admin, recordedPayoutId, 900, "After payout recording")).rejects.toMatchObject({ status: 409, code: "payout_recorded" });

    const paidId = await insertCommission({
      status: "paid", approvedAt: "2026-12-17T01:00:00.000Z", payoutReference: "REF-2", payoutMethod: "Cash",
      payoutDate: "2026-12-17", payoutInitiatedAt: "2026-12-17T01:00:00.000Z", payoutConfirmedAt: "2026-12-17T01:05:00.000Z",
      releaseDate: "2099-01-10",
    });
    await expect(commissions.adjust(admin, paidId, 900, "After payment")).rejects.toMatchObject({ status: 409, code: "not_adjustable" });

    const permissionId = await insertCommission({ releaseDate: "2099-01-10" });
    await expect(commissions.adjust(clerk, permissionId, 800, "No permission")).rejects.toMatchObject({ status: 403 });
  });

  it("locks a held commission after a real payout-list approval", async () => {
    const month = "2099-02";
    const id = await insertCommission({ releaseDate: `${month}-10` });
    const listId = await insertList(month, [{ commissionId: id, saleId: "", recipientMemberId: memberId, amountCentavos: 100_000 }]);

    await commissions.approvePayoutList(finance, listId);
    const approved = (await records.loadCommission(id))!;
    expect(approved).toMatchObject({ status: "approved", approvedBy: finance.userId });
    expect(approved.approvedAt).toMatch(/^20/);

    await db.dbWrite(`mutation($id: UUID!) { commission_updateMany(where: { id: { eq: $id } }, data: { status: "on_hold", holdReason: "Review after approval" }) }`, { id });
    await expect(commissions.adjust(admin, id, 900, "After approval and hold")).rejects.toMatchObject({ status: 409, code: "rate_locked" });
    expect((await records.loadCommission(id))).toMatchObject({ percentBp: 1000, amountCentavos: 100_000, status: "on_hold" });
  });

  it("keeps both concurrent rate edits and a continuous old-to-new history chain", async () => {
    const month = "2099-03";
    const id = await insertCommission({ releaseDate: `${month}-10` });
    const [first, second] = await Promise.all([
      commissions.adjust(admin, id, 700, "First correction"),
      commissions.adjust(admin, id, 800, "Second correction"),
    ]);
    expect([first.percentBp, second.percentBp].sort()).toEqual([700, 800]);

    const finalCommission = (await records.loadCommission(id))!;
    expect([700, 800]).toContain(finalCommission.percentBp);
    expect(finalCommission.amountCentavos).toBe(finalCommission.percentBp === 700 ? 70_000 : 80_000);

    const audit = await db.dbRead<{ auditEvents: Array<{ details: Record<string, unknown> }> }>(
      `query($id: String!) { auditEvents(where: { entityId: { eq: $id }, action: { eq: "COMMISSION_ADJUSTED" } }) { details } }`, { id });
    const events = audit.auditEvents.map((item) => ({ previous: item.details.previousValue as string, next: item.details.newValue as string }));
    expect(events).toHaveLength(2);
    const opening = events.find((item) => item.previous === "1000bp / 100000");
    const continuation = events.find((item) => item !== opening);
    expect(opening).toBeDefined();
    expect(continuation?.previous).toBe(opening?.next);
    expect([`700bp / 70000`, `800bp / 80000`]).toContain(continuation?.next);
    expect(`${finalCommission.percentBp}bp / ${finalCommission.amountCentavos}`).toBe(continuation?.next);

    const adjustedHistory = finalCommission.history.filter((item) => item.event === "COMMISSION_ADJUSTED");
    expect(adjustedHistory.map((item) => item.note).sort()).toEqual(["First correction", "Second correction"]);
  });

  it("updates the closed-month released total and prepared list when editing after month close", async () => {
    const month = "2099-04";
    const id = await insertCommission({ releaseDate: `${month}-10` });
    await insertClosedMonth(month, 500_000);
    const listId = await insertList(month, [{ commissionId: id, saleId: "", recipientMemberId: memberId, amountCentavos: 100_000 }]);

    await commissions.adjust(admin, id, 850, "Post-close correction");
    const closed = await readClosedMonth(month);
    expect(closed?.snapshot).toMatchObject({ releasedCommissionCentavos: 485_000, paidCommissionCentavos: 123 });
    expect((await records.loadCommissionPayoutList(listId))?.entries[0].amountCentavos).toBe(85_000);
    const audit = await db.dbRead<{ auditEvents: Array<{ details: Record<string, unknown> }> }>(
      `query($id: String!) { auditEvents(where: { entityId: { eq: $id }, action: { eq: "COMMISSION_ADJUSTED" } }) { details } }`, { id });
    expect(audit.auditEvents.at(-1)?.details).toMatchObject({
      closedMonth: month, closedMonthPreviousValue: "500000", closedMonthNewValue: "485000",
    });
  });

  it("serializes a rate edit with payout-list preparation so both the list and the closed snapshot use the new amount", async () => {
    const month = "2099-05";
    const id = await insertCommission({ releaseDate: `${month}-10` });
    await insertClosedMonth(month, 100_000);
    const results = await Promise.allSettled([
      commissions.adjust(admin, id, 800, "Race with preparation"),
      commissions.preparePayoutList(admin, month),
    ]);
    expect(results.map((item) => item.status), JSON.stringify(results.filter((item) => item.status === "rejected"))).toEqual(["fulfilled", "fulfilled"]);
    const lists = await commissions.payoutLists(admin);
    const list = lists.find((item) => item.month === month)!;
    expect(list.entries[0].amountCentavos).toBe(80_000);
    expect((await readClosedMonth(month))?.snapshot?.releasedCommissionCentavos).toBe(80_000);
  });

  it("serializes a rate edit with month close so the frozen snapshot and prepared list agree", async () => {
    const month = "2019-01";
    const id = await insertCommission({ releaseDate: `${month}-10` });
    const results = await Promise.allSettled([
      commissions.adjust(admin, id, 800, "Race with close"),
      payments.closeMonth(admin, month),
    ]);
    expect(results.map((item) => item.status), JSON.stringify(results.filter((item) => item.status === "rejected"))).toEqual(["fulfilled", "fulfilled"]);
    const closed = await readClosedMonth(month);
    expect(closed?.snapshot?.releasedCommissionCentavos).toBe(80_000);
    const lists = await commissions.payoutLists(admin);
    expect(lists.find((item) => item.month === month)?.entries[0].amountCentavos).toBe(80_000);
  });

  it("serializes a rate edit with payout-list approval and computes clawback offsets from the final amount", async () => {
    const month = "2099-06";
    const id = await insertCommission({ releaseDate: `${month}-10` });
    await insertClosedMonth(month, 100_000);
    const listId = await insertList(month, [{ commissionId: id, saleId: "", recipientMemberId: memberId, amountCentavos: 100_000 }]);
    const clawbackId = await insertClawback(id, 150_000);
    const [adjustOutcome, approveOutcome] = await Promise.allSettled([
      commissions.adjust(admin, id, 800, "Race with approval"),
      commissions.approvePayoutList(finance, listId),
    ]);
    expect(approveOutcome.status, approveOutcome.status === "rejected" ? String(approveOutcome.reason) : undefined).toBe("fulfilled");
    const finalCommission = (await records.loadCommission(id))!;
    const finalList = (await records.loadCommissionPayoutList(listId))!;
    const finalClawback = (await records.loadCommissionClawbacks()).find((item) => item.id === clawbackId)!;
    if (adjustOutcome.status === "rejected") {
      expect(adjustOutcome.reason).toMatchObject({ status: 409, code: "rate_locked" });
      expect(finalCommission.amountCentavos).toBe(100_000);
      expect(finalList.entries[0].amountCentavos).toBe(100_000);
      expect(finalClawback.recoveries.at(-1)?.amountCentavos).toBe(100_000);
    } else {
      expect(finalCommission.amountCentavos).toBe(80_000);
      expect(finalList.entries[0].amountCentavos).toBe(80_000);
      expect(finalClawback.recoveries.at(-1)?.amountCentavos).toBe(80_000);
    }
    expect(finalCommission.status).toBe("approved");
    expect(finalCommission.approvedAt).toMatch(/^20/);
  });

  it("recalculates an IGP full-stage row from its 60% stage share", async () => {
    const id = await insertCommission({
      product: "IGP", stage: "full", percentBp: 500, amountCentavos: centavosToInt64(30_000), releaseDate: "2099-01-10",
    });
    const updated = await commissions.adjust(admin, id, 1000, "Correct IGP full stage");
    expect(updated).toMatchObject({ percentBp: 1000, amountCentavos: 60_000 });
  });

  it("allows an approved zero rate and recalculates the amount to zero", async () => {
    const id = await insertCommission({ releaseDate: "2099-01-10" });
    const updated = await commissions.adjust(admin, id, 0, "Approved zero rate");
    expect(updated).toMatchObject({ percentBp: 0, amountCentavos: 0 });
  });
});
