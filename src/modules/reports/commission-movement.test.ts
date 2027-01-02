import { describe, expect, it } from "vitest";
import type { Commission } from "@/modules/commissions/types";
import { commissionMovement } from "./commission-movement";

const team = [{ memberId: "svd-1", displayName: "Ana Svd", designation: "SVD" }];
const item = (overrides: Partial<Commission>) => ({
  id: "c", saleId: "s", contractId: "k-1", recipientMemberId: "m-1", recipientName: "Ben Sm", recipientDesignation: "SM",
  amountCentavos: 1000, role: "DSC", product: "VIP", status: "released", approvedAt: "", payout: null, ...overrides,
}) as unknown as Commission;

const run = (commissions: Commission[]) => commissionMovement({
  from: "2026-01-01", to: "2026-02-28", commissions,
  sales: [{ contractId: "k-1", team }] as never,
  contracts: [],
});

describe("commissionMovement", () => {
  it("counts Approved on its Manila approval date and Paid only on a confirmed payout, in separate figures", () => {
    const result = run([
      // 2026-01-31T17:00Z is already February in Manila.
      item({ approvedAt: "2026-01-31T17:00:00.000Z", payout: { confirmedAt: "2026-02-20T00:00:00.000Z", payoutDate: "2026-02-15" } as never }),
      item({ id: "d", approvedAt: "2026-01-10T00:00:00.000Z", payout: { payoutDate: "2026-01-12" } as never }),
    ]);
    expect(result.rows).toEqual([
      { month: "2026-01", svdId: "svd-1", recipientId: "m-1", role: "DSC", position: "SM", approvedCentavos: 1000, paidCentavos: 0 },
      { month: "2026-02", svdId: "svd-1", recipientId: "m-1", role: "DSC", position: "SM", approvedCentavos: 1000, paidCentavos: 1000 },
    ]);
    expect(result.teams).toEqual([{ id: "svd-1", name: "Ana Svd" }]);
    expect(result.people).toEqual([{ id: "m-1", name: "Ben Sm" }]);
  });

  it("keeps the position each commission was earned in after a promotion", () => {
    const result = run([
      item({ recipientDesignation: "OST", approvedAt: "2026-01-10T00:00:00.000Z" }),
      item({ id: "d", recipientDesignation: "SM", approvedAt: "2026-01-20T00:00:00.000Z" }),
    ]);
    expect(result.rows.map((row) => [row.position, row.approvedCentavos])).toEqual([["OST", 1000], ["SM", 1000]]);
  });

  it("leaves out IGP commissions and anything outside the period, and marks a sale without an SVD as no team", () => {
    const result = run([
      item({ product: "IGP", approvedAt: "2026-01-10T00:00:00.000Z" }),
      item({ approvedAt: "2025-12-01T00:00:00.000Z" }),
      item({ contractId: "unknown", approvedAt: "2026-01-10T00:00:00.000Z" }),
    ]);
    expect(result.rows).toEqual([{ month: "2026-01", svdId: null, recipientId: "m-1", role: "DSC", position: "SM", approvedCentavos: 1000, paidCentavos: 0 }]);
    expect(result.teams).toEqual([]);
  });

  it("counts IGP commissions in the team of their own sale once property commissions are created here", () => {
    const result = commissionMovement({
      from: "2026-01-01", to: "2026-02-28", sales: [], contracts: [], igpSales: [{ id: "igp-1", genealogy: team as never }],
      commissions: [
        item({ product: "IGP", saleId: "igp-1", contractId: "", approvedAt: "2026-01-10T00:00:00.000Z" }),
        item({ product: "IGP", saleId: "deleted", contractId: "", approvedAt: "2026-01-11T00:00:00.000Z" }),
      ],
    });
    expect(result.rows.map((row) => [row.svdId, row.approvedCentavos])).toEqual([["svd-1", 1000], [null, 1000]]);
    expect(result.property).toBe(true);
    expect(run([]).property).toBeUndefined();
  });
});
