import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { CommissionView } from "@/data/contracts/commission-repository";
import type { CommissionClawback } from "@/modules/commissions/types";
import { json, renderWithApi } from "@/test/api-harness";
import { CommissionsAreaPage } from "./commissions-area";

const { nav } = vi.hoisted(() => ({ nav: { tab: "recovery" } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/commissions",
  useSearchParams: () => new URLSearchParams(`tab=${nav.tab}`),
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const commission = {
  id: "c1", saleId: "s", contractId: "k", recipientMemberId: "m1", recipientName: "Lucia Echo", recipientDesignation: "SM", customerName: "Buyer",
  basisCentavos: 100_000, percentBp: 300, amountCentavos: 270_000, product: "VIP", status: "paid", approvedBy: "", approvedAt: "", payoutReleaseDate: null, holdReason: null, payout: null, history: [],
} as CommissionView;
const clawback: CommissionClawback = {
  id: "cb1", commissionId: "c1", saleId: "s", recipientMemberId: "m1", trigger: "cancellation", raisedDate: "2026-12-01", amountCentavos: 1_000_000, writeOff: null,
  recoveries: [
    { date: "2026-12-02", amountCentavos: 378_000, reference: "EARLY-PAYOUT-OFFSET:c9:cb1", actorId: "f" },
    { date: "2026-12-03", amountCentavos: 100_000, reference: "LEADER-PAYROLL:2026-12:cb1", actorId: "f" },
    { date: "2026-12-04", amountCentavos: 200_000, reference: "PAYOUT-OFFSET:l1:cb1", actorId: "f" },
    { date: "2026-12-05", amountCentavos: -150_000, reference: "PAYOUT-OFFSET-REVERSED:l1:cb1", actorId: "f" },
  ],
};
const api = (url: URL) => {
  if (url.pathname === "/api/v1/commissions") return json({ items: [commission] });
  if (url.pathname === "/api/v1/commissions/clawbacks") return json({ items: [clawback] });
  if (url.pathname === "/api/v1/commissions/payroll") return json({ month: url.searchParams.get("month"), positionRates: null, rows: [], issues: [], lifecycle: "draft", liveEnabled: false });
  if (url.pathname === "/api/v1/commissions/allowance-rates") return json({ currentMonth: "2027-01", positions: [], overrides: [], leaders: [] });
};

it("keeps a seller on Commission Paybacks when the page opens on that tab", async () => {
  nav.tab = "recovery";
  window.history.replaceState(null, "", "/admin/commissions?tab=recovery");
  const seen: string[] = [];
  const replace = vi.spyOn(window.history, "replaceState").mockImplementation((_state, _title, url) => { seen.push(String(url)); });
  // The commission list answers last, as on a real refresh.
  renderWithApi(<CommissionsAreaPage />, "dev-svd-a", async (url) => {
    if (url.pathname === "/api/v1/commissions") await new Promise((done) => setTimeout(done, 300));
    return api(url);
  });
  expect(await screen.findByRole("table", { name: "Commission Paybacks" })).toBeInTheDocument();
  expect(seen.filter((url) => url.includes("tab=commissions"))).toEqual([]);
  replace.mockRestore();
});

it("sends only the amount and the reference when a payback is received", async () => {
  const user = userEvent.setup();
  nav.tab = "recovery";
  const bodies: unknown[] = [];
  renderWithApi(<CommissionsAreaPage />, "dev-finance", (url, init) => {
    if (url.pathname === "/api/v1/commissions/clawbacks/cb1/recovery") { bodies.push(JSON.parse(String(init?.body))); return json({ ok: true }); }
    return api(url);
  });
  await user.click(await screen.findByRole("button", { name: /Actions for payback for Lucia Echo/ }));
  await user.click(await screen.findByRole("menuitem", { name: "Payback Received" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Payback Received" }));
  await user.type(dialog.getByLabelText(/Amount received/i), "1000");
  await user.type(dialog.getByLabelText(/Payback reference/i), "OR-1");
  await user.click(dialog.getByRole("button", { name: "Record Payback" }));
  await waitFor(() => expect(bodies).toEqual([{ amountCentavos: 100_000, reference: "OR-1" }]));
});

it("tells the payback history in plain words", async () => {
  const user = userEvent.setup();
  nav.tab = "recovery";
  renderWithApi(<CommissionsAreaPage />, "dev-finance", api);
  await user.click(await screen.findByRole("row", { name: "Open payback for Lucia Echo" }));
  const sheet = within(await screen.findByRole("dialog"));
  expect(sheet.getByText("Taken out of the payout: ₱3,780.00")).toBeInTheDocument();
  expect(sheet.getByText("Taken out of the allowance: ₱1,000.00")).toBeInTheDocument();
  expect(sheet.getByText(/^Owed again: ₱1,500\.00\./)).toBeInTheDocument();
  expect(sheet.queryByText(/OFFSET|LEADER-PAYROLL/)).toBeNull();
});

it("lets an Administrator record a leader's contract start date from Leader Allowances, and hides it from Finance", async () => {
  const user = userEvent.setup();
  nav.tab = "allowances";
  renderWithApi(<CommissionsAreaPage />, "dev-admin", (url) => url.pathname === "/api/v1/commissions/rates" ? json({ rates: [], periods: [], members: [] }) : api(url));
  await user.click(await screen.findByRole("button", { name: "Contract Start Dates" }));
  expect(within(await screen.findByRole("dialog")).getByRole("heading", { name: "Contract Start Date" })).toBeInTheDocument();
  cleanup();
  renderWithApi(<CommissionsAreaPage />, "dev-finance", api);
  expect(await screen.findByLabelText(/payroll month/i)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Contract Start Dates" })).toBeNull();
});

it("records a due refund as paid without sending an amount, and only an Administrator may undo it", async () => {
  const user = userEvent.setup();
  nav.tab = "recovery";
  const due = { ...clawback, recoveries: [], amountCentavos: 0, refundDueCentavos: 45_000 };
  const bodies: Record<string, unknown>[] = [];
  const withRefund = (row: CommissionClawback) => (url: URL, init?: RequestInit) => {
    if (url.pathname.startsWith("/api/v1/commissions/clawbacks/cb1/refund")) { bodies.push({ path: url.pathname, ...JSON.parse(String(init?.body)) }); return json({ ok: true }); }
    return url.pathname === "/api/v1/commissions/clawbacks" ? json({ items: [row] }) : api(url);
  };
  renderWithApi(<CommissionsAreaPage />, "dev-finance", withRefund(due));
  await user.click(await screen.findByRole("button", { name: /Actions for payback for Lucia Echo/ }));
  await user.click(await screen.findByRole("menuitem", { name: "Refund Paid" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Refund Paid" }));
  expect(dialog.getByText(/₱450\.00/)).toBeInTheDocument();
  await user.click(dialog.getByRole("combobox"));
  await user.click(await screen.findByRole("option", { name: "Cash" }));
  await user.type(dialog.getByLabelText(/Reference/i), "RF-1");
  await user.click(dialog.getByRole("button", { name: "Record Refund" }));
  await waitFor(() => expect(bodies).toEqual([{ path: "/api/v1/commissions/clawbacks/cb1/refund-paid", date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), method: "Cash", reference: "RF-1" }]));
  cleanup();

  const paid = { ...due, refundPaid: { date: "2026-12-30", method: "Cash", reference: "RF-1", amountCentavos: 45_000, actorId: "f", actorName: "Finance", at: "2026-12-30T00:00:00Z" } };
  for (const [who, offered] of [["dev-finance", false], ["dev-admin", true]] as const) {
    renderWithApi(<CommissionsAreaPage />, who, withRefund(paid));
    await user.click(await screen.findByRole("row", { name: "Open payback for Lucia Echo" }));
    const sheet = within(await screen.findByRole("dialog"));
    expect(sheet.getByText("RF-1")).toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: "Refund Paid" })).toBeNull();
    expect(Boolean(sheet.queryByRole("button", { name: "Undo Refund Paid" }))).toBe(offered);
    cleanup();
  }
});
