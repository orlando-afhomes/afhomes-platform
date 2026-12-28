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
  forms: [{ key: "counter", label: "Add Counter", fields: [{ name: "name", label: "Counter", type: "text", required: true }, { name: "hasOfficer", label: "Has a VIP Officer", type: "checkbox" }] }],
  rows: [{
    id: "row-1", title: "Test Guest", kind: "Visit", date: "2026-12-27", status: "Entered", summary: "1 holder", details: [],
    actions: [{ key: "void", label: "Void Visit", danger: true, fields: [{ name: "reason", label: "Reason", type: "textarea", required: true }] }],
  }],
};

it("sends the values of a new form and of a row action", async () => {
  const user = userEvent.setup();
  const sent: unknown[] = [];
  renderWithApi(<VipWorkPanel area="entrance" />, "dev-admin", (url, init) => {
    if (url.pathname !== "/api/v1/vip/entrance") return undefined;
    if (init?.method !== "POST") return json(view);
    sent.push(JSON.parse(String(init.body)));
    return json({ message: "Saved." });
  });

  await user.click(await screen.findByRole("button", { name: "Add Counter" }));
  const form = within(await screen.findByRole("dialog", { name: "Add Counter" }));
  await user.type(form.getByRole("textbox", { name: /Counter/ }), "Spa");
  await user.click(form.getByRole("checkbox", { name: /vip officer/i }));
  await user.click(form.getByRole("button", { name: "Add Counter" }));
  await vi.waitFor(() => expect(sent).toEqual([{ action: "counter", id: null, values: { name: "Spa", hasOfficer: "true" } }]));

  await user.click(await screen.findByRole("row", { name: "Open Visit of Test Guest" }));
  await user.click(within(await screen.findByRole("dialog", { name: "Test Guest" })).getByRole("button", { name: "Void Visit" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Void Visit" }));
  await user.type(dialog.getByRole("textbox", { name: /Reason/ }), "Wrong card");
  await user.click(dialog.getByRole("button", { name: "Void Visit" }));
  await vi.waitFor(() => expect(sent[1]).toEqual({ action: "void", id: "row-1", values: { reason: "Wrong card" } }));
}, 60_000);
