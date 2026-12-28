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

const pendingMembership: MembershipView = {
  ...membership, id: "member-2", customerName: "Pending Customer", status: "pending",
  activationDate: null, fullSettlementDate: null, cardId: null, eligible: true,
};

it("filters pending activation memberships from the Pending status option", async () => {
  const user = userEvent.setup();
  renderWithApi(<MembershipTable data={[membership, pendingMembership]} caption="Memberships" emptyText="No memberships" />, "dev-admin",
    (url) => url.pathname === "/api/v1/memberships" ? json({ items: [membership, pendingMembership] }) : undefined);

  await screen.findByRole("row", { name: "Open membership of Test Customer" });
  await user.click(screen.getByRole("combobox", { name: "Status filter" }));
  await user.click(await screen.findByRole("option", { name: "Pending" }));
  expect(screen.getByRole("row", { name: "Open membership of Pending Customer" })).toBeVisible();
  expect(screen.queryByRole("row", { name: "Open membership of Test Customer" })).not.toBeInTheDocument();
});

it("opens already filtered when the URL requests a status", async () => {
  renderWithApi(<MembershipTable data={[membership, pendingMembership]} initialStatus="pending" caption="Memberships" emptyText="No memberships" />, "dev-admin",
    (url) => url.pathname === "/api/v1/memberships" ? json({ items: [membership, pendingMembership] }) : undefined);

  expect(await screen.findByRole("row", { name: "Open membership of Pending Customer" })).toBeVisible();
  expect(screen.queryByRole("row", { name: "Open membership of Test Customer" })).not.toBeInTheDocument();
});

it("shows card actions and Open Contract in the same order in the row and sheet", async () => {
  const user = userEvent.setup();
  renderWithApi(<MembershipTable data={[membership]} caption="Memberships" emptyText="No memberships" />, "dev-admin",
    (url) => url.pathname === "/api/v1/memberships" ? json({ items: [membership] }) : undefined);

  await user.click(await screen.findByRole("button", { name: "Actions for membership of Test Customer" }));
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual(["Card Picked Up", "Card And QR", "Transfer Card", "Add Extra Years", "Change Contact", "Upgrade Points", "Open Contract"]);
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("row", { name: "Open membership of Test Customer" }));
  const sheet = within(await screen.findByRole("dialog", { name: "Test Customer" }));
  const buttons = sheet.getAllByRole("button").filter((button) => ["Card Picked Up", "Card And QR"].includes(button.textContent ?? ""));
  expect(buttons.map((button) => button.textContent)).toEqual(["Card Picked Up", "Card And QR"]);
  await user.click(sheet.getByRole("button", { name: "More actions" }));
  expect(await screen.findByRole("menuitem", { name: "Open Contract" })).toBeVisible();
});
