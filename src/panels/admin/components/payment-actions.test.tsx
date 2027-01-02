import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Payment } from "@/modules/finance/types";
import { PaymentSubmitDialog } from "./payment-actions";

const mocks = vi.hoisted(() => ({
  submit: vi.fn(),
  contract: { data: null as unknown },
  payments: { data: null as unknown },
}));

vi.mock("@/data/business-queries", () => ({
  useContract: () => mocks.contract,
  useContractPayments: () => mocks.payments,
  useContractsPage: () => ({ data: undefined, isLoading: false }),
  useOperation: () => true,
  usePayment: () => ({ data: undefined, isSuccess: false }),
  usePaymentAction: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSubmitPayment: () => ({ mutateAsync: mocks.submit, isPending: false }),
  useSubmitUnmatchedReceipt: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/data/settings-queries", () => ({ useReferenceEntries: () => ({ data: [] }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), promise: vi.fn() } }));

const contract = {
  id: "contract-1",
  priceCentavos: 10_000_000,
  schedule: [
    { seq: 1, label: "Reservation fee", purpose: "reservation", amountCentavos: 1_000_000, dueDate: null },
    { seq: 2, label: "Down payment", purpose: "down_payment", amountCentavos: 2_000_000, dueDate: null },
    { seq: 3, label: "MA1", purpose: "installment", amountCentavos: 1_500_000, dueDate: null },
    { seq: 4, label: "MA2", purpose: "installment", amountCentavos: 1_500_000, dueDate: null },
    { seq: 5, label: "Balance", purpose: "full", amountCentavos: 4_000_000, dueDate: null },
  ],
};

const verified = (id: string, purpose: Payment["purpose"], amountCentavos: number): Payment => ({
  id, contractId: contract.id, customerId: "customer-1", saleId: null, purpose, amountCentavos,
  method: "Cash", paidDate: "2026-12-17", referenceNo: `PAY-${id}`, documentNo: null, evidenceFileName: null,
  submittedBy: "clerk-1", submittedAt: "2026-12-17T01:00:00Z", status: "verified", verifiedBy: "finance-1",
  verifiedAt: "2026-12-17T02:00:00Z", verifiedDate: "2026-12-17", decisionReason: null, adjustments: [], history: [],
});

beforeEach(() => {
  mocks.submit.mockResolvedValue(undefined);
  mocks.contract = { data: contract };
  mocks.payments = { data: { items: [verified("p1", "reservation", 1_000_000), verified("p2", "down_payment", 2_000_000)] } };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function choosePurpose(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.click(screen.getByRole("combobox", { name: "Purpose" }));
  await user.click(await screen.findByRole("option", { name: label }));
}

describe("PaymentSubmitDialog", () => {
  it("auto-fills Amount when Purpose changes and clears it for a fully paid purpose", async () => {
    const user = userEvent.setup();
    render(<PaymentSubmitDialog contractId={contract.id} open onClose={vi.fn()} />);
    const amount = screen.getByLabelText(/Amount/);

    expect(screen.getByRole("combobox", { name: "Purpose" })).toHaveValue("Installment");
    expect(amount).toHaveValue("15,000");

    await choosePurpose(user, "Full payment");
    expect(amount).toHaveValue("70,000");

    await choosePurpose(user, "Reservation");
    expect(amount).toHaveValue("");

    await choosePurpose(user, "Down payment");
    expect(amount).toHaveValue("");
  });

  it("keeps Amount editable after the auto-fill", async () => {
    const user = userEvent.setup();
    render(<PaymentSubmitDialog contractId={contract.id} open onClose={vi.fn()} />);
    await choosePurpose(user, "Installment");
    const amount = screen.getByLabelText(/Amount/);
    expect(amount).toHaveValue("15,000");
    await user.clear(amount);
    await user.type(amount, "5000");
    expect(amount).toHaveValue("5,000");
  });

  it("shows the automatic cash placeholder and short helper text while keeping other methods unchanged", async () => {
    const user = userEvent.setup();
    render(<PaymentSubmitDialog contractId={contract.id} open onClose={vi.fn()} />);
    const receipt = screen.getByLabelText(/Invoice \/ Receipt number/i);
    expect(receipt).toBeDisabled();
    expect(receipt).toHaveAttribute("placeholder", "Assigned Automatically");
    expect(screen.getByText("Payment reference is generated automatically.")).toBeVisible();
    expect(screen.queryByText(/PAY-YYYYMMDD-NNNN/)).toBeNull();

    await user.click(screen.getByRole("combobox", { name: "Method" }));
    await user.click(await screen.findByRole("option", { name: "Bank Transfer" }));
    expect(receipt).toBeEnabled();
    expect(receipt).toHaveAttribute("placeholder", "Bank reference, e.g. FT26121301234");
  });

  it("asks for the receipt or reference number of every method except Cash", async () => {
    const user = userEvent.setup();
    render(<PaymentSubmitDialog contractId={contract.id} open onClose={vi.fn()} />);
    const receipt = screen.getByLabelText(/Invoice \/ Receipt number/i);
    expect(receipt).not.toHaveAttribute("aria-required");
    await user.click(screen.getByRole("combobox", { name: "Method" }));
    await user.click(await screen.findByRole("option", { name: "GCash" }));
    expect(receipt).toHaveAttribute("aria-required", "true");

    await user.click(screen.getByRole("button", { name: "Submit Payment" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the receipt or bank reference number.");
    expect(mocks.submit).not.toHaveBeenCalled();

    await user.type(receipt, "9001234567890");
    await user.click(screen.getByRole("button", { name: "Submit Payment" }));
    expect(mocks.submit).toHaveBeenCalledWith(expect.objectContaining({ method: "GCash", documentNo: "9001234567890" }));
  });

  it("renders the redesigned receipt file card", () => {
    render(<PaymentSubmitDialog contractId={contract.id} open onClose={vi.fn()} />);
    expect(screen.getByText("No image selected")).toBeVisible();
    expect(screen.getByText("Image or PDF up to 10 MB.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Select File" })).toBeVisible();
    expect(screen.getByRole("button", { name: /take picture/i })).toBeVisible();
  });
});
