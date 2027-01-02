import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import { FinanceCollectionsPanel } from "./finance-collections";

const push = vi.fn();
const query = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams(query.value) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  query.value = "";
});

it("marks a contract whose card level change waits for Finance", async () => {
  const row = { state: "settled", balance: 0, verified: 10000, percent: 100, overdue: 0, daysPastDue: 0, nextDue: null };
  const contract = { productCode: "B1", schemeLabel: "Spot Cash", status: "finalized", classification: "S" };
  renderWithApi(<FinanceCollectionsPanel />, "dev-finance", (url) => url.pathname === "/api/v1/collections" ? json({
    items: [{ ...row, contract: { ...contract, id: "contract-1", customerName: "Waiting Customer", tierChange: { status: "pending_finance" } } }, { ...row, contract: { ...contract, id: "contract-2", customerName: "Quiet Customer" } }],
    page: 1, total: 2, receivablesCentavos: 0,
  }) : undefined);
  expect(within(await screen.findByRole("row", { name: "View collection for Waiting Customer" })).getByText("Terms to Confirm")).toBeInTheDocument();
  expect(within(screen.getByRole("row", { name: "View collection for Quiet Customer" })).queryByText("Terms to Confirm")).not.toBeInTheDocument();
});

it("opens the same contract from the collection row and its sheet footer", async () => {
  const user = userEvent.setup();
  renderWithApi(<FinanceCollectionsPanel />, "dev-admin", (url) => url.pathname === "/api/v1/collections" ? json({
    items: [{ contract: { id: "contract-1", customerName: "Test Customer", productCode: "B1", schemeLabel: "Spot Cash" },
      state: "outstanding", balance: 10000, verified: 10000, percent: 50, overdue: 0, daysPastDue: 0, nextDue: null }],
    page: 1, total: 1, receivablesCentavos: 10000,
  }) : undefined);
  await user.click(await screen.findByRole("button", { name: "Actions for collection for Test Customer" }));
  await user.click(await screen.findByRole("menuitem", { name: "Open Contract" }));
  await user.click(screen.getByRole("row", { name: "View collection for Test Customer" }));
  const footerAction = within(await screen.findByRole("dialog", { name: "Test Customer" })).getByRole("button", { name: "Open Contract" });
  expect(footerAction.querySelector("svg")).toBeInTheDocument();
  await user.click(footerAction);
  expect(push).toHaveBeenCalledTimes(2);
  expect(push.mock.calls[0]).toEqual(push.mock.calls[1]);
  expect(push.mock.calls[1][0]).toContain("/contract-1");
});

const dueRow = {
  contract: { id: "contract-1", customerName: "Due Customer", productCode: "B1", schemeLabel: "Installment", status: "finalized", classification: "S" },
  state: "outstanding", balance: 900_000, verified: 100_000, percent: 10, overdue: 0, daysPastDue: 0, nextDue: "2027-01-05", dueSoon: { date: "2027-01-05", amountCentavos: 50_000 }, followUp: null,
};

it("asks the server for payments due soon, earliest first, and saves a follow-up note", async () => {
  const user = userEvent.setup();
  query.value = "state=due-soon";
  const asked: string[] = [];
  const saved: unknown[] = [];
  renderWithApi(<FinanceCollectionsPanel />, "dev-finance", (url, init) => {
    if (init?.method === "POST") { saved.push([url.pathname, JSON.parse(String(init.body))]); return json({ id: "f1" }, 201); }
    if (url.pathname === "/api/v1/collections") { asked.push(url.search); return json({ items: [dueRow], page: 1, total: 1, receivablesCentavos: 900_000 }); }
  });
  expect(await screen.findByText("₱500.00")).toBeInTheDocument();
  expect(asked[0]).toMatch(/status=due-soon/);
  expect(asked[0]).toMatch(/sort=due&dir=asc/);
  await user.click(screen.getByRole("button", { name: "Actions for collection for Due Customer" }));
  await user.click(await screen.findByRole("menuitem", { name: "Add Follow-Up" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Add Follow-Up" }));
  await user.click(dialog.getByRole("button", { name: "Save Follow-Up" }));
  expect(saved).toEqual([]);
  await user.click(dialog.getByRole("combobox", { name: /Result/ }));
  await user.click(await screen.findByRole("option", { name: "Promised to Pay" }));
  await user.type(dialog.getByLabelText(/Note/), "Will pay on Friday");
  await user.click(dialog.getByRole("button", { name: "Save Follow-Up" }));
  await vi.waitFor(() => expect(saved).toEqual([["/api/v1/collections/contract-1/follow-ups", expect.objectContaining({ result: "promised", note: "Will pay on Friday", nextCallDate: null })]]));
});

it("prepares the download only for people who may see Finance reports", async () => {
  const user = userEvent.setup();
  const api = (url: URL) => url.pathname === "/api/v1/collections" ? json({ items: [dueRow], page: 1, total: 1, receivablesCentavos: 900_000 }) : undefined;
  renderWithApi(<FinanceCollectionsPanel />, "dev-finance", api);
  await user.click(await screen.findByRole("button", { name: "Prepare Download" }));
  expect(await screen.findByRole("button", { name: /Download List/ })).toBeEnabled();
});
