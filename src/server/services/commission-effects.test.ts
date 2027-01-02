// @vitest-environment node
// The commission builders shared by VIP and property (IGP) sales: the property options never change what a VIP sale writes.
import { describe, expect, it } from "vitest";
import type { Commission, FrozenCommissionRate } from "@/modules/commissions/types";
import type { Actor } from "@/server/auth/actor";
import { applyCommissionTriggerFx, commissionEffects, releaseCommissionsFx, type CommissionState } from "./commissions";

const actor = { userId: "fin" } as Actor;
const rate: FrozenCommissionRate = { memberId: "ana", role: "DSC", rateBp: 300, source: "schedule", effectiveFrom: "2026-01-01", effectiveUntil: null, issuedOn: "2026-12-01" };
const state = (commissions: Commission[] = []): CommissionState => ({ commissions, clawbacks: [], closedMonths: [], members: new Map([["ana", { displayName: "Ana", designation: "SM", clawbackAddendumSignedDate: null }]]) });
const row = (overrides: Partial<Commission>): Commission => ({
  id: "c1", saleId: "s1", contractId: "k1", recipientMemberId: "ana", recipientName: "Ana", recipientDesignation: "SM", basisCentavos: 1_000_000, percentBp: 300, amountCentavos: 30_000,
  product: "VIP", role: "DSC", stage: "stage1", status: "paid", approvedBy: "", approvedAt: "", holdReason: null, payout: null, history: [], ...overrides,
});

describe("shared commission builders", () => {
  it("releases a VIP commission whole, with no property detail in its history", () => {
    const fx = commissionEffects();
    releaseCommissionsFx(fx, actor, state(), { saleId: "s1", contractId: "k1", product: "VIP", valueCentavos: 1_000_000, rates: [rate], stage1Date: "2026-12-10", fullPaymentDate: "2026-12-20" });
    expect(fx.definitions).toEqual(["$ci1: Commission_Data!"]);
    expect(fx.fields).toEqual(["ci1i: commission_insert(data: $ci1)"]);
    expect(fx.variables.ci1).toMatchObject({ saleId: "s1", contractId: "k1", amountCentavos: "30000", stage: "stage1", releaseDate: "2026-12-10", status: "released" });
    expect((fx.variables.ci1 as { history: object[] }).history).toEqual([{ at: expect.any(String), actorId: "fin", event: "COMMISSION_RELEASED", note: null, rateEffectiveUntil: null }]);
    expect(fx.audits).toMatchObject([{ action: "COMMISSION_RELEASED", details: { newValue: "30000", relatedRecordIds: ["s1"] } }]);
  });

  it("still restores a held VIP commission, and a property list of exact commissions restores nothing", () => {
    const held = () => state([row({ status: "on_hold", holdTrigger: "default", product: "VIP" })]);
    const input = { saleId: "s1", contractId: "k1", product: "VIP" as const, valueCentavos: 1_000_000, rates: [rate], stage1Date: "2026-12-10", fullPaymentDate: null };
    const vip = commissionEffects();
    releaseCommissionsFx(vip, actor, held(), input);
    expect(vip.audits.map((item) => item.action)).toEqual(["COMMISSION_RESTORED"]);
    const exact = commissionEffects();
    releaseCommissionsFx(exact, actor, held(), { ...input, carried: new Map() });
    expect(exact).toEqual(commissionEffects());
  });

  it("releases a stage again only once after a reinstated sale, whichever row is read first", () => {
    const input = { saleId: "s1", contractId: "k1", product: "VIP" as const, valueCentavos: 1_000_000, rates: [rate], stage1Date: "2026-12-10", fullPaymentDate: null };
    const old = row({ rereleaseAfter: "2026-12-15" });
    const first = commissionEffects();
    releaseCommissionsFx(first, actor, state([old]), input);
    expect(first.variables.ci1).toMatchObject({ amountCentavos: "30000", releaseDate: "2026-12-15" });
    for (const rows of [[old, row({ id: "c2", status: "released" })], [row({ id: "c2", status: "paid" }), old]]) {
      const later = commissionEffects();
      releaseCommissionsFx(later, actor, state(rows), input);
      expect(later).toEqual(commissionEffects());
    }
  });

  it("raises a VIP payback on the sale itself and leaves other sales alone", () => {
    const fx = commissionEffects();
    applyCommissionTriggerFx(fx, actor, state([row({}), row({ id: "c2", saleId: "other" })]), { saleId: "s1", trigger: "cancellation", date: "2026-12-11" });
    expect(fx.fields).toEqual(["cbi0i: commissionClawback_insert(data: $cbi0)"]);
    expect(fx.variables.cbi0).toMatchObject({ commissionId: "c1", saleId: "s1", igpSaleId: undefined, amountCentavos: "30000", trigger: "cancellation" });
  });

  it("raises a property payback on the number that paid it", () => {
    const fx = commissionEffects();
    applyCommissionTriggerFx(fx, actor, state([row({ product: "IGP", saleId: "old" }), row({ id: "c2", product: "IGP", saleId: "new" })]), { saleId: "new", alsoSaleIds: ["old"], trigger: "cancellation", date: "2026-12-11" });
    expect([fx.variables.cbi0, fx.variables.cbi1]).toMatchObject([{ igpSaleId: "old", saleId: undefined }, { igpSaleId: "new", saleId: undefined }]);
  });
});
