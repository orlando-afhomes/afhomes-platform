import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import { FinanceCollectionsPanel } from "./finance-collections";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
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
