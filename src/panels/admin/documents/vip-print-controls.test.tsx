import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ContractView } from "@/data/contracts/contract-repository";
import { json, renderWithApi } from "@/test/api-harness";
import { ContractPrintControls } from "./vip-print-controls";

afterEach(cleanup);

const customer = { id: "cust-1", displayName: "Ana Santos", firstName: "Ana", lastName: "Santos", restricted: false, status: "approved" };

// Only the fields the controls read. A Gold Spot Cash contract has no supplied Grant template.
const spotCash = {
  id: "contract-1",
  customerId: "cust-1",
  productCode: "G1",
  status: "finalized",
  classification: "S",
  schemeId: "scheme-spot-cash",
  vipNumber: "26120700001G1C01S",
  schedule: [],
  priceCentavos: 31_200_000,
  genealogy: [],
  sellerMemberId: null,
} as unknown as ContractView;

// The 4-month installment plan the Gold Grant template describes: P390,000 as P10,000 plus four P95,000 payments.
const installment = {
  ...spotCash,
  schemeId: "scheme-installment-4m",
  priceCentavos: 39_000_000,
  schedule: [
    { seq: 1, purpose: "reservation", amountCentavos: 1_000_000, label: "Reservation", dueDate: "2026-12-07" },
    ...[2, 3, 4, 5].map((seq) => ({ seq, purpose: "installment", amountCentavos: 9_500_000, label: `Installment ${seq - 1}`, dueDate: "2027-01-07" })),
  ],
} as unknown as ContractView;

function renderControls(contract: ContractView, props: Partial<React.ComponentProps<typeof ContractPrintControls>> = {}) {
  return renderWithApi(<ContractPrintControls contract={contract} payments={[]} {...props} />, "dev-super-admin", (url) => {
    if (url.pathname === "/api/v1/customers") return json({ items: [customer], nextCursor: null });
    if (url.pathname === "/api/v1/members") return json({ items: [], nextCursor: null });
    return undefined;
  });
}

describe("ContractPrintControls", () => {
  it("shows no Print Grant button and no warning box for a plan without a Grant template", async () => {
    renderControls({ ...spotCash, schedule: [{ seq: 1, purpose: "reservation", amountCentavos: 1_000_000, label: "Reservation", dueDate: "2026-12-07" }] } as unknown as ContractView);
    expect(await screen.findByRole("button", { name: /Print Agreement/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Print Grant/ })).toBeNull();
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("offers Print Grant, enabled, for a finalized 4-month contract with its VIP Number", async () => {
    renderControls(installment);
    const grant = await screen.findByRole("button", { name: /Print Grant/ });
    expect((grant as HTMLButtonElement).disabled).toBe(false);
  });

  it("hides Print Grant until the VIP Number is issued, and keeps the summary control in the same row", async () => {
    renderControls({ ...installment, vipNumber: null } as unknown as ContractView, { summaryControl: <button type="button">Print Summary</button> });
    const summary = await screen.findByRole("button", { name: "Print Summary" });
    expect(screen.queryByRole("button", { name: /Print Grant/ })).toBeNull();
    expect(summary.parentElement?.className).toContain("auto-cols-fr");
  });
});
