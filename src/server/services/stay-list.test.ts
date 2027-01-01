// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/server/auth/actor";
import { loadCustomers, loadMemberships } from "@/server/repositories/records";
import { list } from "@/server/services/stay-points";
import { loadRecords } from "@/server/services/vip-work/store";

vi.mock("@/server/auth/authorize", () => ({ requireModuleAction: vi.fn(), requireOperation: vi.fn() }));
vi.mock("@/modules/identity/record-scope", () => ({ canSeeContractRecord: () => true }));
vi.mock("@/server/services/stay-ledger", () => ({ ledgerOf: async () => null }));
vi.mock("@/server/services/vip-work/store", () => ({ loadRecords: vi.fn() }));
vi.mock("@/server/repositories/records", async (original) => ({
  ...await original<typeof import("@/server/repositories/records")>(),
  loadMemberships: vi.fn(), loadCustomers: vi.fn(),
  loadContract: async (id: string) => ({ contract: { id } }),
  loadMembershipSpends: async () => ({ spends: [], refunds: [] }), loadWaiversOfMembership: async () => [], loadMovements: async () => [],
}));

const actor = {} as Actor;
const slip = (id: string, membershipRef: string) => ({ id, status: "approved", date: "2026-12-20", createdAt: "2026-12-20T03:00:00Z", membershipRef, data: { bucket: "weekday", parts: [{ tranche: 1, points: 300 }], number: `VS-${id}`, counter: "Spa", customerId: "c1" } });

beforeEach(() => {
  vi.mocked(loadMemberships).mockResolvedValue(["1", "2", "3"].map((id) => ({ id: `m${id}`, customerId: `c${id}`, contractId: `k${id}`, productCode: "B1", status: "active", cardId: `VIP${id}`, cardClaimDate: `2024-06-0${id}`, financialHold: false })) as never);
  vi.mocked(loadCustomers).mockReset().mockResolvedValue(["1", "2", "3"].map((id) => ({ id: `c${id}`, displayName: `Member ${id}` })) as never);
  vi.mocked(loadRecords).mockReset().mockImplementation(async (kind) => (kind === "slip" ? [slip("A", "m1"), slip("B", "m3")] : []) as never);
});

describe("the Stay Points list", () => {
  it("reads the customers, stays and slips once, however many cards there are", async () => {
    expect((await list(actor)).map((row) => row.customerName)).toEqual(["Member 1", "Member 2", "Member 3"]);
    expect(loadCustomers).toHaveBeenCalledTimes(1);
    expect(loadRecords).toHaveBeenCalledTimes(2);
  });

  it("gives each card its claim date and its own uses of points, without the holder's record number", async () => {
    const rows = await list(actor);
    expect(rows.map((row) => row.cardClaimDate)).toEqual(["2024-06-01", "2024-06-02", "2024-06-03"]);
    expect(rows.map((row) => row.uses)).toEqual([[{ id: "used-A", date: "2026-12-20", kind: "used", weekday: -300, weekend: 0, reference: "VS-A", place: "Spa" }], [], [expect.objectContaining({ reference: "VS-B" })]]);
  });
});
