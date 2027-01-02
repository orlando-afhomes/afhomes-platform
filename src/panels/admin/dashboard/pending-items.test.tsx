import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DashboardOverview, SalesFigures } from "@/data/contracts/summary-repository";
import { json, renderWithApi } from "@/test/api-harness";
import { AdminDashboard } from "./admin-dashboard";
import { ClerkDashboard } from "./clerk-dashboard";
import { FinanceDashboard } from "./finance-dashboard";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/admin", useSearchParams: () => new URLSearchParams() }));
vi.mock("./team-performance", () => ({ TeamPerformance: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const figures: SalesFigures = { daily: [], value: { current: 0, previous: 0 }, count: { current: 0, previous: 0 }, snapshot: { confirmed: 0, pending: 0, overall: 0 }, confirmedTierCounts: {} };
const overview: DashboardOverview = {
  customers: { total: 0, submitted: 7, open: 6, ownDrafts: 0, activity: [] },
  contracts: { total: 0, pendingReview: 0, returned: 0, ownReturned: 0, open: 5, cancellationRequests: 0, nonStandardToConfirm: 3, changesToApprove: 2, awaitingAgreement: 8, tierCounts: {}, activity: [] },
  payments: { pendingVerification: 0, returnedByMe: 4, slipsWaiting: 9, property: null, dailyGross: [], dailyAdjustments: [], gross: { current: 0, previous: 0 }, adjusted: { current: 0, previous: 0 }, activity: [] },
  receivables: { rows: [], contractCount: 0, outstandingCentavos: 0, overdueCentavos: 0 },
  sales: { all: figures, mine: figures, team: figures, contributions: [], teamActivity: [], isManager: false },
};
const igpSale = (id: string, status: string, receipts: string[], defaultReviewDue = false) => ({ id, status, defaultReviewDue, closedDealDate: null, adjustments: [], receipts: receipts.map((receipt) => ({ status: receipt })) });
const sales = [igpSale("a", "pending", ["submitted"]), igpSale("b", "approved", ["submitted", "submitted"]), igpSale("c", "defaulted", ["submitted"], true), igpSale("d", "approved", ["verified"])];

function open(ui: React.ReactNode, identity: string) {
  const asked: string[] = [];
  renderWithApi(ui, identity, (url) => {
    asked.push(url.pathname);
    if (url.pathname === "/api/v1/summaries/overview") return json(overview);
    if (url.pathname === "/api/v1/igp") return json({ sales, buyers: [], sellers: [], accreditations: [], thresholdBp: 0, grantTierRules: [], buyerMemberships: [] });
    if (url.pathname === "/api/v1/collections") return json({ items: [], total: url.searchParams.get("status") === "due-soon" ? 11 : 12 });
    if (url.pathname === "/api/v1/registrations") return json({ items: [{ status: "submitted" }, { status: "pending_review" }, { status: "needs_info" }] });
    if (url.pathname === "/api/v1/role-approvals") return json({ approvals: [{ id: "1", status: "pending" }, { id: "2", status: "approved" }], isSuperAdmin: true });
    return undefined;
  });
  return asked;
}
const item = async (name: string) => (await screen.findByRole("link", { name })).getAttribute("href");

describe("to-do lines on the dashboards", () => {
  it("shows Finance the contract terms and the property receipts that wait for it", async () => {
    open(<FinanceDashboard />, "dev-finance");
    expect(await item("Contract Terms To Confirm: 3 pending")).toBe("/admin/finance?tab=collections&state=nonstandard");
    expect(await item("Property Receipts To Verify: 2 pending")).toBe("/admin/sales?tab=igp&status=receipts-to-verify");
    expect(await item("Payments Due in 7 Days: 11 pending")).toBe("/admin/finance?tab=collections&state=due-soon");
    expect(await item("Follow-Up Calls Due: 12 pending")).toBe("/admin/finance?tab=collections&state=call-due");
  });

  it("shows an Administrator the contract changes and property sales to approve, but not role requests", async () => {
    const asked = open(<AdminDashboard />, "dev-admin");
    expect(await item("Contract Changes To Approve: 2 pending")).toBe("/admin/sales?tab=contracts&status=changes-to-approve");
    expect(await item("Property Sales To Approve: 1 pending")).toBe("/admin/sales?tab=igp&status=pending");
    expect(await item("Customers To Approve: 7 pending")).toBe("/admin/customers?status=submitted");
    expect(await item("Awaiting Signed Agreement: 8 pending")).toBe("/admin/sales?tab=contracts&status=awaiting-agreement");
    expect(await item("Property Sales With No Payment for 90 Days: 1 pending")).toBe("/admin/sales?tab=igp&status=no-payment");
    expect(await item("Seller Applications: 2 pending")).toBe("/admin/sales-network?tab=registrations&status=waiting");
    expect(screen.queryByRole("link", { name: /Role Requests/ })).not.toBeInTheDocument();
    expect(asked).not.toContain("/api/v1/role-approvals");
  });

  it("shows the Super Administrator the role requests to approve", async () => {
    open(<AdminDashboard />, "dev-super-admin");
    expect(await item("Role Requests To Approve: 1 pending")).toBe("/admin/organization?tab=staff");
  });

  it("opens the matching filtered list from the Clerk's to-do list", async () => {
    open(<ClerkDashboard />, "dev-clerk");
    expect(await item("Returned Receipts To Correct: 4 pending")).toBe("/admin/sales?tab=contracts&status=returned-receipts");
    expect(await item("Payment Slips To Enter: 9 pending")).toBe("/admin/customers?status=payment-slips");
    expect(await item("Contracts To Finish Or Fix: 5 pending")).toBe("/admin/sales?tab=contracts&status=open");
  });
});
