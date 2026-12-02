import { describe, expect, it } from "vitest";
import { eligibleForReferralCode, newReferralCode } from "./referral-code";

describe("referral codes", () => {
  it("issues REF- plus eight unambiguous uppercase characters", () => {
    for (let index = 0; index < 20; index += 1) {
      expect(newReferralCode()).toMatch(/^REF-[0-9A-HJKMNP-TV-Z]{8}$/);
    }
  });

  it("never returns a code already in use", () => {
    const first = newReferralCode();
    expect(newReferralCode([first])).not.toBe(first);
  });

  it("only offers codes to SVD, SSM and SM sellers", () => {
    expect(eligibleForReferralCode("SVD")).toBe(true);
    expect(eligibleForReferralCode("SSM")).toBe(true);
    expect(eligibleForReferralCode("SM")).toBe(true);
    expect(eligibleForReferralCode("OST")).toBe(false);
  });
});
