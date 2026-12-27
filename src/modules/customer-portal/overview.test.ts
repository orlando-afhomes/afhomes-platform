import { describe, expect, it } from "vitest";
import type { Membership } from "@/modules/membership/types";
import { computePointsLedger, createStayPointsState } from "@/modules/stay-points/engine";
import type { GiftLedgerEntry, ResortSpend, SpendRefund, WaiverRequest } from "@/modules/stay-points/types";
import { buildOverview } from "./overview";

// Settled and claimed 2024-03-10: the points start 2026-03-10, so year 1 runs to that day and year 2 to 2027-03-10.
const card: Membership = {
  id: "m1", customerId: "c1", contractId: "k1", productCode: "B1", status: "active", activationDate: "2024-03-10", fullSettlementDate: "2024-03-10",
  cardClaimDate: "2024-03-10", validityEndDate: "2031-03-10", cardId: "24031000001B1C01S", raNumber: null, financialHold: false, createdAt: "2024-03-10", history: [],
};
const bill = (id: string, date: string, amountCentavos: number, change: Partial<ResortSpend> = {}): ResortSpend => ({ id, membershipId: "m1", date, amountCentavos, description: "Private note", status: "verified", verificationRef: `OR-${id}`, enteredBy: "staff-1", ...change });

function overview(today: string, options: { card?: Partial<Membership>; spends?: ResortSpend[]; refunds?: SpendRefund[]; waivers?: WaiverRequest[]; persisted?: GiftLedgerEntry[]; cycles?: number; noTerms?: boolean } = {}) {
  const membership = { ...card, ...options.card };
  const { spends = [], refunds = [], waivers = [] } = options;
  const state = { ...createStayPointsState(), ledger: [...(options.persisted ?? [])], refunds, waivers, transferDates: (membership.transferDate ? { m1: membership.transferDate } : {}) as Record<string, string> };
  const ledger = options.noTerms ? null : computePointsLedger({
    membershipId: "m1", vipNumber: membership.cardId!, fullSettlementDate: membership.fullSettlementDate!, claimDate: membership.cardClaimDate!, validityEndDate: membership.validityEndDate!,
    financialHold: membership.financialHold, mayRelease: membership.status === "active",
    benefits: { earningCycles: options.cycles ?? 5, minSpendPerCycleCentavos: 100_000, weekdayPointsPerCycle: 7_000, weekendPointsPerCycle: 3_000 },
  }, spends, state, today);
  return buildOverview({
    membership, customer: { displayName: "Ana Reyes Santos", firstName: "Ana" }, photoUrl: null, openedAt: "2026-05-01T17:30:00.000Z", tier: { name: "Bronze", colorKey: "bronze" },
    ledger, giftPoints: { weekday: 7_000, weekend: 3_000 }, spends, refunds, waivers, places: { b1: "Main Restaurant" }, today,
  });
}
const statuses = (view: ReturnType<typeof overview>) => view.gifts.map((gift) => gift.status);

describe("buildOverview", () => {
  it("shows the first gift as an estimate while nothing has arrived", () => {
    const view = overview("2025-01-01");
    expect(view.points).toEqual({ state: "waiting", weekday: 0, weekend: 0, total: 0, firstPointsOn: "2026-03-10", goalNeeded: true, estimated: true });
    expect(view.gifts[0]).toMatchObject({ year: 1, from: "2024-03-10", to: "2026-03-10", arrivesOn: "2026-03-10", estimated: true, status: "current" });
    expect(statuses(view)).toEqual(["current", "later", "later", "later", "later"]);
    expect(view.currentYear).toBe(1);
  });

  it("shows a received gift, one line for both halves, and the running year", () => {
    const view = overview("2026-06-01", { spends: [bill("b1", "2025-05-05", 120_000)] });
    expect(view.points).toMatchObject({ state: "ready", weekday: 7_000, weekend: 3_000, total: 10_000, firstPointsOn: null, estimated: false });
    expect(statuses(view).slice(0, 2)).toEqual(["received", "current"]);
    expect(view.gifts[1]).toMatchObject({ from: "2026-03-11", to: "2027-03-10" });
    expect(view.currentYear).toBe(2);
    expect(view.events).toEqual([{ id: "received-2026-03-10-1", date: "2026-03-10", kind: "received", weekday: 7_000, weekend: 3_000, year: 1 }]);
    // 2026-05-01 17:30 UTC is already 2 May in Manila.
    expect(view.member.appOpenedOn).toBe("2026-05-02");
  });

  it("keeps the gift day itself open, because a bill of that day still counts", () => {
    expect(statuses(overview("2026-03-10"))[0]).toBe("current");
    expect(statuses(overview("2026-03-11"))[0]).toBe("not_received");
  });

  it("says a missed year is still being checked while waiting bills could complete it", () => {
    const enough = overview("2026-06-01", { spends: [bill("b1", "2025-05-05", 60_000), bill("b2", "2025-06-05", 40_000, { status: "submitted" })] });
    expect(enough.gifts[0]).toMatchObject({ status: "checking", approvedCentavos: 60_000, pendingCentavos: 40_000 });
    expect(statuses(overview("2026-06-01", { spends: [bill("b2", "2025-06-05", 40_000, { status: "submitted" })] }))[0]).toBe("not_received");
  });

  it.each([["hold", { financialHold: true }], ["suspended", { status: "suspended" as const }]])("shows an earned gift that waits for the card as on hold (%s)", (notice, change) => {
    const view = overview("2026-06-01", { card: change, spends: [bill("b1", "2025-05-05", 120_000)] });
    expect(view.notice).toBe(notice);
    expect(statuses(view)[0]).toBe("on_hold");
    expect(view.points.state).toBe("waiting");
  });

  it("ends everything on the last date of the card", () => {
    const spends = [bill("b1", "2025-05-05", 120_000)];
    expect(overview("2031-03-09", { spends }).points.total).toBe(10_000);
    const persisted: GiftLedgerEntry[] = (["weekday", "weekend"] as const).map((bucket) => ({ membershipId: "m1", vipNumber: "", tranche: 1, bucket, type: "release", points: bucket === "weekday" ? 7_000 : 3_000, date: "2026-03-10", reference: null, actorId: "system" }));
    const view = overview("2031-03-10", { spends, persisted });
    expect(view).toMatchObject({ notice: "expired", currentYear: null, points: { total: 0, state: "ready", firstPointsOn: null } });
    expect(view.events[0]).toMatchObject({ kind: "expired", weekday: 7_000, weekend: 3_000, year: null });
    expect(new Set(statuses(view).slice(1))).toEqual(new Set(["ended"]));
  });

  it("never promises a gift that falls on or after the last date of the card", () => {
    expect(overview("2025-01-01", { cycles: 8 }).gifts.map((gift) => gift.arrivesOn).at(-1)).toBe("2030-03-10");
  });

  it("hides the former holder's bills, events and gift years after a transfer, but keeps the total of the running year", () => {
    const spends = [bill("old", "2025-05-05", 120_000), bill("run", "2026-04-01", 100_000), bill("new", "2026-08-01", 5_000)];
    const closed: GiftLedgerEntry[] = (["weekday", "weekend"] as const).map((bucket) => ({ membershipId: "m1", vipNumber: "", tranche: 1, bucket, type: "transfer", points: bucket === "weekday" ? 7_000 : 3_000, date: "2026-07-01", reference: "APR-1", actorId: "staff-1" }));
    const view = overview("2026-09-01", { card: { transferDate: "2026-07-01" }, spends, persisted: closed });
    expect(view.purchases.map((item) => item.id)).toEqual(["new"]);
    expect(view.events).toEqual([]);
    expect(view.gifts[0]).toMatchObject({ year: 2, status: "current", approvedCentavos: 105_000 });
    expect(view.points).toMatchObject({ state: "waiting", total: 0, firstPointsOn: "2027-03-10" });
  });

  it("shows points carried from the replaced card without a gift year", () => {
    const persisted: GiftLedgerEntry[] = [{ membershipId: "m1", vipNumber: "", tranche: 3, bucket: "weekday", type: "carry_in", points: 4_000, date: "2024-03-10", reference: null, actorId: "staff-1" }];
    const view = overview("2025-01-01", { persisted });
    expect(view.points).toMatchObject({ state: "ready", weekday: 4_000, total: 4_000, firstPointsOn: "2026-03-10", estimated: true });
    expect(view.events).toEqual([{ id: "carried-2024-03-10", date: "2024-03-10", kind: "carried", weekday: 4_000, weekend: 0, year: null }]);
  });

  it("shows a gift given by exception on its later date", () => {
    const waivers: WaiverRequest[] = [{ id: "w1", membershipId: "m1", tranche: 1, date: "2026-04-01", ground: "Hospitalization or serious illness", supportingReference: "MED-1", requestedBy: "staff-1", decision: { granted: true, actorId: "staff-2", date: "2026-05-01", reason: "ok", releaseDate: "2026-07-01" } }];
    expect(overview("2026-06-01", { waivers }).gifts[0]).toMatchObject({ status: "later", arrivesOn: "2026-07-01" });
    expect(overview("2026-07-01", { waivers }).gifts[0].status).toBe("received");
  });

  it("does not promise a gift whose year already closed below the goal", () => {
    // Settled 14 months before the card was claimed: year 1 stops counting on 2026-03-10, but its gift day is 2027-05-10.
    const late = { cardClaimDate: "2025-05-10" };
    const view = overview("2026-06-01", { card: late });
    expect(view.gifts[0]).toMatchObject({ status: "not_received", arrivesOn: "2027-05-10" });
    expect(view.points).toMatchObject({ firstPointsOn: "2028-05-10", goalNeeded: true });
    // A year that closed at its goal still arrives on its own day, and needs no more spending.
    expect(overview("2026-06-01", { card: late, spends: [bill("b1", "2025-06-05", 100_000)] }).points).toMatchObject({ firstPointsOn: "2027-05-10", goalNeeded: false });
  });

  it("says that spending is still needed only when it is", () => {
    expect(overview("2025-06-01", { spends: [bill("b1", "2025-05-05", 99_999)] }).points.goalNeeded).toBe(true);
    expect(overview("2025-06-01", { spends: [bill("b1", "2025-05-05", 100_000)] }).points.goalNeeded).toBe(false);
    const granted: WaiverRequest = { id: "w1", membershipId: "m1", tranche: 1, date: "2026-04-01", ground: "Hospitalization or serious illness", supportingReference: "MED-1", requestedBy: "staff-1", decision: { granted: true, actorId: "staff-2", date: "2026-05-01", reason: "ok", releaseDate: "2026-07-01" } };
    expect(overview("2026-06-01", { waivers: [granted] }).points).toMatchObject({ firstPointsOn: "2026-07-01", goalNeeded: false });
    expect(overview("2026-06-01", { waivers: [granted] }).gifts[0].goalNeeded).toBe(false);
    const refused = { ...granted, decision: { ...granted.decision!, granted: false, releaseDate: null } };
    expect(overview("2026-06-01", { waivers: [refused] }).points).toMatchObject({ firstPointsOn: "2027-03-10", goalNeeded: true });
    // Nothing to wait for.
    expect(overview("2026-06-01", { spends: [bill("b1", "2025-05-05", 120_000)] }).points).toMatchObject({ firstPointsOn: null, goalNeeded: false });
  });

  it("does not show the former holder's dates to the new holder of a transferred card", () => {
    expect(overview("2026-09-01").member).toMatchObject({ activatedOn: "2024-03-10", claimedOn: "2024-03-10" });
    expect(overview("2026-09-01", { card: { transferDate: "2026-07-01" } }).member).toMatchObject({ activatedOn: "2026-07-01", claimedOn: null });
    expect(overview("2026-09-01", { card: { transferDate: "2026-07-01", cardClaimDate: "2026-07-01" } }).member.claimedOn).toBeNull();
    expect(overview("2026-09-01", { card: { transferDate: "2026-07-01", cardClaimDate: "2026-07-20" } }).member.claimedOn).toBe("2026-07-20");
  });

  it("asks the member to call when the contract has no gift terms, and still lists the bills", () => {
    const view = overview("2026-06-01", { noTerms: true, spends: [bill("b1", "2025-05-05", 120_000)] });
    expect(view).toMatchObject({ points: { state: "unavailable" }, gifts: [], currentYear: null });
    expect(view.purchases).toEqual([{ id: "b1", date: "2025-05-05", place: "Main Restaurant", amountCentavos: 120_000, refundedCentavos: 0, status: "counted" }]);
  });

  it("lists bills newest first with their refunds, and nothing staff wrote", () => {
    const view = overview("2026-06-01", {
      spends: [bill("b1", "2025-05-05", 120_000), bill("b2", "2026-04-01", 10_000, { status: "voided" }), bill("b3", "2026-05-01", 10_000, { status: "submitted" })],
      refunds: [{ id: "r1", spendId: "b1", date: "2025-06-01", amountCentavos: 5_000, reason: "Private reason", actorId: "staff-1" }],
    });
    expect(view.purchases.map((item) => [item.id, item.status, item.refundedCentavos])).toEqual([["b3", "checking", 0], ["b2", "not_counted", 0], ["b1", "counted", 5_000]]);
    const text = JSON.stringify(view);
    for (const secret of ["Private", "staff-", "OR-b1", "\"c1\"", "\"k1\""]) expect(text).not.toContain(secret);
  });
});
