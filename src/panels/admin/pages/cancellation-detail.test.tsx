import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import { FinanceCancellationDetailPage } from "./cancellation-detail";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/finance/cancellations/contract-1" }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each([
  ["Ana Reyes", "Ana Reyes"],
  [null, "Former staff account"],
])("names who requested the cancellation, never the account code (%s)", async (cancellationRequesterName, shown) => {
  const requestedBy = "8154b0b2827442d2b7521eb0da0be3af";
  renderWithApi(<FinanceCancellationDetailPage contractId="contract-1" />, "dev-finance", (url) => url.pathname === "/api/v1/contracts/contract-1" ? json({ contract: {
    id: "contract-1", customerId: "customer-1", customerName: "Test Customer", sellerName: null, sale: null, productCode: "B1", status: "finalized", classification: "S",
    schemeId: "scheme-spot-cash", schemeLabel: "Spot Cash", priceCentavos: 5_400_000, schedule: [], genealogy: [], history: [], holds: [], missingCommissionRates: [], createdAt: "2026-12-01",
    cancellation: { ground: "non_payment", reason: "No payment since notice", requestedBy, requestedAt: "2026-12-20T02:00:00Z", status: "requested", decidedBy: null, decidedAt: null, forfeitedCentavos: null },
    cancellationRequesterName,
  } }) : undefined);
  expect(await screen.findByText(shown)).toBeInTheDocument();
  expect(screen.queryByText(requestedBy)).not.toBeInTheDocument();
});
