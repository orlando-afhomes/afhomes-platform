import { describe, expect, it } from "vitest";
import { formatReferralNumber, referralDateError, referralDateOf, referralNumberOf, referralReferenceText, referralSummary, sellerIsReferrer } from "./referral-number";

describe("referral numbers", () => {
  it("formats the yearly RF number and the stored line", () => {
    expect(formatReferralNumber("2026", 3)).toBe("RF-2026-0003");
    expect(referralReferenceText("RF-2026-0003", "2026-12-01")).toBe("RF-2026-0003 · dated 2026-12-01");
  });

  it("reads the number and date back, and ignores typed legacy text", () => {
    expect(referralNumberOf("RF-2026-0003 · dated 2026-12-01")).toBe("RF-2026-0003");
    expect(referralDateOf("RF-2026-0003 · dated 2026-12-01")).toBe("2026-12-01");
    expect(referralNumberOf("FB lead 2026-10-30")).toBeNull();
    expect(referralDateOf(null)).toBeNull();
  });

  it("requires a real date that is not in the future", () => {
    expect(referralDateError("", "2026-12-14")).toMatch(/Enter the date/);
    expect(referralDateError("2026-02-30x", "2026-12-14")).toMatch(/valid/);
    expect(referralDateError("2026-12-15", "2026-12-14")).toMatch(/later than today/);
    expect(referralDateError("2026-12-14", "2026-12-14")).toBeNull();
  });

  it("keeps a legacy typed reference valid without a date, and reuses an issued reference's date", () => {
    expect(referralDateError("", "2026-12-14", "FB lead 2026-10-30")).toBeNull();
    expect(referralDateError("", "2026-12-14", "RF-2026-0003 · dated 2026-12-01")).toBeNull();
  });

  it("knows when the seller is also the referrer", () => {
    expect(sellerIsReferrer({ ownerMemberId: "m1", referrerMemberId: "m1" })).toBe(true);
    expect(sellerIsReferrer({ ownerMemberId: "m1", recommenderMemberId: "m1" })).toBe(true);
    expect(sellerIsReferrer({ ownerMemberId: "m1", referrerMemberId: "m2" })).toBe(false);
    expect(sellerIsReferrer({ ownerMemberId: null, referrerMemberId: null })).toBe(false);
  });

  it("summarizes for review screens", () => {
    expect(referralSummary(null, "2026-12-01")).toBe("RF number assigned on submit · dated 2026-12-01");
    expect(referralSummary("RF-2026-0003 · dated 2026-12-01", "2026-12-01")).toBe("RF-2026-0003 · dated 2026-12-01");
    expect(referralSummary("FB lead 2026-10-30", "")).toBe("FB lead 2026-10-30");
  });
});
