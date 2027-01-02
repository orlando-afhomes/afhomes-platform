import { describe, expect, it } from "vitest";
import { listPayouts, paybackNeedsCheck, paybackStillPlanned, selectedPayouts } from "./payout-net";
import type { CommissionPayoutList } from "./types";

const item = (id: string, amountCentavos: number, extra = {}) => ({
  id, recipientMemberId: "m1", recipientName: "Ana", amountCentavos, status: "approved" as const, payout: null, ...extra,
});
const payout = { payoutDate: "2026-12-15", confirmedAt: null } as never;
const list = (offset: number, extra: Partial<CommissionPayoutList> = {}): CommissionPayoutList => ({
  id: "list", month: "2026-11", preparedBy: "", preparedAt: "", approvedBy: "f", approvedAt: "2026-12-01T00:00:00Z",
  entries: [{ commissionId: "a", saleId: "s", recipientMemberId: "m1", amountCentavos: 10_000 }, { commissionId: "b", saleId: "s", recipientMemberId: "m1", amountCentavos: 5_000 }],
  offsets: [{ recipientMemberId: "m1", clawbackId: "k", amountCentavos: offset }], ...extra,
});

describe("net payouts", () => {
  it("does not treat a payback as taken until the payout it comes out of was sent", () => {
    const clawback = (id: string, amountCentavos: number) => ({ id, recipientMemberId: "m1", recoveries: [{ date: "", actorId: "", amountCentavos, reference: `PAYOUT-OFFSET:list:${id}` }] }) as never;
    const planned = (commissions: object[], own = clawback("k", 9_000), all = [own]) => paybackStillPlanned(own, [list(9_000)], commissions as never, all);
    expect(planned([item("a", 10_000), item("b", 5_000)])).toBe(true);
    expect(planned([item("a", 10_000, { status: "paid", payout }), item("b", 5_000, { status: "on_hold" })])).toBe(false);
    expect(planned([item("a", 10_000, { status: "on_hold" }), item("b", 5_000, { status: "paid", payout })])).toBe(true);
    // Two paybacks on one list: the sent payout must cover both.
    expect(planned([item("a", 10_000, { status: "paid", payout }), item("b", 5_000)], clawback("k", 9_000), [clawback("k", 9_000), clawback("k2", 4_000)])).toBe(true);
    expect(planned([], clawback("k", 0))).toBe(false);
  });

  it("takes the payback out per seller and leaves held commissions out of the list", () => {
    expect(listPayouts(list(12_000), [item("a", 10_000), item("b", 5_000)])).toEqual([{ memberId: "m1", name: "Ana", grossCentavos: 15_000, paybackCentavos: 12_000, netCentavos: 3_000 }]);
    expect(listPayouts(list(5_000), [item("a", 10_000, { status: "on_hold" }), item("b", 5_000)])).toMatchObject([{ grossCentavos: 5_000, netCentavos: 0 }]);
    expect(listPayouts(list(5_000, { approvedAt: null }), [item("a", 10_000, { status: "released" }), item("b", 5_000, { status: "cancelled" })])).toMatchObject([{ grossCentavos: 10_000, netCentavos: 5_000 }]);
  });

  it("charges the payback to whichever commission is paid first, never twice and never below zero", () => {
    const [a, b] = [item("a", 10_000), item("b", 5_000)];
    expect(selectedPayouts([b], [a, b], [list(12_000)])).toMatchObject([{ grossCentavos: 5_000, paybackCentavos: 5_000, netCentavos: 0 }]);
    const recorded = item("b", 5_000, { payout });
    expect(selectedPayouts([a], [a, recorded], [list(12_000)])).toMatchObject([{ grossCentavos: 10_000, paybackCentavos: 7_000, netCentavos: 3_000 }]);
    expect(selectedPayouts([a, b], [a, b], [list(12_000)])).toMatchObject([{ grossCentavos: 15_000, paybackCentavos: 12_000, netCentavos: 3_000 }]);
  });

  it("asks for a check by hand only when a payout was voided on a list that takes this seller's payback out", () => {
    const [a, b] = [item("a", 10_000), item("b", 5_000, { previousPayouts: [{ voidedAt: "2026-12-20" }] })];
    expect(paybackNeedsCheck([a], [a, b], [list(12_000)])).toBe(true);
    expect(paybackNeedsCheck([a], [a, item("b", 5_000)], [list(12_000)])).toBe(false);
    expect(paybackNeedsCheck([a], [a, b], [list(0, { offsets: [] })])).toBe(false);
    expect(paybackNeedsCheck([a], [a, b], [list(12_000, { approvedAt: null })])).toBe(false);
  });

  it("ignores lists that wait for approval and other sellers", () => {
    const other = item("z", 9_000, { recipientMemberId: "m2", recipientName: "Ben" });
    expect(selectedPayouts([item("a", 10_000), other], [], [list(12_000, { approvedAt: null })]).map((row) => row.netCentavos)).toEqual([10_000, 9_000]);
    expect(selectedPayouts([other], [other], [list(12_000)])).toMatchObject([{ paybackCentavos: 0, netCentavos: 9_000 }]);
  });
});
