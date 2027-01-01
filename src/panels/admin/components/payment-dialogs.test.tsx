import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { PaymentView, UnmatchedReceiptView } from "@/data/contracts/payment-repository";
import { json, renderWithApi } from "@/test/api-harness";
import { usePaymentActions, useUnmatchedReceiptActions } from "./payment-actions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/admin/finance" }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const contract = { customerName: "Ana Santos", productCode: "G1", priceCentavos: 31_200_000, createdAt: "2026-12-07T02:00:00Z" };
const returned = {
  id: "payment-1", contractId: "contract-1", customerId: "customer-1", customerName: "Ana Santos", contractLabel: "Gold", submitterName: "Clerk", submittedBy: "dev-clerk",
  purpose: "installment", amountCentavos: 1_000_000, method: "GCash", paidDate: "2026-12-07", referenceNo: "PAY-1", documentNo: null, evidenceFileName: null, status: "returned",
  decisionReason: "No number.", submittedAt: "2026-12-07T02:00:00Z", verifiedDate: null, history: [], adjustments: [],
} as unknown as PaymentView;
const unmatched = { id: "receipt-1", amountCentavos: 1_000_000, method: "GCash", paidDate: "2026-12-07", orNumber: "GC-1", status: "unmatched" } as UnmatchedReceiptView;

function Unmatched() {
  const { openIntake, open, dialogs } = useUnmatchedReceiptActions();
  return <><button onClick={openIntake}>Record</button><button onClick={() => open?.(unmatched)}>Match</button>{dialogs}</>;
}

function Payments() {
  const { rowActions, dialogs } = usePaymentActions();
  return <>{rowActions(returned)}{dialogs}</>;
}

it("names the contracts of a match by customer, VIP Number, card and price, never by an internal code", async () => {
  const user = userEvent.setup();
  renderWithApi(<Unmatched />, "dev-finance", (url) => url.pathname === "/api/v1/contracts"
    ? json({ items: [{ ...contract, id: "fe116a889d0a4ff7", vipNumber: "26120700001G1C01S" }, { ...contract, id: "2165edfd4f214296" }], total: 2 })
    : undefined);
  await waitFor(async () => {
    await user.click(screen.getByRole("button", { name: "Match" }));
    expect(screen.getByRole("dialog")).toBeVisible();
  });
  await user.click(await screen.findByRole("combobox", { name: "Contract" }));
  const options = (await screen.findAllByRole("option")).map((option) => option.textContent);
  expect(options[0]).toMatch(/^Ana Santos · 26120700001G1C01S · .+ · ₱312,000/);
  expect(options[1]).toMatch(/^Ana Santos · No VIP Number yet, prepared Dec 7, 2026 · .+ · ₱312,000/);
});

it("offers no file field for an unmatched receipt, because its file cannot be saved", async () => {
  const user = userEvent.setup();
  renderWithApi(<Unmatched />, "dev-clerk");
  await user.click(screen.getByRole("button", { name: "Record" }));
  expect(await screen.findByLabelText(/OR \/ bank reference number/i)).toBeVisible();
  expect(screen.queryByRole("button", { name: /select file|take picture/i })).toBeNull();
});

it("does not resend a non-cash receipt without its number", async () => {
  const user = userEvent.setup();
  renderWithApi(<Payments />, "dev-clerk");
  await user.click(await screen.findByRole("button", { name: /payment for Ana Santos/i }));
  await user.click(await screen.findByRole("menuitem", { name: "Resend" }));
  const number = await screen.findByLabelText(/Invoice \/ Receipt number/i);
  expect(number).toHaveAttribute("aria-required", "true");
  await user.click(screen.getByRole("button", { name: "Resend Payment" }));
  expect(await screen.findByText("Enter the receipt or bank reference number.")).toBeVisible();
  expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes("/resubmit"))).toBe(false);
});
