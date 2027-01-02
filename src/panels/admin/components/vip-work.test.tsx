import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { VipView } from "@/data/contracts/vip-work";
import { json, renderWithApi } from "@/test/api-harness";
import { VipWorkPanel } from "./vip-work";

const scanned = vi.hoisted(() => ({ code: "" }));
// The camera is tested with its own dialog; here it reads the code at once.
vi.mock("./scan-dialog", () => ({
  CardScanDialog: ({ onScan, onClose, accepts }: { onScan: (code: string) => void; onClose: () => void; accepts: (code: string) => unknown }) =>
    <button type="button" onClick={() => { if (accepts(scanned.code)) onScan(scanned.code); onClose(); }}>Hold QR</button>,
}));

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

it("fills in the card from a scan, and tells staff when the card cannot be used", async () => {
  const user = userEvent.setup();
  const sent: { action: string; values: Record<string, string> }[] = [];
  const slip: VipView = { enabled: true, rows: [], forms: [{ key: "slip", label: "New Slip", fields: [
    { name: "card", label: "Card", type: "select", required: true, scan: true, options: [{ value: "m1", label: "Ana Reyes" }] },
    { name: "idChecked", label: "I checked the member's photo ID.", type: "checkbox", required: true },
  ] }] };
  renderWithApi(<VipWorkPanel area="counter" />, "dev-admin", (url, init) => {
    if (!url.pathname.startsWith("/api/v1/vip/")) return undefined;
    if (init?.method !== "POST") return json(slip);
    const body = JSON.parse(String(init.body));
    sent.push(body);
    return json({ message: "Done.", ...(body.action === "scan" ? { card: body.values.qr === "AFPTS-1" ? "m1" : "m2" } : {}) });
  });

  await user.click(await screen.findByRole("button", { name: "New Slip" }));
  const scan = async (code: string) => {
    scanned.code = code;
    await user.click(screen.getByRole("button", { name: "Scan Card" }));
    await user.click(await screen.findByRole("button", { name: "Hold QR" }));
  };
  await scan("https://example.com");
  expect(sent).toEqual([]);
  await scan("AFPTS-2");
  expect(await screen.findByText("This card cannot be used here now.")).toBeInTheDocument();
  await scan("AFPTS-1");
  await vi.waitFor(() => expect(sent.at(-1)).toEqual({ action: "scan", id: null, values: { qr: "AFPTS-1" } }));
  await vi.waitFor(() => expect(screen.queryByText("This card cannot be used here now.")).not.toBeInTheDocument());
  await user.click(screen.getByRole("checkbox", { name: /photo id/i }));
  await user.click(within(screen.getByRole("dialog", { name: "New Slip" })).getByRole("button", { name: "New Slip" }));
  await vi.waitFor(() => expect(sent.at(-1)).toEqual({ action: "slip", id: null, values: { card: "m1", idChecked: "true" } }));
}, 60_000);
