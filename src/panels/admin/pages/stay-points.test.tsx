import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { MembershipPoints } from "@/data/contracts/stay-points";
import { json, renderWithApi } from "@/test/api-harness";
import { ResortBillsPanel, StayPointsMembershipPicker, StayPointsMembershipProvider, WaiversPanel } from "./stay-points";

const member: MembershipPoints = {
  membershipId: "member", customerName: "Sample Member", productCode: "B1", cardId: "SAMPLE", status: "active",
  financialHold: false, refunds: [], ledger: null,
  spends: [
    { id: "pending", membershipId: "member", date: "2026-01-01", amountCentavos: 25_000, description: "Bill", status: "submitted", verificationRef: "OR-1" },
    { id: "verified", membershipId: "member", date: "2026-01-02", amountCentavos: 25_000, description: "Bill", status: "verified", verificationRef: "OR-2" },
  ],
  waivers: [{ id: "request", membershipId: "member", tranche: 1, date: "2026-01-03", ground: "Other extraordinary circumstances", supportingReference: "Reference", requestedBy: "staff" }],
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

async function openMember() {
  const user = userEvent.setup();
  renderWithApi(<StayPointsMembershipProvider><StayPointsMembershipPicker /><ResortBillsPanel /><WaiversPanel /></StayPointsMembershipProvider>, "dev-super-admin", (url) => {
    if (url.pathname === "/api/v1/stay-points") return json({ items: [member] });
  });
  await user.click(await screen.findByRole("combobox", { name: /Find a cardholder/i }));
  await user.click(await screen.findByRole("option", { name: /Sample Member/ }));
  return user;
}

it.each([["OR-1", "Approve Bill"], ["OR-2", "Record Refund"]])("shows matching actions for %s", async (receipt, label) => {
  const user = await openMember();
  fireEvent.click(await screen.findByRole("button", { name: `Actions for resort bill ${receipt}` }));
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim())).toEqual([label]);
  await user.keyboard("{Escape}");

  fireEvent.click(screen.getByRole("row", { name: `Open resort bill ${receipt}` }));
  const sheet = within(await screen.findByRole("dialog", { name: receipt }));
  expect(sheet.getByRole("button", { name: label })).toBeInTheDocument();
});

it("keeps both pending exception decisions available and in order", async () => {
  const user = await openMember();
  fireEvent.click(await screen.findByRole("button", { name: "Actions for exception request for year 1" }));
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim())).toEqual(["Approve Exception", "Decline Exception"]);
  await user.keyboard("{Escape}");

  fireEvent.click(screen.getByRole("row", { name: "Open exception request for year 1" }));
  const sheet = within(await screen.findByRole("dialog", { name: "Exception Request · Year 1" }));
  const approve = sheet.getByRole("button", { name: "Approve Exception" });
  const decline = sheet.getByRole("button", { name: "Decline Exception" });
  expect(approve.compareDocumentPosition(decline) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
