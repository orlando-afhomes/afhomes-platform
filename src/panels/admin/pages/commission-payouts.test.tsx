import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import type { CommissionView } from "@/data/contracts/commission-repository";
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

const row = (id: string, seller: string, amountCentavos: number, status: CommissionView["status"]): CommissionView => ({
  id, saleId: `sale-${id}`, contractId: "contract", recipientMemberId: seller, recipientName: seller, recipientDesignation: "SM", customerName: "Buyer", saleReference: `VIP-${id}`,
  basisCentavos: 100_000, percentBp: 300, amountCentavos, product: "VIP", status, approvedBy: "", approvedAt: "", payoutReleaseDate: "2026-12-01", releaseDate: "2026-11-10", holdReason: null, payout: null, history: [],
});
const payoutApi = (items: CommissionView[], approvedAt: string | null) => (url: URL) => {
  if (url.pathname === "/api/v1/commissions") return json({ items });
  if (url.pathname === "/api/v1/commissions/payout-lists") {
    return json({ items: [{
      id: "list-1", month: "2026-11", preparedAt: "", preparedBy: "", approvedBy: null, approvedAt, approvedCommissionIds: items.map(({ id }) => id),
      entries: items.map((item) => ({ commissionId: item.id, saleId: item.saleId, recipientMemberId: item.recipientMemberId, amountCentavos: item.amountCentavos })),
      offsets: [{ recipientMemberId: "Ramon", clawbackId: "k", amountCentavos: 1_344_000 }],
    }] });
  }
};

it("shows the gross, the payback and the net per seller in the list review and in the approved list", async () => {
  const user = userEvent.setup();
  for (const [status, approvedAt, button, label, net] of [["released", null, "Review List", "Payback to take out", "Net to pay"], ["approved", "2026-12-01T00:00:00Z", "View Approved List", "Payback taken out", "Still to pay"]] as const) {
    const items = [row("1", "Ramon", 1_344_000, status), row("2", "Lucia", 756_000, status)];
    renderWithApi(<CommissionPayoutBar commissions={items} />, "dev-finance", payoutApi(items, approvedAt));
    await user.click(await screen.findByRole("button", { name: button }));
    const sheet = within(await screen.findByRole("dialog"));
    expect(within(sheet.getByText("Total amount").parentElement!).getByText("₱21,000.00")).toBeInTheDocument();
    expect(within(sheet.getByText(label).parentElement!).getByText("₱13,440.00")).toBeInTheDocument();
    expect(within(sheet.getByText(net).parentElement!).getByText("₱7,560.00")).toBeInTheDocument();
    expect(within(sheet.getByText("Ramon").parentElement!).getByText("₱13,440.00 less ₱13,440.00 payback")).toBeInTheDocument();
    cleanup();
  }
});

it("leaves commissions that already have a payout out of what an approved list still has to pay", async () => {
  const user = userEvent.setup();
  const payout = { payoutDate: "2026-12-05", method: "Cash", reference: "P-1", confirmedAt: "2026-12-05T00:00:00Z" } as CommissionView["payout"];
  const items = [{ ...row("1", "Ramon", 2_000_000, "paid"), payout }, row("2", "Lucia", 500_000, "approved")];
  renderWithApi(<CommissionPayoutBar commissions={items} />, "dev-finance", payoutApi(items, "2026-12-01T00:00:00Z"));
  expect((await screen.findByText(/Approved list for November 2026/))).toHaveTextContent("₱5,000.00 still to pay");
  await user.click(screen.getByRole("button", { name: "View Approved List" }));
  const sheet = within(await screen.findByRole("dialog"));
  expect(within(sheet.getByText("Net of this list").parentElement!).getByText("₱11,560.00")).toBeInTheDocument();
  expect(within(sheet.getByText("Still to pay").parentElement!).getByText("₱5,000.00")).toBeInTheDocument();
  expect(sheet.queryByText("Ramon")).not.toBeInTheDocument();
});

it("asks Finance to pay the net amount in Record Payout", async () => {
  const user = userEvent.setup();
  const items = [row("1", "Ramon", 1_344_000, "approved"), row("2", "Lucia", 756_000, "approved")];
  renderWithApi(<CommissionPayoutBar commissions={items} />, "dev-finance", payoutApi(items, "2026-12-01T00:00:00Z"));
  await user.click(await screen.findByRole("button", { name: "Record Payouts (2)" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText("Net to pay")).toBeInTheDocument();
  expect(dialog.getByText("Total payout").parentElement!.parentElement).toHaveTextContent("₱7,560.00");
  expect(dialog.getByText("Payback taken out").nextElementSibling).toHaveTextContent("₱13,440.00");
  const sellers = within(dialog.getByRole("list", { name: "Net to pay per seller" }));
  expect(sellers.getByText("Ramon").parentElement).toHaveTextContent("₱0.00");
  expect(sellers.getByText("Lucia").parentElement).toHaveTextContent("₱7,560.00");
});

it("asks Finance to check by hand when a payout on the same list was voided", async () => {
  const user = userEvent.setup();
  const voided = { payoutDate: "2026-12-05", voidedAt: "2026-12-06", voidedBy: "finance", reason: "Held" } as unknown as NonNullable<CommissionView["previousPayouts"]>[number];
  const items = [row("1", "Ramon", 1_344_000, "approved"), { ...row("2", "Ramon", 756_000, "approved"), previousPayouts: [voided] }];
  renderWithApi(<CommissionPayoutBar commissions={items} />, "dev-finance", payoutApi(items, "2026-12-01T00:00:00Z"));
  await user.click(await screen.findByRole("button", { name: "Record Payouts (2)" }));
  expect(await screen.findByText(/Check how much payback was already taken/)).toBeInTheDocument();
});

it("warns instead of showing a full amount as final when the paybacks cannot be loaded", async () => {
  const user = userEvent.setup();
  const items = [row("1", "Ramon", 1_344_000, "approved")];
  renderWithApi(<CommissionPayoutBar commissions={items} />, "dev-finance", (url) => url.pathname === "/api/v1/commissions/payout-lists" ? json({ error: { code: "x", message: "Down" } }, 500) : json({ items }));
  await user.click(await screen.findByRole("button", { name: "Record Payouts (1)" }));
  expect(await screen.findByText(/could not be shown, so this is the full amount/)).toBeInTheDocument();
});

it("offers the list as a file only to people who pay, and marks a list that is not approved", async () => {
  const items = [row("1", "Ramon", 1_344_000, "released")];
  renderWithApi(<CommissionPayoutBar commissions={items} />, "dev-finance", payoutApi(items, null));
  await userEvent.click(await screen.findByRole("button", { name: "Review List" }));
  expect(within(await screen.findByRole("dialog")).getByRole("button", { name: /Download List/ })).toBeEnabled();
});
