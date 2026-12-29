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

const base = { level: "Gold", validUntil: "2036-12-05", discountPercent: 15 };
const view: VipView = {
  enabled: true,
  forms: [{ key: "visit", label: "Record Visit", fields: [] }],
  rows: [],
  desk: {
    today: "2026-12-29",
    days: [],
    feeCentavos: 30_000,
    cards: [
      { ...base, membershipId: "m1", name: "Test Maria", vipNumber: "V1", holders: [{ name: "Test Maria", born: "1985-03-14" }], problem: null },
      { ...base, membershipId: "m2", name: "Test Ana", vipNumber: "V2", holders: [{ name: "Test Ana", born: null }], problem: "Card expired on Nov 20, 2026" },
    ],
  },
};

it("asks for the ID first, adds up the fee, and turns a bad card into a refusal", async () => {
  const user = userEvent.setup();
  const sent: unknown[] = [];
  renderWithApi(<VipWorkPanel area="entrance" />, "dev-admin", (url, init) => {
    if (url.pathname !== "/api/v1/vip/entrance") return undefined;
    if (init?.method !== "POST") return json(view);
    sent.push(JSON.parse(String(init.body)));
    return json({ message: "Visit recorded.", slip: "AFhomes entrance slip EN-1", ticket: { slip: "EN-1", date: "2026-12-29", time: "16:49", name: "Test Maria", vipNumber: "V1", level: "Gold", holders: 1, companions: 3, feeCentavos: 76_500 } });
  });

  await user.click(await screen.findByRole("button", { name: "Record Visit" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Record Visit" }));
  expect(dialog.queryByRole("button", { name: /Test Maria/ })).not.toBeInTheDocument();
  await user.type(dialog.getByRole("searchbox"), "Test");
  await user.click(dialog.getByRole("button", { name: /Test Maria/ }));
  const save = dialog.getByRole("button", { name: "Record Visit" });
  expect(save).toBeDisabled();

  const count = dialog.getByRole("textbox", { name: "Companions" });
  await user.click(dialog.getByRole("button", { name: "One more companion" }));
  await user.clear(count);
  await user.type(count, "3");
  expect(dialog.getByText("₱765.00", { selector: "[aria-live]" })).toBeInTheDocument();

  await user.click(dialog.getByRole("button", { name: "ID Matches" }));
  await user.click(save);
  await vi.waitFor(() => expect(sent[0]).toEqual({ action: "visit", id: null, values: { card: "m1", qr: "", idChecked: "true", holders: "1", companions: "3", departure: "", reEntry: "" } }));
  const slip = within(await dialog.findByRole("article", { name: "Entrance slip" }));
  expect(slip.getByText("EN-1")).toBeInTheDocument();
  expect(slip.getByText("3 companions × ₱255.00")).toBeInTheDocument();

  await user.click(dialog.getByRole("button", { name: "Next Guest" }));
  await user.type(dialog.getByRole("searchbox"), "Test");
  await user.click(dialog.getByRole("button", { name: /Test Ana/ }));
  expect(dialog.queryByRole("button", { name: "Record Visit" })).not.toBeInTheDocument();
  await user.click(dialog.getByRole("button", { name: "Save Refusal" }));
  await vi.waitFor(() => expect(sent[1]).toEqual({ action: "refuse", id: null, values: { card: "m2", qr: "", who: "Test Ana", reason: "Card Expired" } }));
}, 60_000);
