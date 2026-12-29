import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import { FinanceCancellationsPanel } from "./finance-cancellations";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const cancellationRequest = {
  ground: "non_payment", reason: "Requested after notice", requestedAt: "2026-12-01", status: "requested",
  decidedBy: null, decidedAt: null, forfeitedCentavos: null,
};

it("offers both decisions in order, reuses the decision dialog, and hides actions for the requester", async () => {
  const user = userEvent.setup();
  renderWithApi(<FinanceCancellationsPanel />, "dev-admin", (url) => url.pathname === "/api/v1/contracts" ? json({
    items: [
      { id: "contract-1", customerName: "Other Requester", productCode: "B1", cancellation: { ...cancellationRequest, requestedBy: "dev-finance" } },
      { id: "contract-2", customerName: "Same Requester", productCode: "B1", cancellation: { ...cancellationRequest, requestedBy: "dev-admin" } },
    ],
    page: 1, total: 2,
  }) : undefined);
  await user.click(await screen.findByRole("button", { name: "Actions for cancellation request from Other Requester" }));
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual(["Confirm Cancellation", "Decline Cancellation"]);
  expect(screen.queryByRole("button", { name: "Actions for cancellation request from Same Requester" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("menuitem", { name: "Confirm Cancellation" }));
  expect(await screen.findByRole("dialog", { name: "Confirm Cancellation, Payments Kept" })).toBeVisible();
});

it("lets a Super Administrator decide a cancellation they requested", async () => {
  const user = userEvent.setup();
  renderWithApi(<FinanceCancellationsPanel />, "dev-super-admin", (url) => url.pathname === "/api/v1/contracts" ? json({
    items: [{ id: "contract-1", customerName: "Same Requester", productCode: "B1", cancellation: { ...cancellationRequest, requestedBy: "dev-super-admin" } }],
    page: 1, total: 1,
  }) : undefined);
  await user.click(await screen.findByRole("button", { name: "Actions for cancellation request from Same Requester" }));
  await user.click(await screen.findByRole("menuitem", { name: "Confirm Cancellation" }));
  expect(await screen.findByRole("dialog", { name: "Confirm Cancellation, Payments Kept" })).toBeVisible();
});
