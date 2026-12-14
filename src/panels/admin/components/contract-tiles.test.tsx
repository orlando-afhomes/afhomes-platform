import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { ContractView } from "@/data/contracts/contract-repository";
import type { PaymentView } from "@/data/contracts/payment-repository";
import { ContractTiles } from "./contract-sections";

afterEach(cleanup);

it.each([[0, "₱120,000.00"], [12_000_000, "₱0.00"]])("shows no amount due on replaced Gold with %s centavos refunded", (refund, remaining) => {
  const contract = { priceCentavos: 31_200_000, status: "finalized", replacedByContractId: "silver" } as ContractView;
  const payment = { status: "verified", amountCentavos: 31_200_000, adjustments: [
    { kind: "transfer_out", amountCentavos: 19_200_000 },
    ...(refund ? [{ kind: "refund", amountCentavos: refund }] : []),
  ] } as PaymentView;
  render(<ContractTiles contract={contract} payments={[payment]} />);
  const summary = within(screen.getByRole("group", { name: "Contract summary" }));
  expect(summary.getByText("Original Contract Price")).toBeVisible();
  expect(summary.getByText("Remaining for Refund Review")).toBeVisible();
  expect(summary.getByText("Remaining for Refund Review").nextElementSibling).toHaveTextContent(remaining);
  expect(summary.getByText("Amount Due").nextElementSibling).toHaveTextContent("₱0.00");
  expect(summary.getByText("No payment due")).toBeVisible();
  expect(summary.getByText("Replaced")).toBeVisible();
});
