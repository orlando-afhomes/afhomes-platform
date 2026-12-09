// @vitest-environment node
import { describe, expect, it } from "vitest";
import { latestAccreditation } from "./actor";

describe("login current accreditation", () => {
  it("marks a latest-effective-date tie as ambiguous", () => {
    expect(latestAccreditation([
      { adminStatus: "active", endDate: null, effectiveDate: "2026-01-01" },
      { adminStatus: "revoked", endDate: "2026-09-30", effectiveDate: "2026-01-01" },
    ])).toMatchObject({ ambiguous: true });
  });

  it("takes the later effective date without ambiguity", () => {
    expect(latestAccreditation([
      { adminStatus: "revoked", endDate: "2025-01-01", effectiveDate: "2025-01-01" },
      { adminStatus: "active", endDate: null, effectiveDate: "2026-01-01" },
    ])).toMatchObject({ adminStatus: "active", ambiguous: false });
  });
});
