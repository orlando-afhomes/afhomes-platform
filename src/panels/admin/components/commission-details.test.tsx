import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { CommissionView } from "@/data/contracts/commission-repository";
import { renderWithApi } from "@/test/api-harness";
import { CommissionDetailsSheet, payoutNote } from "./commission-shared";

const view = (overrides: Partial<CommissionView>) => ({
  id: "c1", saleId: "s1", contractId: "", recipientMemberId: "ana", recipientName: "Ana Cruz", recipientDesignation: "SM", customerName: "Test Buyer", basisCentavos: 300_000_000, percentBp: 300,
  amountCentavos: 1_200_000, product: "IGP", role: "DSC", stage: "stage1", status: "approved", approvedBy: "", approvedAt: "", holdReason: null, payout: null, history: [], payoutReleaseDate: null, ...overrides,
}) as CommissionView;

afterEach(cleanup);

it("shows the stage and the part already paid on the old number of a property commission", async () => {
  renderWithApi(<CommissionDetailsSheet detail={view({ carriedCentavos: 2_400_000 })} onClose={() => {}} items={[]} />);
  const sheet = await screen.findByRole("dialog", { name: "Ana Cruz" });
  expect(within(sheet).getByText("40% collected")).toBeInTheDocument();
  expect(within(sheet).getByText("Already paid on the old number")).toBeInTheDocument();
  expect(within(sheet).getByText("₱24,000.00")).toBeInTheDocument();
});

it("leaves a VIP commission's details as they were", async () => {
  renderWithApi(<CommissionDetailsSheet detail={view({ product: "VIP" })} onClose={() => {}} items={[]} />);
  const sheet = await screen.findByRole("dialog", { name: "Ana Cruz" });
  expect(within(sheet).queryByText("Stage")).toBeNull();
  expect(within(sheet).queryByText("Already paid on the old number")).toBeNull();
});

it("says when a payout opens for each stage", () => {
  expect(payoutNote(view({}))).toBe("Payout opens the month after 40% is verified");
  expect(payoutNote(view({ stage: "full" }))).toBe("Payout opens the month after full payment is verified");
});
