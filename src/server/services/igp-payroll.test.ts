// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as igp from "@/server/services/igp";

const { listAll } = vi.hoisted(() => ({ listAll: vi.fn() }));
vi.mock("@/server/db", async (importOriginal) => ({ ...await importOriginal<typeof import("@/server/db")>(), listAll }));

const receipt = {
  id: "receipt-1", purpose: "installment", amountCentavos: 100_000, method: "Cash",
  paidDate: "2026-09-30", countedDate: "2026-10-01", verifiedDate: "2026-10-02", status: "verified",
  submittedAt: "2026-09-30T08:00:00Z", verifiedAt: "2026-10-02T08:00:00Z", documentNo: "OR-1", referenceNo: null, history: [],
};

function sale(receipts: unknown[]) {
  return {
    id: "sale-1", priceCentavos: "1000000", scheme: "T", termMonths: 12, clauses: "S", date: "2026-09-30",
    seriesNumber: "A26093000011T12S", sequence: 1, status: "approved", project: null, unit: null,
    customer: { id: "customer-1", displayName: "Buyer" }, sellerMember: { id: "seller-1", displayName: "Seller" },
    referrerMember: null, createdBy: null, approvedBy: null,
    details: { entry: "reservation", thresholdBp: 1000, closedDealDate: "2026-09-30", receipts },
  };
}

describe("IGP payroll sources", () => {
  beforeEach(() => listAll.mockReset());

  it("uses the stored counted date for the receipt and Closed Deal, without returning raw receipts on the sale", async () => {
    listAll.mockResolvedValue([sale([receipt])]);

    const result = await igp.listIgpPayrollSources();

    expect(result.payments).toEqual([expect.objectContaining({ id: "receipt-1", contractId: "sale-1", paidDate: "2026-09-30", countedDate: "2026-10-01" })]);
    expect(result.sales[0]).toMatchObject({ closedDealDate: "2026-10-01", stage1Date: null, fullPaymentDate: null });
    expect(result.sales[0]).not.toHaveProperty("receipts");
    expect(result.unverifiedSaleIds).toEqual([]);
  });

  it("ignores waiting and rejected receipts without blocking verified collections", async () => {
    listAll.mockResolvedValue([sale([receipt,
      { ...receipt, id: "waiting", status: "submitted", verifiedDate: null, countedDate: null },
      { ...receipt, id: "rejected", status: "rejected", verifiedDate: null, countedDate: null },
    ])]);
    const result = await igp.listIgpPayrollSources();
    expect(result.payments.map(({ id }) => id)).toEqual([receipt.id]);
    expect(result.unverifiedSaleIds).toEqual([]);
  });

  it.each([
    { countedDate: undefined }, { countedDate: "2026-02-30" }, { verifiedDate: null },
    { history: [{ event: "IGP_PAYMENT_MOVED", at: "2026-10-03T08:00:00Z", actorId: "admin", note: "Moved to replacement" }] },
  ])("flags an unsafe receipt instead of using it for payroll: %j", async (overrides) => {
    listAll.mockResolvedValue([sale([{ ...receipt, ...overrides }, { ...receipt, ...overrides, id: "receipt-2" }])]);

    const result = await igp.listIgpPayrollSources();

    expect(result.payments).toEqual([]);
    expect(result.sales[0]).toMatchObject({ closedDealDate: null });
    expect(result.unverifiedSaleIds).toEqual(["A26093000011T12S"]);
  });

  it("preserves recorded receipt reversals when calculating milestones", async () => {
    const reversal = { id: "adjustment-1", kind: "reversal", amountCentavos: 100_000, date: "2026-10-03", reason: "Returned cheque", actorId: "finance" };
    listAll.mockResolvedValue([sale([{ ...receipt, adjustments: [reversal] }])]);

    const result = await igp.listIgpPayrollSources();

    expect(result.payments[0].adjustments).toEqual([reversal]);
    expect(result.sales[0].closedDealDate).toBeNull();
  });
});
