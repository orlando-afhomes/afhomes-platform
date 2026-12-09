import { describe, expect, it } from "vitest";
import type { AccreditationRecord } from "@/modules/accreditation/types";
import { evaluateSaleParties, salePartyBlockMessage } from "./accreditation-standing";

const record = (overrides: Partial<AccreditationRecord> = {}): AccreditationRecord => ({
  id: "acc-1",
  memberId: "mem-1",
  classification: "OST",
  adminStatus: "active",
  originalAccreditationDate: "2026-02-10",
  effectiveDate: "2026-02-10",
  expiryDate: "2027-02-10",
  aaNumber: "AAO26020001",
  history: [],
  ...overrides,
});

describe("sale party standing (doc 03 section 9)", () => {
  it("refuses an inactive seller or referrer before any accreditation check", () => {
    const result = evaluateSaleParties(
      [
        { role: "seller", memberId: "mem-1", memberStatus: "inactive" },
        { role: "referrer", memberId: "mem-2", memberStatus: "suspended" },
      ],
      [record()],
      "2026-08-20",
    );
    expect(result.blocked.map((block) => block.reason)).toEqual(["INACTIVE", "INACTIVE"]);
    expect(salePartyBlockMessage(result.blocked[0])).toContain("inactive");
  });

  it("blocks a sale dated inside a suspension and accepts one before it", () => {
    const suspended = record({ adminStatus: "suspended", suspensionEffectiveDate: "2026-08-15" });
    expect(evaluateSaleParties([{ role: "seller", memberId: "mem-1" }], [suspended], "2026-08-14").blocked).toHaveLength(0);
    expect(evaluateSaleParties([{ role: "seller", memberId: "mem-1" }], [suspended], "2026-08-15").blocked[0]?.reason).toBe("SUSPENDED");
  });

  it("blocks a sale after the end date but not on it", () => {
    const ended = record({ adminStatus: "revoked", endDate: "2026-09-30" });
    expect(evaluateSaleParties([{ role: "seller", memberId: "mem-1" }], [ended], "2026-09-30").blocked).toHaveLength(0);
    expect(evaluateSaleParties([{ role: "seller", memberId: "mem-1" }], [ended], "2026-10-01").blocked[0]?.reason).toBe("ENDED");
  });

  it("does not block an expired seller and records the reminder", () => {
    const expired = record({ expiryDate: "2026-10-01" });
    const result = evaluateSaleParties([{ role: "seller", memberId: "mem-1" }], [expired], "2026-11-13");
    expect(result.blocked).toHaveLength(0);
    expect(result.reminders[0]).toMatchObject({ role: "seller", memberId: "mem-1", expiryDate: "2026-10-01" });
  });
});
