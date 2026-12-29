import { describe, expect, it } from "vitest";
import { sampleAuditRows } from "./audit-rows";
import { buildSampleSeed } from "./sample";

describe("sample audit rows", () => {
  const seed = buildSampleSeed();
  const rows = sampleAuditRows(seed);

  it("writes one audit entry for every contract, payment and membership history event", () => {
    const events = [...seed.contracts!, ...seed.payments!, ...seed.memberships].flatMap((record) => record.history ?? []);
    expect(events.length).toBeGreaterThan(0);
    expect(rows).toHaveLength(events.length);
  });

  it("names the record, module and actor so the Audit Logs can show it", () => {
    for (const row of rows) {
      expect(["contracts", "finance", "membership"]).toContain(row.details.module);
      expect(row.entityId).toBeTruthy();
      expect(row.actorClass).not.toBe("unattributed");
    }
  });
});
