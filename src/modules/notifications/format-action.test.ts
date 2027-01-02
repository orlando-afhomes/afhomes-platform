import { describe, expect, it } from "vitest";
import { formatNotificationAction } from "./format-action";

describe("formatNotificationAction", () => {
  it("turns an action code into a sentence-case label", () => {
    expect(formatNotificationAction("COMMISSION_APPROVED")).toBe("Commission Approved");
    expect(formatNotificationAction("PAYMENT_VERIFIED")).toBe("Payment Verified");
    expect(formatNotificationAction("SALE_CONFIRMED")).toBe("Sale Confirmed");
  });

  it("uses plain words for company jargon and keeps acronyms uppercase", () => {
    expect(formatNotificationAction("IGP_SERIES_ISSUED")).toBe("Property (IGP) Series Issued");
    expect(formatNotificationAction("CONTRACT_RA_RECORDED")).toBe("Reservation Agreement Recorded");
    expect(formatNotificationAction("CONTRACT_TERMS_AMENDMENT_APPROVED")).toBe("Contract Terms Change Approved");
    expect(formatNotificationAction("VIP_NUMBER_ISSUED")).toBe("VIP Number Issued");
    expect(formatNotificationAction("CONTRACT_NONSTANDARD_APPROVED")).toBe("Contract Non-Standard Terms Approved");
    expect(formatNotificationAction("COMMISSION_CLAWBACK_WRITTEN_OFF")).toBe("Commission Payback Not Collected");
    expect(formatNotificationAction("COMPASSIONATE_WAIVER_GRANTED")).toBe("Gift Exception Granted");
    expect(formatNotificationAction("JAD_ACCREDITATION_RECORDED")).toBe("JA&D Accreditation Recorded");
    expect(formatNotificationAction("CARD_CLAIM_RECORDED")).toBe("Card Claim Recorded");
  });

  it("says deactivated for a custom role, which stays on record", () => {
    expect(formatNotificationAction("ROLE_DELETED")).toBe("Role Deactivated");
  });

  it("handles single words and empty input", () => {
    expect(formatNotificationAction("MONTH_CLOSED")).toBe("Month Closed");
    expect(formatNotificationAction("")).toBe("");
  });
});
