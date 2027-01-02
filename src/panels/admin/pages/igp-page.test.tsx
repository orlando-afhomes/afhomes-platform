import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import type { IgpSaleView } from "@/data/contracts/igp-repository";
import { IgpTab } from "./igp-page";

const search = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/sales", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(search.value) }));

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

/** An open sale with only what the page reads. */
const openSale = {
  id: "s1", seriesNumber: "IGP-1", status: "approved", buyerName: "Test Buyer", project: "Test Project", unit: "Test Unit", propertyOwner: "Test Owner",
  priceCentavos: 100000, scheme: "T", termMonths: 12, clauses: "S", date: "2026-12-01", thresholdBp: 1000, sellerMemberId: "seller", sellerJadNumber: "JA-1",
  referrerMemberId: null, referrerName: null, stage1Date: null, fullPaymentDate: null, closedDealDate: null, adjustments: [], expiryReminders: [], documents: [],
  commissionReviewReason: null, refund: null, replacesId: null, replacedById: null, collectedCentavos: 0, defaultReviewDue: false, receipts: [],
} as unknown as IgpSaleView;

function renderTab(identity: string, sales: IgpSaleView[]) {
  renderWithApi(<IgpTab headerDialog={null} historyOpen={false} onHeaderDialogClose={() => {}} onHistoryClose={() => {}} />, identity, (url) => {
    if (url.pathname === "/api/v1/igp") return json({ sales, buyers: [], sellers: [], accreditations: [], thresholdBp: 2500, grantTierRules: [], buyerMemberships: [] });
  });
}

it("opens a row menu form on its own, without the detail panel covering it", async () => {
  renderTab("dev-clerk", [openSale]);
  fireEvent.click(await screen.findByRole("button", { name: "Actions for IGP-1" }));
  fireEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "Add Receipt" }));
  const form = await screen.findByRole("dialog", { name: "Enter IGP Receipt" });
  expect(screen.queryByRole("dialog", { name: "IGP-1", hidden: true })).toBeNull();
  fireEvent.click(within(form).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  // From the opened sale, the same action opens the form above the panel.
  fireEvent.click(screen.getByText("IGP-1"));
  const panel = await screen.findByRole("dialog", { name: "IGP-1" });
  fireEvent.click(within(panel).getByRole("button", { name: "Add Receipt" }));
  expect(await screen.findByRole("dialog", { name: "Enter IGP Receipt" })).toBeInTheDocument();
});

it("opens on the sales named in the address and marks a receipt Finance can verify now", async () => {
  search.value = "tab=igp&status=receipts-to-verify";
  const receipts = [{ id: "r1", status: "submitted" }] as never;
  renderTab("dev-finance", [{ ...openSale, receipts }, { ...openSale, id: "s2", seriesNumber: "IGP-2", status: "pending", receipts }, { ...openSale, id: "s3", seriesNumber: "IGP-3" }]);
  const row = (await screen.findByText("IGP-1")).closest("tr")!;
  search.value = "";
  expect(within(row).getByText("Receipt Waiting")).toBeInTheDocument();
  expect(screen.queryByText("IGP-2")).toBeNull();
  expect(screen.queryByText("IGP-3")).toBeNull();
});

it("lets Finance reject, but not verify, a receipt left waiting on a cancelled sale", async () => {
  const receipt = { id: "r1", purpose: "installment", amountCentavos: 5000, method: "Cash", paidDate: "2026-12-02", referenceNo: null, documentNo: "OR-1", status: "submitted", submittedAt: "", verifiedAt: null, verifiedDate: null, history: [] } as IgpSaleView["receipts"][number];
  renderTab("dev-finance", [{ ...openSale, status: "cancelled", receipts: [receipt] }]);
  fireEvent.click(await screen.findByText("IGP-1"));
  const panel = await screen.findByRole("dialog", { name: "IGP-1" });
  expect(within(panel).queryByRole("button", { name: "Verify" })).toBeNull();
  fireEvent.click(within(panel).getByRole("button", { name: "Reject" }));
  expect(await screen.findByRole("dialog", { name: "Reject IGP receipt" })).toBeInTheDocument();
});

const due = { role: "DSC", recipientName: "Ana Cruz", stage: "stage1", rateBp: 300, amountCentavos: 2_400_000, carriedCentavos: 0, checkFirst: false } as const;
const made = { id: "c1", role: "DRI", recipientName: "Ben Ramos", stage: "full", amountCentavos: 1_200_000, status: "released", releaseDate: "2026-12-01" } as const;

it("shows the commissions of a sale and creates the missing ones only with a reason", async () => {
  const sent: unknown[] = [];
  renderWithApi(<IgpTab headerDialog={null} historyOpen={false} onHeaderDialogClose={() => {}} onHistoryClose={() => {}} />, "dev-admin", (url, init) => {
    if (url.pathname === "/api/v1/igp") return json({ sales: [{ ...openSale, commission: { rows: [made], due: [due, { ...due, stage: "full", checkFirst: true }], problem: null } }], buyers: [], sellers: [], accreditations: [], thresholdBp: 2500, grantTierRules: [], buyerMemberships: [] });
    if (url.pathname === "/api/v1/igp/actions") { sent.push(JSON.parse(String(init?.body))); return json({ sale: null }); }
  });
  fireEvent.click(await screen.findByText("IGP-1"));
  const panel = await screen.findByRole("dialog", { name: "IGP-1" });
  expect(within(panel).getByText("Referrer: Ben Ramos (Full payment)")).toBeInTheDocument();
  expect(within(panel).getByText("Closing seller: Ana Cruz (40% collected)")).toBeInTheDocument();
  expect(within(panel).getByText("Closing seller: Ana Cruz (Full payment)")).toBeInTheDocument();
  expect(within(panel).getAllByText(/Not created yet/)).toHaveLength(2);
  fireEvent.click(within(panel).getByRole("button", { name: "Create Commissions" }));
  const form = await screen.findByRole("dialog", { name: "Create Commissions?" });
  expect(within(form).getByText(/This creates 2 commissions, total ₱48,000.00, in the current open month\. First check that they were not already paid outside the system\. An earlier number of this sale already reached this stage\. The amount shown is not reduced by money paid outside the system\./)).toBeInTheDocument();
  fireEvent.click(within(form).getByRole("button", { name: "Create Commissions" }));
  expect(await within(form).findByText("Reason is required.")).toBeInTheDocument();
  expect(sent).toEqual([]);
  fireEvent.change(within(form).getByRole("textbox"), { target: { value: "Not paid by Excel." } });
  fireEvent.click(within(form).getByRole("button", { name: "Create Commissions" }));
  await waitFor(() => expect(sent).toEqual([{ type: "createCommissions", id: "s1", reason: "Not paid by Excel." }]));
});

it("offers no Create Commissions when nothing is due, and no commission section to a person who may not see it", async () => {
  renderTab("dev-admin", [{ ...openSale, commission: { rows: [], due: [], problem: null } }, { ...openSale, id: "s2", seriesNumber: "IGP-2" }]);
  fireEvent.click(await screen.findByText("IGP-1"));
  const panel = await screen.findByRole("dialog", { name: "IGP-1" });
  expect(within(panel).getByText(/No commission yet\. 40% of it is created/)).toBeInTheDocument();
  expect(within(panel).queryByRole("button", { name: "Create Commissions" })).toBeNull();
  cleanup();
  renderTab("dev-clerk", [openSale]);
  fireEvent.click(await screen.findByText("IGP-1"));
  expect(within(await screen.findByRole("dialog", { name: "IGP-1" })).queryByRole("heading", { name: "Commissions" })).toBeNull();
});
