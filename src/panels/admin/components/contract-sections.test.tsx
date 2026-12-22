import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ContractView } from "@/data/contracts/contract-repository";
import { renderWithApi } from "@/test/api-harness";
import { ContractCommissionRateNotice, type ContractRecord } from "./contract-sections";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function notice(sale: ContractView["sale"]) {
  const contract = {
    id: "contract-1", sale, sellerMemberId: "seller-1",
    missingCommissionRates: [{ role: "DSC", memberName: "Ana Cruz" }],
  } as unknown as ContractView;
  return { contract, membership: null } as unknown as ContractRecord;
}

it("offers the rate schedule when rates are missing before a sale exists", async () => {
  renderWithApi(<ContractCommissionRateNotice {...notice(null)} />, "dev-super-admin");
  expect(await screen.findByRole("link", { name: "Open Rate Schedule" })).toHaveAttribute("href", "/admin/commissions?tab=rates");
  expect(screen.queryByRole("link", { name: "Set Closing Seller Override" })).not.toBeInTheDocument();
});

it("also offers the seller override link once the sale exists", async () => {
  renderWithApi(<ContractCommissionRateNotice {...notice({ id: "sale-1", status: "pending", confirmedDate: null })} />, "dev-super-admin");
  expect(await screen.findByRole("link", { name: "Open Rate Schedule" })).toBeInTheDocument();
  expect(await screen.findByRole("link", { name: "Set Closing Seller Override" })).toHaveAttribute(
    "href", "/admin/commissions?tab=commissions&sale=sale-1&role=DSC",
  );
});
