import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { measureItems, ReconciliationPanel } from "./pages/reconciliation-page";
import { json, renderWithApi } from "@/test/api-harness";

const totals = {
  items: [
    { measure: "verified_receipts", totalCentavos: 0, records: [] },
    { measure: "sales_value", totalCentavos: 0, records: [] },
    { measure: "commissions_payable", totalCentavos: 0, records: [] },
    { measure: "commissions_paid", totalCentavos: 0, records: [] },
  ],
};

function reconciliationRoutes() {
  return async (url: URL) => {
    if (url.pathname === "/api/v1/reconciliation/totals") return json(totals);
    if (url.pathname === "/api/v1/reconciliation/entries") return json({ items: [] });
    if (url.pathname === "/api/v1/reconciliation/switch") {
      return json({ month: "2024-03", closed: false, signOff: null, unexplained: ["The month is not closed."], ready: false, checkedMeasures: 0, checkedLeaders: 0 });
    }
    return undefined;
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("reconciliation page", () => {
  it("shows the four live measures and the switch gate through the API", async () => {
    renderWithApi(<ReconciliationPanel />, "dev-admin", reconciliationRoutes());
    expect(await screen.findByText("Verified receipts (net)")).toBeInTheDocument();
    for (const label of ["Confirmed sales value (net)", "Commissions payable (approved, unpaid)", "Commissions paid"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(await screen.findByText("Close the month first.")).toBeInTheDocument();
  }, 30_000);

  it("uses the details wording for the recording action, with and without a prior entry", () => {
    const total = { measure: "verified_receipts" as const, totalCentavos: 0, records: [] };
    const entry = { id: "e1", period: "2026-12", measure: "verified_receipts" as const, workbookCentavos: 0, liveCentavos: 0, differenceCentavos: 0, decision: "signed_off" as const, reason: null, actorId: "dev-admin", recordedAt: "2026-12-01T00:00:00Z" };
    const noop = () => {};
    expect(measureItems({ total, entry: undefined, status: "unchecked" }, noop)[0].label).toBe("Enter Total");
    expect(measureItems({ total, entry, status: "matches" }, noop)[0].label).toBe("Record Again");
  });

  it("opens the same recording form from a measure's row and sheet", async () => {
    const user = userEvent.setup();
    renderWithApi(<ReconciliationPanel />, "dev-admin", reconciliationRoutes());
    const measure = "Verified receipts (net)";
    const label = "Enter Total";
    // Wait for the row itself: its action wording depends on the recorded entry.
    const row = await screen.findByRole("row", { name: `Open ${measure}` });
    await within(row).findByText("Not checked yet");
    await user.click(within(row).getByRole("button", { name: `Actions for ${measure}` }));
    await user.click(await screen.findByRole("menuitem", { name: label }));
    const form = within(await screen.findByRole("dialog", { name: measure }));
    expect(form.getByLabelText(/Company Spreadsheet Total/)).toBeVisible();
    await user.click(form.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument());
    await user.click(screen.getByRole("row", { name: `Open ${measure}` }));
    await user.click(within(await screen.findByRole("dialog", { name: measure })).getByRole("button", { name: label }));
    expect(await screen.findByLabelText(/Company Spreadsheet Total/)).toBeVisible();
  });

  it("restricts the comparison for an identity without reconciliation.manage", async () => {
    renderWithApi(<ReconciliationPanel />, "dev-ost-a1");
    expect(await screen.findByText(/Maintenance of the comparison is limited|Access Restricted/i)).toBeInTheDocument();
  }, 30_000);
});
