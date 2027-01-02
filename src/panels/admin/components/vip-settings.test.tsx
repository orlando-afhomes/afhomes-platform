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
  enabled: true, forms: [], rows: [],
  settings: {
    today: "2026-12-29",
    rooms: [{ name: "Deluxe", priceCentavos: 50_000, from: "2026-12-01", units: 2 }, { name: "Deluxe", priceCentavos: 60_000, from: "2027-01-15", units: 2 }],
    holidays: [], cancelDays: 3, fees: [{ weekdayCentavos: 20_000, weekendCentavos: 30_000, from: "2026-12-29" }],
    counters: [], officers: [], limits: { visitsPerMonth: 12, companionsPerVisit: 10, minutesBetween: 15, repeatsSameCashier: 8 }, posDateFormat: "YYYY-MM-DD",
  },
};

it("opens one setting at a time, shows the coming price, and sends a price change", async () => {
  const user = userEvent.setup();
  const sent: unknown[] = [];
  renderWithApi(<VipWorkPanel area="settings" />, "dev-admin", (url, init) => {
    if (url.pathname !== "/api/v1/vip/settings") return undefined;
    if (init?.method !== "POST") return json(view);
    sent.push(JSON.parse(String(init.body)));
    return json({ message: "Saved." });
  });

  await user.click(await screen.findByRole("button", { name: /Room Prices/ }));
  expect(screen.queryByText("Entrance Fees")).not.toBeInTheDocument();
  expect(screen.getByText("2 rooms · ₱600.00 starting Jan 15, 2027")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Edit Deluxe" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Deluxe Price" }));
  const price = dialog.getByRole("textbox", { name: /Price Per Night/ });
  await user.clear(price);
  await user.type(price, "550");
  await user.click(dialog.getByRole("button", { name: "Save" }));
  await vi.waitFor(() => expect(sent[0]).toEqual({ action: "room", id: null, values: { name: "Deluxe", units: "2", price: "550", from: "2026-12-29" } }));
}, 60_000);

it("marks the counter that may take Stay Points", async () => {
  const user = userEvent.setup();
  const sent: unknown[] = [];
  const settings = { ...view.settings!, counters: [{ name: "Hotel Desk", hasOfficer: true }, { name: "Resort Desk", hasOfficer: false, hotelDesk: true }] };
  renderWithApi(<VipWorkPanel area="settings" />, "dev-admin", (url, init) => {
    if (url.pathname !== "/api/v1/vip/settings") return undefined;
    if (init?.method !== "POST") return json({ ...view, settings });
    sent.push(JSON.parse(String(init.body)));
    return json({ message: "Saved." });
  });

  await user.click(await screen.findByRole("button", { name: /Counters/ }));
  expect(screen.getByText("No VIP Officer · Takes Stay Points")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Edit Hotel Desk" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Edit Counter" }));
  await user.click(dialog.getByRole("checkbox", { name: /may take stay points for rooms/i }));
  await user.click(dialog.getByRole("button", { name: "Save" }));
  await vi.waitFor(() => expect(sent[0]).toEqual({ action: "counter", id: null, values: { previous: "Hotel Desk", name: "Hotel Desk", hasOfficer: "true", hotelDesk: "true" } }));
}, 60_000);
