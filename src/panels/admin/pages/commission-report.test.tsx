import { expect, it } from "vitest";
import type { CommissionView } from "@/data/contracts/commission-repository";
import { ratePeriodText } from "./commission-report";

const text = (item: Partial<CommissionView>) => ratePeriodText(item as CommissionView);

it("never says Not recorded and keeps the override, adjusted and issue-date labels", () => {
  expect(text({ rateEffectivePeriod: { from: "2027-01-01", until: "2027-03-31" } })).toBe("01/01/2027 to 03/31/2027");
  expect(text({ rateEffectivePeriod: { from: "2027-01-01", until: null } })).toBe("01/01/2027 to No end date");
  expect(text({ rateEffectivePeriod: { from: "2027-01-01" } })).toBe("From 01/01/2027");
  expect(text({ rateSource: "override", rateIssuedOn: "2027-02-03" })).toBe("Seller override · Issued on 02/03/2027");
  expect(text({ rateAdjusted: true })).toBe("Adjusted rate");
  expect(text({ rateSource: "adjusted" })).toBe("Adjusted rate");
  expect(text({ rateIssuedOn: "2027-02-03" })).toBe("Issued on 02/03/2027");
  expect(text({})).toBe("No date recorded");
});
