import { describe, expect, it, vi } from "vitest";
import type { Repositories } from "@/data/contracts/repositories";
import { runBulkCommissionPayout } from "@/data/business-queries";

describe("bulk commission payout", () => {
  it("sends each commission only the payout fields, never the bulk wrapper's kind and ids", async () => {
    const recordPayout = vi.fn().mockResolvedValue({});
    const repos = { commissions: { recordPayout, confirmPayout: vi.fn() } } as unknown as Pick<Repositories, "commissions">;
    const result = await runBulkCommissionPayout(repos, { kind: "payout", ids: ["a", "b"], reference: "OR-1", method: "Cash", payoutDate: "2026-12-08", evidenceFileName: "proof.png", evidenceDataUrl: "data:image/png;base64,AA==" });
    expect(result).toEqual({ done: 2, failed: [] });
    for (const call of recordPayout.mock.calls) {
      expect(Object.keys(call[1]).sort()).toEqual(["evidenceDataUrl", "evidenceFileName", "method", "payoutDate", "reference"]);
    }
    expect(recordPayout.mock.calls.map((call) => call[0])).toEqual(["a", "b"]);
  });

  it("reports a failed commission and carries on with the rest", async () => {
    const recordPayout = vi.fn().mockRejectedValueOnce(new Error("Already paid.")).mockResolvedValue({});
    const repos = { commissions: { recordPayout, confirmPayout: vi.fn() } } as unknown as Pick<Repositories, "commissions">;
    const result = await runBulkCommissionPayout(repos, { kind: "payout", ids: ["a", "b"], reference: "OR-1", method: "Cash", payoutDate: "2026-12-08" });
    expect(result).toEqual({ done: 1, failed: [{ id: "a", reason: "Already paid." }] });
  });
});
