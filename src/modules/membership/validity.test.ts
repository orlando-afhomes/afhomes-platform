import { describe, expect, it } from "vitest";
import { checkMembershipEligibility } from "@/modules/redemption/rules";
import { computeValidityEnd, deemedClaimDate, validUntilText, VALIDITY_NOT_STARTED } from "./rules";

describe("card validity from the Card Claim Date", () => {
  it("ends the day before the anniversary, including a leap-day claim", () => {
    expect(computeValidityEnd("2024-03-10", 7)).toBe("2031-03-09");
    expect(computeValidityEnd("2027-01-01", 12)).toBe("2038-12-31");
    expect(computeValidityEnd("2028-02-29", 7)).toBe("2035-02-27");
  });
  it("deems the claim on the first settlement anniversary", () => {
    expect(deemedClaimDate("2027-03-20")).toBe("2028-03-20");
  });
  it("shows no end date before the claim", () => {
    expect(validUntilText({ status: "active", cardClaimDate: null, validityEndDate: null })).toBe(VALIDITY_NOT_STARTED);
  });
  it("lets the card be used on its last valid night, not after", () => {
    const card = { status: "active", financialHold: false, activationDate: "2024-03-01", cardClaimDate: "2024-03-10", validityEndDate: "2031-03-09", cardId: "X" };
    expect(checkMembershipEligibility(card, "2031-03-09", "2031-03-10")).toEqual([]);
    expect(checkMembershipEligibility(card, "2031-03-10", "2031-03-11")).not.toEqual([]);
  });
});
