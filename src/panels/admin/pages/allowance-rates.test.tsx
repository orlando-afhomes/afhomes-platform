import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AllowanceRatesView } from "@/data/contracts/allowance-rates";
import { json, renderWithApi } from "@/test/api-harness";
import { AllowanceRatesPanel } from "./allowance-rates";

const path = "/api/v1/commissions/allowance-rates";
const terms = { baTarget: 20_000_000, paTarget: 100_000_000, pbTarget: 200_000_000, ba: 1_500_000, pa: 1_500_000, pbRateBp: 100 };
const view: AllowanceRatesView = {
  currentMonth: "2027-05",
  leaders: [{ memberId: "a".repeat(32), name: "Sofia Cruz", position: "SSM" }],
  positions: [
    { position: "SM", startMonth: null, version: 0, terms, status: "expired", canEdit: false, canDelete: false },
    { position: "SM", startMonth: "2027-04", version: 2, terms, status: "active", canEdit: true, canDelete: true },
    { position: "SM", startMonth: "2027-08", version: 1, terms, status: "scheduled", canEdit: true, canDelete: true },
  ],
  overrides: [],
};

function renderPanel(posted: unknown[] = []) {
  renderWithApi(<AllowanceRatesPanel />, "dev-admin", (url, init) => {
    if (url.pathname !== path) return;
    if (init?.method === "POST") { posted.push(JSON.parse(String(init.body))); return json({ ok: true }); }
    return json(view);
  });
}

afterEach(cleanup);

describe("Allowance rates", () => {
  it("shows each period's range and keeps ended periods read-only", async () => {
    renderPanel();
    const table = await screen.findByRole("table", { name: "Position Rates" });
    expect(within(table).getByText("Jan 2027 to Mar 2027")).toBeInTheDocument();
    expect(within(table).getByText("Apr 2027 to Jul 2027")).toBeInTheDocument();
    expect(within(table).getByText("Aug 2027 onward")).toBeInTheDocument();
    expect(within(table).getAllByRole("button", { name: /actions for sm/i })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /override/i })).not.toBeInTheDocument();
  });

  it("warns before editing the active period and sends its version", async () => {
    const user = userEvent.setup();
    const posted: unknown[] = [];
    renderPanel(posted);
    await user.click(await screen.findByRole("button", { name: /actions for sm apr 2027/i }));
    await user.click(await screen.findByRole("menuitem", { name: "Edit Period" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit Period" });
    expect(within(dialog).getByText(/including May 2027/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/start month/i)).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText(/BA Amount/i), { target: { value: "16000" } });
    fireEvent.change(within(dialog).getByLabelText(/^Reason/i), { target: { value: "Approved" } });
    await user.click(within(dialog).getByRole("button", { name: "Edit Period" }));
    await waitFor(() => expect(posted).toEqual([{
      action: "edit", kind: "position", position: "SM", startMonth: "2027-04", version: 2, terms: { ...terms, ba: 1_600_000 }, reason: "Approved",
    }]));
  });

  it("closes the form when the rate changed meanwhile, so the next try reloads it", async () => {
    const user = userEvent.setup();
    renderWithApi(<AllowanceRatesPanel />, "dev-admin", (url, init) => {
      if (url.pathname !== path) return;
      if (init?.method === "POST") return json({ error: { code: "stale_allowance_rate", message: "This rate has changed. Reload and try again." } }, 409);
      return json(view);
    });
    await user.click(await screen.findByRole("button", { name: /actions for sm apr 2027/i }));
    await user.click(await screen.findByRole("menuitem", { name: "Edit Period" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit Period" });
    fireEvent.change(within(dialog).getByLabelText(/^Reason/i), { target: { value: "Approved" } });
    await user.click(within(dialog).getByRole("button", { name: "Edit Period" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit Period" })).not.toBeInTheDocument());
  });
});
