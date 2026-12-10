import { describe, expect, it } from "vitest";
import { getDevIdentity } from "@/data/seed/dev-identities";
import { mayViewCommissionPayout } from "./payout-access";

describe("commission payout visibility", () => {
  it("lets an approver see any payout", () => {
    expect(mayViewCommissionPayout(getDevIdentity("dev-finance"), "mem-ost-a1")).toBe(true);
  });

  it("lets a seller see only their own payout", () => {
    const seller = getDevIdentity("dev-ost-a1");
    expect(mayViewCommissionPayout(seller, "mem-ost-a1")).toBe(true);
    expect(mayViewCommissionPayout(seller, "mem-ost-a2")).toBe(false);
  });

  it("does not let a staff account without commission.viewOwn see a payout", () => {
    expect(mayViewCommissionPayout(getDevIdentity("dev-clerk"), "mem-ost-a1")).toBe(false);
  });
});
