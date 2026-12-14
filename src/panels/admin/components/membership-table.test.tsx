import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { MembershipView } from "@/data/contracts/membership-repository";
import { json, renderWithApi } from "@/test/api-harness";
import { MembershipTable } from "./membership-table";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const membership: MembershipView = {
  id: "member-1", customerId: "customer-1", contractId: "contract-1", productCode: "B1",
  customerName: "Test Customer", productName: "Bronze", schemeLabel: "Spot Cash",
  status: "active", activationDate: "2026-12-01", fullSettlementDate: "2026-12-01",
  validityEndDate: null, cardId: "VIP-1", raNumber: "VIP-1", financialHold: false,
  createdAt: "2026-12-01", history: [], eligible: false, blockers: [],
};

it("shows card actions and Open Contract in the same order in the row and sheet", async () => {
  const user = userEvent.setup();
  renderWithApi(<MembershipTable data={[membership]} caption="Memberships" emptyText="No memberships" />, "dev-admin",
    (url) => url.pathname === "/api/v1/memberships" ? json({ items: [membership] }) : undefined);

  await user.click(await screen.findByRole("button", { name: "Actions for membership of Test Customer" }));
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual(["Manage Card", "Card Picked Up", "Open Contract"]);
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("row", { name: "Open membership of Test Customer" }));
  const sheet = within(await screen.findByRole("dialog", { name: "Test Customer" }));
  const buttons = sheet.getAllByRole("button").filter((button) => ["Manage Card", "Card Picked Up"].includes(button.textContent ?? ""));
  expect(buttons.map((button) => button.textContent)).toEqual(["Manage Card", "Card Picked Up"]);
  await user.click(sheet.getByRole("button", { name: "More actions" }));
  expect(await screen.findByRole("menuitem", { name: "Open Contract" })).toBeVisible();
});
