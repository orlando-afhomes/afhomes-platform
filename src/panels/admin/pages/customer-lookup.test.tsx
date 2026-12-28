import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { CustomerLookupResult } from "@/data/contracts/membership-repository";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { json, renderWithApi } from "@/test/api-harness";
import { CustomerLookupPanel } from "./customer-lookup";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const guest = (id: string, customerName: string): CustomerLookupResult => ({
  membershipId: id, customerName, customerNumber: "2026-00012", productCode: "G1", vipNumber: "26111800007G1C01S",
  validUntil: null, weekdayPoints: 15000, weekendPoints: 10000, totalPoints: 25000,
});

function SignedIn() {
  return useAccessSnapshot().ready ? <CustomerLookupPanel /> : null;
}

const open = (identity: string) =>
  renderWithApi(<SignedIn />, identity, (url) => (url.pathname === "/api/v1/memberships/lookup" ? json({ items: [guest("m-1", "Ana Guest"), guest("m-2", "Ben Guest")] }) : undefined));

it("opens a match from the keyboard with Earn Points on the card, then clears the search", async () => {
  const user = userEvent.setup();
  open("dev-admin");
  const field = await screen.findByRole("searchbox", { name: "Find customer" });
  await user.type(field, "guest");
  await screen.findByText("2 active customers found");
  await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");

  const card = within(await screen.findByRole("region", { name: "Customer card of Ben Guest" }));
  expect(card.getByText("25,000")).toBeTruthy();
  expect(await card.findByRole("button", { name: "Earn Points" })).toBeTruthy();
  expect(screen.queryByRole("list", { name: "Suggested customers" })).toBeNull();

  await user.click(screen.getByRole("button", { name: "Clear search" }));
  expect(screen.queryByRole("region", { name: /Customer card/ })).toBeNull();
  expect(screen.queryByRole("list", { name: "Suggested customers" })).toBeNull();
  expect(document.activeElement).toBe(field);
}, 30_000);

it("never shows points or Earn Points to the counter role", async () => {
  const user = userEvent.setup();
  open("dev-gsd");
  await user.type(await screen.findByRole("searchbox", { name: "Find customer" }), "guest");
  const list = within(await screen.findByRole("list", { name: "Suggested customers" }));
  expect(list.queryByText(/points/)).toBeNull();
  await user.click(list.getByRole("button", { name: /Ana Guest/ }));
  const card = within(await screen.findByRole("region", { name: "Customer card of Ana Guest" }));
  expect(card.queryByText("Total Points")).toBeNull();
  expect(card.queryByRole("button", { name: "Earn Points" })).toBeNull();
}, 30_000);
