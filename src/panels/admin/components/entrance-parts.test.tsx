import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { VipView } from "@/data/contracts/vip-work";
import { json, renderWithApi } from "@/test/api-harness";
import { VipWorkPanel } from "./vip-work";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const view: VipView = {
  enabled: true,
  forms: [{ key: "visit", label: "Record Visit", fields: [] }, { key: "close", label: "Close Day", fields: [] }],
  rows: [],
  desk: {
    today: "2026-12-29", feeCentavos: 30_000,
    days: [{ date: "2026-12-29", tickets: 4, cardCentavos: 20_000, ewalletCentavos: 0, unpaid: [] }],
    cards: [{ membershipId: "m1", name: "Test Maria", level: "Gold", vipNumber: "V1", holders: [{ name: "Test Maria", born: null }], validUntil: "2036-12-05", problem: null, discountPercent: 15 }, { membershipId: "m2", name: "Test Ana", level: "Bronze", vipNumber: "V2", holders: [{ name: "Test Ana", born: null }], validUntil: "2026-11-20", problem: "Card expired on Nov 20, 2026", discountPercent: 15 }],
  },
};

type Sent = { action: string; values: Record<string, string> };
function open() {
  const sent: Sent[] = [];
  renderWithApi(<VipWorkPanel area="entrance" />, "dev-admin", (url, init) => {
    if (url.pathname !== "/api/v1/vip/entrance") return undefined;
    if (init?.method !== "POST") return json(view);
    const body = JSON.parse(String(init.body)) as Sent;
    sent.push(body);
    return json({ message: "Saved.", ...(body.action === "count" ? { expected: { cashCentavos: 76_500 } } : {}) });
  });
  return sent;
}

it("turns an expired card, a face that does not match or no card into a saved refusal", async () => {
  const user = userEvent.setup();
  const sent = open();
  await user.click(await screen.findByRole("button", { name: "Record Visit" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Record Visit" }));
  const save = () => dialog.getByRole("button", { name: "Save Refusal" });

  await user.type(dialog.getByRole("searchbox"), "Test");
  await user.click(dialog.getByRole("button", { name: /Test Ana/ }));
  expect(dialog.getByRole("button", { name: "Card Expired" })).toHaveAttribute("aria-pressed", "true");
  await user.click(save());
  await vi.waitFor(() => expect(sent[0]).toMatchObject({ action: "refuse", values: { card: "m2", who: "Test Ana", reason: "Card Expired" } }));

  await user.click(await dialog.findByRole("button", { name: "Next Guest" }));
  await user.type(dialog.getByRole("searchbox"), "Maria");
  await user.click(dialog.getByRole("button", { name: /Test Maria/ }));
  await user.click(dialog.getByRole("button", { name: "No Match" }));
  expect(dialog.queryByRole("button", { name: "Record Visit" })).not.toBeInTheDocument();
  await user.click(save());
  await vi.waitFor(() => expect(sent[1]).toMatchObject({ action: "refuse", values: { card: "m1", who: "Test Maria", reason: "Not The Cardholder" } }));

  await user.click(await dialog.findByRole("button", { name: "Next Guest" }));
  await user.click(dialog.getByRole("button", { name: "No Card" }));
  expect(save()).toBeDisabled();
  await user.type(dialog.getByRole("textbox", { name: "Name Of The Guest" }), "Test Pedro");
  await user.click(save());
  await vi.waitFor(() => expect(sent[2]).toMatchObject({ action: "refuse", values: { card: "", who: "Test Pedro", reason: "No VIP card" } }));
}, 60_000);

it("asks only for the cash, hides the expected amount until it is in, and needs a note when it differs", async () => {
  const user = userEvent.setup();
  const sent = open();
  await user.click(await screen.findByRole("button", { name: "Close Day" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Close Day" }));
  expect(dialog.getByRole("button", { name: "Check Count" })).toBeDisabled();
  await user.type(dialog.getByRole("textbox", { name: "Cash In The Drawer" }), "565");
  expect(dialog.queryByText("Cash Marked Paid")).not.toBeInTheDocument();
  await user.click(dialog.getByRole("button", { name: "Check Count" }));

  expect(await dialog.findByText("₱200.00 missing")).toBeInTheDocument();
  const close = dialog.getByRole("button", { name: "Close Day" });
  expect(close).toBeDisabled();
  const cash = dialog.getByRole("textbox", { name: "Cash In The Drawer" });
  await user.clear(cash);
  await user.type(cash, "765");
  expect(dialog.getByText("Everything Matches")).toBeInTheDocument();
  await user.click(close);
  await vi.waitFor(() => expect(sent[1]).toEqual({ action: "close", id: null, values: { date: "2026-12-29", cash: "765", note: "" } }));
  expect(await dialog.findByText("Day Closed")).toBeInTheDocument();
}, 60_000);
