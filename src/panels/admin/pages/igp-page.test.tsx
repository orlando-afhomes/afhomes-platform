import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import type { IgpSaleView } from "@/data/contracts/igp-repository";
import { IgpTab } from "./igp-page";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/sales", useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("follows New Number directly from the replaced sale's row menu", async () => {
  const sale: IgpSaleView = {
    id: "old", sequence: 1, seriesNumber: "IGP-1", status: "replaced", createdBy: "admin", approvedBy: null,
    customerId: "buyer", buyerName: "Test Buyer", projectId: "project", unitId: "unit", project: "Test Project", unit: "Test Unit", propertyOwner: "Test Owner",
    priceCentavos: 100000, scheme: "C", termMonths: 0, clauses: "S", sellerMemberId: "seller", sellerJadNumber: "JA-1",
    referrerMemberId: null, referrerName: null, entry: "reservation", date: "2026-12-01", closedDealDate: null, stage1Date: null, fullPaymentDate: null,
    adjustments: [], thresholdBp: 2500, expiryReminders: [], genealogy: [], commissionRates: [], commissionReviewReason: null,
    documents: [], replacesId: null, replacedById: "new", refund: null, collectedCentavos: 0, defaultReviewDue: false, receipts: [],
  };
  renderWithApi(<IgpTab headerDialog={null} historyOpen={false} onHeaderDialogClose={() => {}} onHistoryClose={() => {}} />, "dev-admin", (url) => {
    if (url.pathname === "/api/v1/igp") return json({ sales: [sale, { ...sale, id: "new", seriesNumber: "IGP-2", status: "pending", replacesId: "old", replacedById: null }], buyers: [], sellers: [], accreditations: [], thresholdBp: 2500, grantTierRules: [], buyerMemberships: [] });
  });
  fireEvent.click(await screen.findByRole("button", { name: "Actions for IGP-1" }));
  const menu = await screen.findByRole("menu");
  expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["New Number"]);
  fireEvent.click(within(menu).getByRole("menuitem", { name: "New Number" }));
  expect(await screen.findByRole("dialog", { name: "IGP-2" })).toBeInTheDocument();
});
