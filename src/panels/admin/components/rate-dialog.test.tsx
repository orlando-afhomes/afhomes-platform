import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AllowanceOverrideRow, AllowanceRatesView } from "@/data/contracts/allowance-rates";
import { json, renderWithApi } from "@/test/api-harness";
import { RateDialog, type RateTarget } from "./rate-dialog";

const path = "/api/v1/commissions/allowance-rates";
const memberId = "a".repeat(32);
const scheduled: AllowanceOverrideRow = {
  memberId, memberName: "Sofia Cruz", position: "SSM", startMonth: "2027-08", version: 3,
  ba: 0, pa: null, pbRateBp: null, status: "scheduled", canEdit: true, canDelete: true,
};
const view: AllowanceRatesView = {
  currentMonth: "2027-05", positions: [], overrides: [scheduled],
  leaders: [{ memberId, name: "Sofia Cruz", position: "SSM" }],
};

function renderForm(target: RateTarget, posted: unknown[], initialMonth?: string) {
  renderWithApi(<RateDialog target={target} view={view} initialMonth={initialMonth} onClose={() => {}} />, "dev-admin", (url, init) => {
    if (url.pathname !== path) return;
    posted.push(JSON.parse(String(init?.body)));
    return json({ ok: true });
  });
}

afterEach(cleanup);

describe("Leader override form", () => {
  it("keeps a saved zero and warns when a scheduled override moves into this month", async () => {
    const user = userEvent.setup();
    const posted: unknown[] = [];
    renderForm({ kind: "override", action: "edit", row: scheduled }, posted);
    const dialog = await screen.findByRole("dialog", { name: "Edit Override" });
    expect(within(dialog).getByLabelText(/BA Amount/i)).toHaveValue("0");
    expect(within(dialog).queryByText(/including May 2027/)).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/start month/i), { target: { value: "2027-05" } });
    expect(within(dialog).getByText(/including May 2027/)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/^Reason/i), { target: { value: "Approved" } });
    await user.click(within(dialog).getByRole("button", { name: "Edit Override" }));
    await waitFor(() => expect(posted).toMatchObject([{ action: "edit", ba: 0, pa: null, newStartMonth: "2027-05" }]));
  });

  it("edits the saved override when the leader and month already have one", async () => {
    const user = userEvent.setup();
    const posted: unknown[] = [];
    renderForm({ kind: "override", action: "add" }, posted, "2027-08");
    await user.click(await screen.findByRole("combobox", { name: /leader/i }));
    await user.click(await screen.findByRole("option", { name: "Sofia Cruz (SSM)" }));
    const dialog = screen.getByRole("dialog", { name: "Edit Override" });
    expect(within(dialog).getByLabelText(/BA Amount/i)).toHaveValue("0");
    fireEvent.change(within(dialog).getByLabelText(/start month/i), { target: { value: "2027-09" } });
    expect(screen.getByRole("dialog", { name: "Add Override" })).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/BA Amount/i)).toHaveValue("");
    fireEvent.change(within(dialog).getByLabelText(/start month/i), { target: { value: "2027-08" } });
    fireEvent.change(within(dialog).getByLabelText(/BA Amount/i), { target: { value: "100" } });
    fireEvent.change(within(dialog).getByLabelText(/^Reason/i), { target: { value: "Approved" } });
    await user.click(within(dialog).getByRole("button", { name: "Edit Override" }));
    await waitFor(() => expect(posted).toEqual([{
      action: "edit", kind: "override", memberId, startMonth: "2027-08", version: 3, ba: 10_000, pa: null, pbRateBp: null, reason: "Approved",
    }]));
  });
});
