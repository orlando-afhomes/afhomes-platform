import { describe, expect, it } from "vitest";
import type { Commission, CommissionClawback, CommissionStage, FrozenCommissionRate } from "@/modules/commissions/types";
import { carriedCentavosOf, igpCommissionCredit, igpCommissionPlan, igpCommissionReview, igpReviewReason, igpSalePlan, igpStoppedReview, type IgpCommissionHistory } from "./commissions";

const DSC: FrozenCommissionRate = { memberId: "ana", role: "DSC", rateBp: 300 };
const DRI: FrozenCommissionRate = { memberId: "ben", role: "DRI", rateBp: 100 };
const PRICE = 200_000_000;
const BOTH = { stage1: true, full: true };

const row = (overrides: Partial<Commission>): Commission => ({
  id: "c1", saleId: "old", contractId: "", recipientMemberId: "ana", recipientName: "Ana", recipientDesignation: "SM", basisCentavos: PRICE, percentBp: 300,
  amountCentavos: 2_400_000, product: "IGP", role: "DSC", stage: "stage1", status: "paid", approvedBy: "", approvedAt: "", holdReason: null, payout: null, history: [], ...overrides,
});
const carried = (carriedCentavos: number): Commission["history"] => [{ at: "", actorId: "", event: "COMMISSION_RELEASED", note: null, carriedCentavos }];
const payback = (overrides: Partial<CommissionClawback>): CommissionClawback => ({
  id: "p1", commissionId: "c1", saleId: "old", recipientMemberId: "ana", trigger: "default", raisedDate: "2026-12-01", amountCentavos: 2_400_000, recoveries: [], writeOff: null, ...overrides,
});
const recovered = (amountCentavos: number) => [{ date: "2026-12-02", amountCentavos, reference: "R1", actorId: "fin" }];
const writeOff = { date: "2026-12-03", actorId: "fin", reason: "Not collectable." };

const plan = (overrides: Partial<Parameters<typeof igpCommissionPlan>[0]> = {}) => igpCommissionPlan({
  priceCentavos: PRICE, rates: [DSC, DRI], reached: BOTH, existing: [], credit: new Map(), knownMemberIds: new Set(["ana", "ben"]), ...overrides,
});
const short = (due: readonly { role: string; stage: CommissionStage; amountCentavos: number; carriedCentavos: number }[]) => due.map((item) => [item.role, item.stage, item.amountCentavos, item.carriedCentavos]);

describe("igpCommissionPlan", () => {
  it("splits each commission 40% and 60%, adding up to the whole", () => {
    expect(short(plan({ reached: { stage1: true, full: false } }).due)).toEqual([["DSC", "stage1", 2_400_000, 0], ["DRI", "stage1", 800_000, 0]]);
    const both = plan().due;
    expect(both.filter((item) => item.role === "DSC").reduce((sum, item) => sum + item.amountCentavos, 0)).toBe(PRICE * 3 / 100);
    expect(both).toHaveLength(4);
    expect(plan({ reached: { stage1: false, full: false } }).due).toEqual([]);
  });

  it("keeps two rows for one person who is closing seller and referrer, and none for a zero rate", () => {
    expect(short(plan({ rates: [DSC, { ...DRI, memberId: "ana" }], reached: { stage1: true, full: false } }).due).map(([role]) => role)).toEqual(["DSC", "DRI"]);
    expect(plan({ rates: [{ ...DSC, rateBp: 0 }] })).toEqual({ due: [], leftoverCentavos: 0, problems: [] });
  });

  it("flags one person's broken commission and still creates the other's", () => {
    // 2% of ₱1,000,005.00 is whole, 1.25% is not.
    const rounding = plan({ priceCentavos: 100_000_500, rates: [{ ...DSC, rateBp: 200 }, { ...DRI, rateBp: 125 }] });
    expect(short(rounding.due).map(([role]) => role)).toEqual(["DSC", "DSC"]);
    expect(rounding.problems).toEqual([expect.stringContaining("The referrer's commission is not a whole centavo.")]);
    const deleted = plan({ knownMemberIds: new Set(["ben"]) });
    expect(deleted.due.every((item) => item.role === "DRI")).toBe(true);
    expect(deleted.problems).toEqual(["The closing seller's record was deleted, so their commission was not created."]);
  });

  it("never creates a stage that already has a row on this number, whatever its status", () => {
    for (const status of ["released", "on_hold", "paid", "cancelled"] as const) {
      expect(short(plan({ rates: [DSC], existing: [row({ saleId: "new", status })] }).due)).toEqual([["DSC", "full", 3_600_000, 0]]);
    }
  });

  it("takes what was already paid out of stage 1 first, then out of full payment, and reports the rest", () => {
    const credit = (amount: number) => plan({ rates: [DSC], credit: new Map([["DSC:ana", amount]]) });
    expect(short(credit(1_000_000).due)).toEqual([["DSC", "stage1", 1_400_000, 1_000_000], ["DSC", "full", 3_600_000, 0]]);
    expect(short(credit(3_000_000).due)).toEqual([["DSC", "full", 3_000_000, 600_000]]);
    expect(credit(6_000_000)).toEqual({ due: [], leftoverCentavos: 0, problems: [] });
    expect(credit(6_000_001)).toMatchObject({ due: [], leftoverCentavos: 1 });
    // Money paid to a person who is not on the new number is never silently dropped.
    expect(plan({ rates: [DSC], credit: new Map([["DRI:cara", 500]]) }).leftoverCentavos).toBe(500);
  });

  it("does not take the same credit twice when full payment comes later", () => {
    const later = plan({ priceCentavos: 300_000_000, rates: [DSC], credit: new Map([["DSC:ana", 2_400_000]]), existing: [row({ saleId: "new", amountCentavos: 1_200_000, history: carried(2_400_000) })] });
    expect(short(later.due)).toEqual([["DSC", "full", 5_400_000, 0]]);
    // ₱24,000.00 on the old number + ₱12,000.00 + ₱54,000.00 = 3% of ₱3,000,000.00.
    expect(2_400_000 + 1_200_000 + 5_400_000).toBe(300_000_000 * 3 / 100);
  });
});

describe("igpCommissionCredit", () => {
  const credit = (clawbacks: CommissionClawback[], rows = [row({})]) => igpCommissionCredit(rows, clawbacks).get("DSC:ana") ?? 0;

  it("counts only paid rows, added up over every earlier number", () => {
    expect(credit([])).toBe(2_400_000);
    expect(credit([], [row({ status: "cancelled" }), row({ id: "c2", status: "on_hold" })])).toBe(0);
    expect(credit([], [row({}), row({ id: "c2", saleId: "middle", amountCentavos: 1_200_000 })])).toBe(3_600_000);
  });

  it("gives nothing while a payback is open and what was kept once it is written off", () => {
    expect(credit([payback({})])).toBe(0);
    expect(credit([payback({ recoveries: recovered(2_400_000) })])).toBe(0);
    expect(credit([payback({ writeOff })])).toBe(2_400_000);
    expect(credit([payback({ writeOff, recoveries: recovered(1_000_000) })])).toBe(1_400_000);
  });
});

describe("igpSalePlan and igpCommissionReview", () => {
  const sale = { id: "new", priceCentavos: PRICE, commissionRates: [DSC], stage1Date: "2026-12-05", fullPaymentDate: null };
  const history = (overrides: Partial<IgpCommissionHistory>): IgpCommissionHistory => ({ commissions: [], clawbacks: [], earlierIds: ["old"], earlierStages: { stage1: false, full: false }, knownMemberIds: new Set(["ana"]), ...overrides });

  it("creates the stage again when the unpaid row of the old number was cancelled at the reissue", () => {
    const due = igpSalePlan(sale, history({ earlierStages: { stage1: true, full: false }, commissions: [row({ status: "cancelled", history: [{ at: "", actorId: "", event: "COMMISSION_CANCELLED", note: null, reissued: true }] })] })).due;
    expect(due).toMatchObject([{ stage: "stage1", amountCentavos: 2_400_000, checkFirst: false }]);
  });

  it("asks for a check when Finance cancelled the old row by hand, because it may be paid outside", () => {
    expect(igpSalePlan(sale, history({ earlierStages: { stage1: true, full: false }, commissions: [row({ status: "cancelled" })] })).due).toMatchObject([{ stage: "stage1", checkFirst: true }]);
  });

  it("asks for a check when an old number reached the stage and no row exists for it", () => {
    expect(igpSalePlan(sale, history({ earlierStages: { stage1: true, full: false } })).due).toMatchObject([{ stage: "stage1", checkFirst: true }]);
    expect(igpSalePlan(sale, history({})).due).toMatchObject([{ checkFirst: false }]);
  });

  it("names what is still missing and is empty when nothing is", () => {
    expect(igpCommissionReview(sale, history({}))).toBe("The 40% commission was not created yet. Check if it was already paid, then use Create Commissions.");
    expect(igpCommissionReview({ ...sale, fullPaymentDate: "2026-12-06" }, history({ commissions: [row({ saleId: "new" })] }))).toContain("The full payment commission was not created yet.");
    expect(igpCommissionReview(sale, history({ commissions: [row({ saleId: "new" })] }))).toBeNull();
    expect(igpCommissionReview({ ...sale, commissionRates: [] }, history({}))).toBe("No commission rate is saved on this sale. Use Create Commissions.");
    expect(igpCommissionReview({ ...sale, commissionRates: [], stage1Date: null }, history({}))).toBeNull();
    expect(igpCommissionReview(sale, history({ commissions: [row({ amountCentavos: 7_000_000 })] }))).toBe("Commission already paid on the old number is ₱10,000.00 more than the new number earns. Finance must decide.");
  });

  it("joins reasons once each", () => {
    expect(igpReviewReason([null, "A.", "A.", "B."])).toBe("A. B.");
    expect(igpReviewReason([null])).toBeNull();
    expect(igpStoppedReview("full")).toContain("100%");
    expect(carriedCentavosOf(row({ history: carried(5) }))).toBe(5);
    expect(carriedCentavosOf(row({}))).toBe(0);
  });
});
