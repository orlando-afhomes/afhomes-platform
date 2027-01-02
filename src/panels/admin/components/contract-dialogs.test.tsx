import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { ContractView } from "@/data/contracts/contract-repository";
import { buildPaymentSchemes, buildProducts } from "@/data/seed/catalog";
import { buildSchedule } from "@/modules/contracts/rules";
import { json, renderWithApi } from "@/test/api-harness";
import { ProposeTermsAmendmentDialog } from "./contract-dialogs";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const products = buildProducts();
const schemes = buildPaymentSchemes();
const cash = schemes.find((item) => item.id === "scheme-spot-cash")!;
const bronze = products.find((item) => item.code === "B1")!;
const built = buildSchedule(bronze, cash, "2026-12-31");
const contract = {
  id: "contract-1", productCode: "B1", classification: "S", schemeId: cash.id, schemeLabel: cash.label, priceCentavos: built.priceCentavos, schedule: built.schedule,
} as unknown as ContractView;

function open(sent: unknown[]) {
  renderWithApi(<ProposeTermsAmendmentDialog contract={contract} onClose={vi.fn()} />, "dev-admin", (url, init) => {
    if (url.pathname === "/api/v1/products") return json({ items: products });
    if (url.pathname === "/api/v1/payment-schemes") return json({ items: schemes });
    if (url.pathname.endsWith("/terms-amendment")) { sent.push(JSON.parse(String(init?.body))); return json({ ok: true }); }
    return undefined;
  });
}
const choosePlan = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) => {
  await user.click(screen.getByRole("combobox", { name: /Payment plan/i }));
  await user.click(await screen.findByRole("option", { name }));
};

it("uses the new plan's price and due dates when Spot Cash becomes 4-Month", async () => {
  const user = userEvent.setup();
  const sent: Array<Record<string, unknown>> = [];
  open(sent);
  expect(await screen.findByLabelText(/Payment 2 due date/i)).toHaveValue("2027-01-07");
  await waitFor(() => expect(screen.getByRole("combobox", { name: /Payment plan/i })).not.toHaveTextContent("scheme-"));
  await choosePlan(user, /4-Month/i);
  expect(screen.getByLabelText(/New total price/i)).toHaveValue("72,000");
  expect([2, 3, 4, 5].map((seq) => (screen.getByLabelText(new RegExp(`Payment ${seq} due date`, "i")) as HTMLInputElement).value)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  expect(screen.queryByText(/Normal price for this plan/)).not.toBeInTheDocument();

  await user.clear(screen.getByLabelText(/New total price/i));
  await user.type(screen.getByLabelText(/New total price/i), "54000");
  expect(screen.getByText(/Normal price for this plan: ₱72,000\.00/)).toBeVisible();
  await user.type(screen.getByLabelText(/^Reason/i), "The customer pays monthly.");
  await user.click(screen.getByRole("button", { name: "Submit Terms Change" }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ schemeId: "scheme-installment-4m", priceCentavos: 5_400_000, dueDates: {} });
});

it("brings back the contract's own price and dates when the first plan is chosen again", async () => {
  const user = userEvent.setup();
  open([]);
  await screen.findByLabelText(/Payment 2 due date/i);
  await waitFor(() => expect(screen.getByRole("combobox", { name: /Payment plan/i })).not.toHaveTextContent("scheme-"));
  await choosePlan(user, /4-Month/i);
  await choosePlan(user, /Spot Cash/i);
  expect(screen.getByLabelText(/New total price/i)).toHaveValue("54,000");
  expect(screen.getByLabelText(/Payment 2 due date/i)).toHaveValue("2027-01-07");
  expect(screen.queryByLabelText(/Payment 3 due date/i)).not.toBeInTheDocument();
});
