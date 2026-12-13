import { describe, expect, it } from "vitest";
import { canApproveHistoryBatch, historySaleErrors, nextBatchStatus, sumCentavos } from "./batch";

describe("history batch approval", () => {
  it("lets an Administrator or Super Administrator approve someone else's batch", () => {
    expect(canApproveHistoryBatch({ id: "u2", roles: ["admin"] }, { enteredById: "u1" })).toEqual({ ok: true });
    expect(canApproveHistoryBatch({ id: "u2", roles: ["super_admin"] }, { enteredById: "u1" })).toEqual({ ok: true });
  });

  it("blocks the person who entered the batch, even an Administrator", () => {
    const result = canApproveHistoryBatch({ id: "u1", roles: ["admin", "super_admin"] }, { enteredById: "u1" });
    expect(result.ok).toBe(false);
  });

  it("blocks Clerk, Finance and other roles", () => {
    for (const role of ["clerk", "finance", "hr", "gsd"]) {
      expect(canApproveHistoryBatch({ id: "u2", roles: [role] }, { enteredById: "u1" }).ok).toBe(false);
    }
  });
});

describe("history batch status moves", () => {
  it("runs draft to submitted to approved only through the allowed actions", () => {
    expect(nextBatchStatus("draft", "submit")).toBe("submitted");
    expect(nextBatchStatus("submitted", "approve")).toBe("approved");
    expect(nextBatchStatus("submitted", "return")).toBe("draft");
    expect(nextBatchStatus("submitted", "reject")).toBe("rejected");
  });

  it("never approves a draft or moves an approved batch back", () => {
    expect(nextBatchStatus("draft", "approve")).toBeNull();
    expect(nextBatchStatus("approved", "reject")).toBeNull();
    expect(nextBatchStatus("approved", "return")).toBeNull();
    expect(nextBatchStatus("rejected", "approve")).toBeNull();
  });
});

describe("history money", () => {
  it("sums whole centavos exactly", () => {
    expect(sumCentavos([10_000_000, 4_300_000, 1])).toBe(14_300_001);
  });

  it("rejects fractional, negative or unsafe amounts", () => {
    expect(() => sumCentavos([1.5])).toThrow();
    expect(() => sumCentavos([-1])).toThrow();
    expect(() => sumCentavos([Number.MAX_SAFE_INTEGER + 1])).toThrow();
  });
});

describe("history sale validation", () => {
  const valid = { priceCentavos: 480_000_000, totalPaidCentavos: 240_000_000, date: "2025-03-01" };

  it("accepts a valid sale", () => {
    expect(historySaleErrors(valid)).toEqual([]);
  });

  it("rejects dates before 2025, malformed dates and impossible dates", () => {
    expect(historySaleErrors({ ...valid, date: "2024-12-31" })).toContain("History starts on 1 January 2025.");
    expect(historySaleErrors({ ...valid, date: "03/01/2025" }).length).toBeGreaterThan(0);
  });

  it("rejects a total paid above the contract price", () => {
    expect(historySaleErrors({ ...valid, totalPaidCentavos: 480_000_001 })).toContain("The total paid cannot be more than the contract price.");
  });

  it("rejects a zero price and a fractional total", () => {
    expect(historySaleErrors({ ...valid, priceCentavos: 0 })).toContain("The contract price must be greater than zero.");
    expect(historySaleErrors({ ...valid, totalPaidCentavos: 1.5 }).length).toBeGreaterThan(0);
  });
});
