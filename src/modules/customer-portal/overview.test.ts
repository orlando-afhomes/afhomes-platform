import { describe, expect, it } from "vitest";
import type { Membership } from "@/modules/membership/types";
import { computePointsLedger, createStayPointsState } from "@/modules/stay-points/engine";
import type { ReceiptRecord } from "./overview";
import type { GiftLedgerEntry, ResortSpend, SpendRefund, WaiverRequest } from "@/modules/stay-points/types";
import { buildOverview } from "./overview";
import type { PointsUse } from "./points-use";

// Settled and claimed 2024-03-10: the points start 2026-03-10, so year 1 runs to that day and year 2 to 2027-03-10.
const card: Membership = {
  id: "m1", customerId: "c1", contractId: "k1", productCode: "B1", status: "active", activationDate: "2024-03-10", fullSettlementDate: "2024-03-10",
  cardClaimDate: "2024-03-10", validityEndDate: "2031-03-10", cardId: "24031000001B1C01S", raNumber: null, financialHold: false, createdAt: "2024-03-10", history: [],
};
const bill = (id: string, date: string, amountCentavos: number, change: Partial<ResortSpend> = {}): ResortSpend => ({ id, membershipId: "m1", date, amountCentavos, description: "Private note", status: "verified", verificationRef: `OR-${id}`, enteredBy: "staff-1", ...change });

function overview(today: string, options: { card?: Partial<Membership>; spends?: ResortSpend[]; refunds?: SpendRefund[]; waivers?: WaiverRequest[]; persisted?: GiftLedgerEntry[]; cycles?: number; noTerms?: boolean; receipts?: ReceiptRecord[]; claimed?: number[]; auto?: boolean; used?: { weekday: number; weekend: number }; percent?: number | null; uses?: PointsUse[] } = {}) {
  const membership = { ...card, ...options.card };
  const { spends = [], refunds = [], waivers = [] } = options;
  const state = { ...createStayPointsState(), ledger: [...(options.persisted ?? [])], refunds, waivers, transferDates: (membership.transferDate ? { m1: membership.transferDate } : {}) as Record<string, string> };
  const ledger = options.noTerms ? null : computePointsLedger({
    membershipId: "m1", vipNumber: membership.cardId!, fullSettlementDate: membership.fullSettlementDate!, claimDate: membership.cardClaimDate!, validityEndDate: membership.validityEndDate!,
    financialHold: membership.financialHold, mayRelease: membership.status === "active",
    benefits: { earningCycles: options.cycles ?? 5, minSpendPerCycleCentavos: 100_000, weekdayPointsPerCycle: 7_000, weekendPointsPerCycle: 3_000 },
  }, spends, state, today);
  // Points the member already used at the resort.
  if (ledger && options.used) ledger.balances = { ...ledger.balances, spendableWeekday: ledger.balances.spendableWeekday - options.used.weekday, spendableWeekend: ledger.balances.spendableWeekend - options.used.weekend };
  return buildOverview({
    membership, customer: { displayName: "Ana Reyes Santos", firstName: "Ana" }, photoUrl: null, openedAt: "2026-05-01T17:30:00.000Z", tier: { name: "Bronze", colorKey: "bronze" },
    ledger, uses: options.uses ?? [], giftPoints: { weekday: 7_000, weekend: 3_000 }, spends, refunds, waivers, places: { b1: "Main Restaurant" }, today,
    receipts: options.receipts ?? [], claimedGifts: options.claimed ?? [1, 2, 3, 4, 5], autoClaim: options.auto ?? false, cardCode: "AFH1.X.Y", discountPercent: options.percent === undefined ? 15 : options.percent,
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

  it("ends everything after the last date of the card", () => {
    const spends = [bill("b1", "2025-05-05", 120_000)];
    expect(overview("2031-03-09", { spends }).points.total).toBe(10_000);
    const persisted: GiftLedgerEntry[] = (["weekday", "weekend"] as const).map((bucket) => ({ membershipId: "m1", vipNumber: "", tranche: 1, bucket, type: "release", points: bucket === "weekday" ? 7_000 : 3_000, date: "2026-03-10", reference: null, actorId: "system" }));
    const view = overview("2031-03-11", { spends, persisted });
    expect(view).toMatchObject({ notice: "expired", currentYear: null, points: { total: 0, state: "ready", firstPointsOn: null } });
    expect(view.events[0]).toMatchObject({ kind: "expired", weekday: 7_000, weekend: 3_000, year: null });
    expect(new Set(statuses(view).slice(1))).toEqual(new Set(["ended"]));
  });

  it("still promises a gift that falls on the last day of the card, and never one after it", () => {
    const last = (validityEndDate: string) => overview("2025-01-01", { cycles: 8, card: { validityEndDate } }).gifts.map((gift) => gift.arrivesOn).at(-1);
    expect(last("2031-03-10")).toBe("2031-03-10");
    expect(last("2031-03-09")).toBe("2030-03-10");
  });

  it("says a reported card is stopped and offers nothing to use or claim, but keeps the points and the gifts", () => {
    const spends = [bill("b1", "2025-05-05", 120_000)];
    const cardState = { issueNumber: 1, stopped: { date: "2026-05-20", condition: "lost" as const, actorId: "staff-1" } };
    const normal = overview("2026-06-01", { spends, claimed: [] });
    expect(normal).toMatchObject({ notice: null, cardCode: "AFH1.X.Y", claim: { total: 10_000 } });
    const view = overview("2026-06-01", { spends, claimed: [], card: { cardState } });
    expect(view).toMatchObject({ notice: "stopped", cardCode: null, claim: { total: 0, years: [] } });
    expect(view.points.total).toBe(10_000);
    expect(view.gifts).toEqual(normal.gifts);
    expect(view.currentYear).toBe(2);
    // A stronger reason is said first.
    expect(overview("2026-06-01", { card: { cardState, financialHold: true } }).notice).toBe("hold");
  });

  const use = (kind: PointsUse["kind"], date: string, weekday: number, weekend: number, customerId: string | null = "c1"): PointsUse => ({ id: `${kind}-${date}`, date, kind, weekday, weekend, reference: "HS-1", place: "Standard Room", customerId });

  it("tells every change of the points, so the history adds up to the balance", () => {
    const correction = (bucket: "weekday" | "weekend", points: number): GiftLedgerEntry => ({ membershipId: "m1", vipNumber: card.cardId!, tranche: 1, bucket, type: "correction", points, date: "2026-04-01", reference: bucket, actorId: "staff-1" });
    const view = overview("2026-06-01", {
      spends: [bill("b1", "2025-05-05", 120_000)], persisted: [correction("weekday", 500), correction("weekend", -200)], used: { weekday: 1_500, weekend: 300 },
      uses: [use("returned", "2026-05-02", 1_000, 0), use("used", "2026-05-02", -2_500, 0), use("lost", "2026-04-20", 0, -300)],
    });
    expect(view.events.map((event) => [event.kind, event.weekday, event.weekend])).toEqual([["returned", 1_000, 0], ["used", -2_500, 0], ["lost", 0, -300], ["corrected", 500, 0], ["corrected", 0, -200], ["received", 7_000, 3_000]]);
    expect(view.events.reduce((total, event) => total + event.weekday + event.weekend, 0)).toBe(view.points.total);
    expect(view.events[0]).toMatchObject({ place: "Standard Room", reference: "HS-1" });
    expect(JSON.stringify(view.events)).not.toContain("c1");
  });

  it("never tells the next holder what the former holder did with points", () => {
    const view = overview("2026-06-01", { card: { customerId: "c2", transferDate: "2026-04-10" }, uses: [use("used", "2026-04-20", -100, 0, "c1"), use("used", "2026-04-09", -100, 0, null), use("used", "2026-05-01", -50, 0, "c2")] });
    expect(view.events.map((event) => event.date)).toEqual(["2026-05-01"]);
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
    expect(view.purchases).toEqual([{ id: "b1", date: "2025-05-05", place: "Main Restaurant", reference: "OR-b1", grossCentavos: 120_000, excludedCentavos: 0, amountCentavos: 120_000, refundedCentavos: 0, status: "counted" }]);
  });

  it("lists bills newest first with their refunds, and nothing staff wrote", () => {
    const view = overview("2026-06-01", {
      spends: [bill("b1", "2025-05-05", 120_000), bill("b2", "2026-04-01", 10_000, { status: "voided" }), bill("b3", "2026-05-01", 10_000, { status: "submitted" })],
      refunds: [{ id: "r1", spendId: "b1", date: "2025-06-01", amountCentavos: 5_000, reason: "Private reason", actorId: "staff-1" }],
    });
    expect(view.purchases.map((item) => [item.id, item.status, item.refundedCentavos])).toEqual([["b3", "checking", 0], ["b2", "not_counted", 0], ["b1", "counted", 5_000]]);
    const text = JSON.stringify(view);
    for (const secret of ["Private", "staff-", "\"c1\"", "\"k1\""]) expect(text).not.toContain(secret);
  });

  it("shows the receipt number, the whole bill and the part that does not count", () => {
    const view = overview("2026-06-01", { spends: [bill("b1", "2026-05-05", 100_000, { grossCentavos: 120_000, excludedCentavos: 20_000 }), bill("b2", "2026-04-01", 50_000, { verificationRef: undefined })] });
    expect(view.purchases[0]).toMatchObject({ reference: "OR-b1", grossCentavos: 120_000, excludedCentavos: 20_000, amountCentavos: 100_000 });
    // An old bill holds only the amount that counts.
    expect(view.purchases[1]).toMatchObject({ reference: null, place: null, grossCentavos: 50_000, excludedCentavos: 0, amountCentavos: 50_000 });
  });

  it("passes on the discount of the contract, or none when the contract does not state one", () => {
    expect(overview("2026-06-01").member.discountPercent).toBe(15);
    expect(overview("2026-06-01", { percent: 0 }).member.discountPercent).toBe(0);
    expect(overview("2026-06-01", { percent: null }).member.discountPercent).toBeNull();
  });

  it("gives a card code only while the card can be used", () => {
    expect(overview("2026-06-01").cardCode).toBe("AFH1.X.Y");
    for (const change of [{ financialHold: true }, { status: "suspended" as const }, { status: "expired" as const }, { validityEndDate: "2026-05-31" }]) expect(overview("2026-06-01", { card: change }).cardCode).toBeNull();
  });
});

describe("points to claim", () => {
  const one = [bill("b1", "2025-05-05", 120_000)];
  const two = [...one, bill("b2", "2026-04-01", 100_000)];
  const none = { weekday: 0, weekend: 0, total: 0, years: [], auto: false };
  const carried: GiftLedgerEntry[] = [{ membershipId: "m1", vipNumber: "", tranche: 3, bucket: "weekday", type: "carry_in", points: 4_000, date: "2024-03-10", reference: null, actorId: "staff-1" }];
  const full = (view: ReturnType<typeof overview>) => [view.points.weekday + view.claim.weekday, view.points.weekend + view.claim.weekend, view.points.total + view.claim.total];

  it("has nothing to claim before a gift arrives, or without gift terms", () => {
    expect(overview("2025-06-01", { spends: one, claimed: [] }).claim).toEqual(none);
    expect(overview("2026-06-01", { spends: one, claimed: [], noTerms: true }).claim).toEqual(none);
  });

  it("keeps one or two gift years apart until they are claimed, and never changes the whole balance", () => {
    const first = overview("2026-06-01", { spends: one, claimed: [] });
    expect(first.claim).toEqual({ weekday: 7_000, weekend: 3_000, total: 10_000, years: [1], auto: false });
    // Ready, only not claimed yet.
    expect(first.points).toMatchObject({ state: "ready", total: 0 });
    const both = overview("2027-04-01", { spends: two, claimed: [] });
    expect(both.claim).toEqual({ weekday: 14_000, weekend: 6_000, total: 20_000, years: [1, 2], auto: false });
    const second = overview("2027-04-01", { spends: two, claimed: [1] });
    expect(second).toMatchObject({ claim: { total: 10_000, years: [2] }, points: { weekday: 7_000, weekend: 3_000, total: 10_000 } });
    const done = overview("2027-04-01", { spends: two, claimed: [1, 2] });
    expect(done).toMatchObject({ claim: none, points: { total: 20_000 } });
    for (const view of [both, second, done]) expect(full(view)).toEqual([14_000, 6_000, 20_000]);
  });

  it("never offers more than what is left after staff used some", () => {
    const some = overview("2026-06-01", { spends: one, claimed: [], used: { weekday: 5_000, weekend: 0 } });
    expect(some.claim).toEqual({ weekday: 2_000, weekend: 3_000, total: 5_000, years: [1], auto: false });
    expect(full(some)).toEqual([2_000, 3_000, 5_000]);
    // Year 1 was claimed and partly used, so all of year 2 can still be claimed.
    const later = overview("2027-04-01", { spends: two, claimed: [1], used: { weekday: 5_000, weekend: 3_000 } });
    expect(later).toMatchObject({ claim: { weekday: 7_000, weekend: 3_000 }, points: { weekday: 2_000, weekend: 0, total: 2_000 } });
    expect(overview("2026-06-01", { spends: one, claimed: [], used: { weekday: 7_000, weekend: 3_000 } }).claim).toEqual(none);
  });

  it("offers nothing while the card is stopped, and shows the whole balance as before", () => {
    const persisted: GiftLedgerEntry[] = (["weekday", "weekend"] as const).map((bucket) => ({ membershipId: "m1", vipNumber: "", tranche: 1, bucket, type: "release", points: bucket === "weekday" ? 7_000 : 3_000, date: "2026-03-10", reference: null, actorId: "system" }));
    for (const change of [{ financialHold: true }, { status: "suspended" as const }]) {
      expect(overview("2026-06-01", { card: change, spends: one, persisted, claimed: [] })).toMatchObject({ claim: none, points: { total: 10_000 } });
    }
    expect(overview("2031-03-11", { spends: one, persisted, claimed: [] })).toMatchObject({ notice: "expired", claim: none, points: { total: 0 } });
  });

  it("offers nothing when the app claims by itself", () => {
    expect(overview("2026-06-01", { spends: one, claimed: [], auto: true })).toMatchObject({ claim: { ...none, auto: true }, points: { total: 10_000 } });
  });

  it("does not ask to claim points carried from the replaced card", () => {
    expect(overview("2025-01-01", { persisted: carried, claimed: [] })).toMatchObject({ claim: none, points: { state: "ready", total: 4_000 } });
    const view = overview("2026-06-01", { persisted: carried, spends: one, claimed: [] });
    expect(view).toMatchObject({ claim: { weekday: 7_000, weekend: 3_000, years: [1] }, points: { weekday: 4_000, weekend: 0, total: 4_000 } });
    expect(full(view)).toEqual([11_000, 3_000, 14_000]);
  });

  it("never offers the former holder's gift to the new holder", () => {
    const closed: GiftLedgerEntry[] = (["weekday", "weekend"] as const).map((bucket) => ({ membershipId: "m1", vipNumber: "", tranche: 1, bucket, type: "transfer", points: bucket === "weekday" ? 7_000 : 3_000, date: "2026-07-01", reference: "APR-1", actorId: "staff-1" }));
    const moved = { card: { transferDate: "2026-07-01" }, spends: two, persisted: closed, claimed: [] };
    expect(overview("2026-09-01", moved)).toMatchObject({ claim: none, points: { total: 0 } });
    // The first gift after the transfer is the new holder's own.
    expect(overview("2027-04-01", moved)).toMatchObject({ claim: { total: 10_000, years: [2] }, points: { total: 0 } });
  });
});

describe("receipts the member sent", () => {
  const today = "2026-06-01";
  const receipt = (id: string, change: Partial<ReceiptRecord> = {}): ReceiptRecord => ({ id, customerId: "c1", date: "2026-05-05", place: "Main Restaurant", number: `OR ${id}`, grossCentavos: 120_000, status: "sent", reason: null, decidedAt: null, ...change });
  const declined = (id: string, decidedAt: string | null) => receipt(id, { status: "declined", reason: "not_found", decidedAt });
  const shown = (receipts: ReceiptRecord[]) => overview(today, { receipts }).receipts;

  it("shows a waiting and a refused receipt, newest first, and nothing more than the member typed", () => {
    expect(shown([receipt("1", { date: "2026-05-01" }), { ...declined("2", "2026-05-20T01:00:00.000Z"), place: null }])).toEqual([
      { id: "2", date: "2026-05-05", place: null, number: "OR 2", grossCentavos: 120_000, status: "declined", reason: "not_found" },
      { id: "1", date: "2026-05-01", place: "Main Restaurant", number: "OR 1", grossCentavos: 120_000, status: "sent", reason: null },
    ]);
  });

  it("hides another holder's receipts and the ones saved as a bill", () => {
    expect(shown([receipt("1", { customerId: "c2" }), receipt("2", { status: "saved", decidedAt: "2026-05-20T01:00:00.000Z" })])).toEqual([]);
  });

  it("hides a refused receipt after 90 days, counted in Manila days", () => {
    // 2026-03-03 is 90 days before. 16:00 UTC is already the next day in Manila.
    expect(shown([declined("1", "2026-03-02T16:00:00.000Z")])).toHaveLength(1);
    expect(shown([declined("1", "2026-03-02T15:59:59.000Z")])).toEqual([]);
    expect(shown([declined("1", null)])).toEqual([]);
    // A receipt that still waits stays, however old it is.
    expect(shown([receipt("1", { date: "2024-04-01" })])).toHaveLength(1);
  });
});
