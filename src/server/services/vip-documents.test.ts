// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/server/auth/actor";
import type { Payment } from "@/modules/finance/types";
import { savedVipDocument } from "./vip-documents";

const records = vi.hoisted(() => ({ contract: vi.fn(), payments: vi.fn(), customer: vi.fn(), audit: vi.fn() }));
vi.mock("@/server/repositories/records", () => ({
  loadContract: records.contract, loadPaymentsOfContract: records.payments,
  loadSaleForContract: async () => null, loadMembersFull: async () => [],
}));
vi.mock("@/server/services/views", () => ({ getCustomerView: records.customer }));
vi.mock("@/server/audit", () => ({ recordAudit: records.audit }));

const id = "00000000000040008000000000000001";
const admin: Actor = { userId: id, accountStatus: "active", portal: "admin", identity: { id, displayName: "Test", memberId: null, branchId: null, roles: ["super_admin"], status: "active" } };
const ims: Actor = { ...admin, identity: { ...admin.identity, staffId: id, activeDepartmentRoleCode: "IMS/SMD", departmentRoleModuleIds: ["op:vip-documents.print"] } };
const contract = {
  id, customerId: id, genealogy: [], status: "finalized", signedAgreementRecordedDate: "2026-12-01",
  vipNumber: "26120100001B1T04S", productCode: "B1", schemeId: "scheme-installment-4m", classification: "S",
  priceCentavos: 7_200_000, requiredInitialCentavos: 2_550_000, createdAt: "2026-12-01", customerAccepted: true,
  validityYears: 7,
  benefits: { vipDiscountPercent: 15, earningCycles: 5, lifetimePoints: 50_000, pointsPerCycle: 10_000, weekdayPointsPerCycle: 7_000, weekendPointsPerCycle: 3_000, minSpendPerCycleCentavos: 100_000, supplementaryHolders: 0 },
  schedule: [{ seq: 1, label: "Reservation fee", amountCentavos: 1_000_000, purpose: "reservation", dueDate: "2026-12-01" },
    ...[2, 3, 4, 5].map((seq) => ({ seq, label: `MA${seq - 1}`, amountCentavos: 1_550_000, purpose: "installment", dueDate: `2027-0${seq - 1}-01` }))],
};
const payment = { id, status: "verified", purpose: "installment", amountCentavos: 2_550_000, paidDate: "2026-12-01", adjustments: [] } as unknown as Payment;

describe("preparing a Grant from live records", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    records.contract.mockResolvedValue({ contract });
    records.payments.mockResolvedValue([payment]);
    records.customer.mockResolvedValue({ displayName: "Ana Santos", firstName: "Ana", lastName: "Santos" });
  });

  it("denies even a Super Administrator without designated IMS access, before loading the record", async () => {
    await expect(savedVipDocument(admin, id, "grant")).rejects.toMatchObject({ status: 403 });
    expect(records.contract).not.toHaveBeenCalled();
  });

  it("issues an audited Spot Cash Grant only after full verification, then blocks reprint after a reversal", async () => {
    records.contract.mockResolvedValue({ contract: {
      ...contract, vipNumber: "26120100001B1C01S", schemeId: "scheme-spot-cash", schemeStatus: "configured",
      priceCentavos: 5_760_000, requiredInitialCentavos: 5_760_000,
      schedule: [contract.schedule[0], { seq: 2, label: "Balance", amountCentavos: 4_760_000, purpose: "full", dueDate: "2026-12-08" }],
    } });
    await expect(savedVipDocument(ims, id, "grant")).rejects.toMatchObject({ code: "grant_not_ready" });
    expect(records.audit).not.toHaveBeenCalled();
    const paid = { ...payment, amountCentavos: 5_760_000 };
    records.payments.mockResolvedValue([paid]);
    const copy = await savedVipDocument(ims, id, "grant");
    expect(new TextDecoder().decode(copy.bytes.subarray(0, 4))).toBe("%PDF");
    expect(records.audit).toHaveBeenCalledWith(expect.objectContaining({ actorUserId: id, entityId: id, details: { kind: "grant", draft: false } }));
    records.payments.mockResolvedValueOnce([{ ...paid, adjustments: [{ amountCentavos: 100 }] }]);
    await expect(savedVipDocument(ims, id, "grant")).rejects.toMatchObject({ code: "grant_not_ready" });
    expect(records.audit).toHaveBeenCalledTimes(1);
  });
});
