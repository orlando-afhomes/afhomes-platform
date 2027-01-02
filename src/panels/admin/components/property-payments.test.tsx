import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import { PropertyPayments } from "./property-payments";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows property receipts in their own table with their own totals", async () => {
  renderWithApi(<PropertyPayments range={{ from: "2026-12-01", to: "2026-12-31" }} />, "dev-finance", (url) => url.pathname === "/api/v1/reports/property-payments" ? json({
    received: 5_000_000, refunded: 2_000_000, net: 3_000_000, undated: 1,
    rows: [{ id: "r1", countedDate: "2026-12-05", paidDate: "2026-12-05", customerName: "Property Buyer", property: "Hill, Lot 1", seriesNumber: "S-1", purpose: "down_payment", method: "Cash", referenceNo: null, amountCentavos: 5_000_000, refundedCentavos: 2_000_000 }],
  }) : undefined);
  const section = within(await screen.findByRole("region", { name: "Property Payments" }));
  expect(await section.findByText("Property Buyer")).toBeInTheDocument();
  expect(section.getByText("₱30,000.00")).toBeInTheDocument();
  expect(section.getByText(/1 approved property receipt has no accounting date/)).toBeInTheDocument();
});
