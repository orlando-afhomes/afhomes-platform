import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { renderWithApi } from "@/test/api-harness";
import type { CommissionView } from "@/data/contracts/commission-repository";
import { CommissionReportPanel, ratePeriodText } from "./commission-report";

// The record table is not under test, and its six columns trip the test-only column guard.
vi.mock("@/shared/components/modern/data-table", async (load) => ({ ...await load<object>(), DataTable: () => <p>Records</p> }));

afterEach(cleanup);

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

it("shows the graphs to management and neither shows nor requests them for a seller", async () => {
  const requested: string[] = [];
  const track = (url: URL) => { requested.push(url.pathname); return undefined; };
  renderWithApi(<CommissionReportPanel />, "dev-finance", track);
  expect(await screen.findByRole("region", { name: "Commission graphs" })).toBeInTheDocument();
  cleanup();
  requested.length = 0;
  renderWithApi(<CommissionReportPanel />, "dev-svd-a", track);
  expect(await screen.findByText("Records")).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Commission graphs" })).toBeNull();
  expect(requested).not.toContain("/api/v1/reports/commissions");
});
