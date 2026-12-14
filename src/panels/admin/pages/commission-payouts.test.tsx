import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import { CommissionPayoutBar } from "./commission-payouts";

afterEach(cleanup);

it("offers the same approval action in the payout list menu and detail footer", async () => {
  const user = userEvent.setup();
  renderWithApi(<CommissionPayoutBar commissions={[]} />, "dev-super-admin", (url) => {
    if (url.pathname === "/api/v1/commissions/payout-lists") {
      return json({ items: [{ id: "list-1", month: "2026-12", entries: [], approvedAt: null }] });
    }
  });

  await user.click(await screen.findByRole("button", { name: "Actions for Payout list for December 2026" }));
  expect(await screen.findByRole("menuitem", { name: "Approve List" })).toBeVisible();
  await user.keyboard("{Escape}");

  await user.click(screen.getByRole("button", { name: "Review List" }));
  const sheet = await screen.findByRole("dialog");
  expect(within(sheet).getByRole("button", { name: "Approve List" })).toBeVisible();
});
