import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MemberReceipt } from "@/modules/customer-portal/types";
import { json, renderWithApi } from "@/test/api-harness";
import { MemberReceiptsPanel } from "./member-receipts";

const base: MemberReceipt = {
  id: "waiting", membershipId: "membership", customerName: "Sample Member", vipNumber: "SAMPLE", venueId: "venue", venueName: "Hot Spring Resort", date: "2026-12-01",
  // 1 AM on December 3 in the Philippines.
  grossCentavos: 123_450, receiptNumber: "OR 20177", sentAt: "2026-12-02T17:00:00Z", status: "sent", declineReason: null, photoUrl: null, numberUsed: false, similarBill: null,
};
const receipts: MemberReceipt[] = [
  { ...base, photoUrl: "/api/v1/stay-points/receipts/waiting/photo", similarBill: { number: "OR-9", grossCentavos: 123_450, otherCard: false } },
  { ...base, id: "used", receiptNumber: "OR 5", numberUsed: true },
  { ...base, id: "refused", receiptNumber: "OR 6", status: "declined", declineReason: "not_found" },
];

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function open(identity = "dev-super-admin") {
  const bodies: unknown[] = [];
  renderWithApi(<MemberReceiptsPanel />, identity, (url, init) => {
    if (url.pathname === "/api/v1/stay-points/receipts") return json({ items: receipts });
    if (url.pathname === "/api/v1/stay-points/venues") return json({ items: [{ id: "venue", name: "Hot Spring Resort", type: "accommodation" }] });
    if (url.pathname === "/api/v1/stay-points/act") { bodies.push(JSON.parse(String(init?.body))); return json({ item: {} }); }
  });
  return bodies;
}
const openMenu = async (number: string) => fireEvent.click(await screen.findByRole("button", { name: `Actions for receipt ${number}` }));

describe("MemberReceiptsPanel", () => {
  it("lists the receipts of all members with their state and warnings", async () => {
    open();
    const row = within(await screen.findByRole("row", { name: "Open receipt OR 20177 of Sample Member" }));
    for (const text of ["SAMPLE", "Hot Spring Resort", "Waiting", "Similar bill", "Sent Dec 3, 2026"]) expect(row.getByText(text)).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: "Open receipt OR 5 of Sample Member" })).getByText("Number already used")).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: "Open receipt OR 6 of Sample Member" })).getByText("Declined")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Actions for receipt OR 6" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /Find a cardholder/ })).not.toBeInTheDocument();
  });

  it("saves a receipt as a bill, filled in and tied to the receipt", async () => {
    const user = userEvent.setup();
    const bodies = open();
    await openMenu("OR 20177");
    await user.click(await screen.findByRole("menuitem", { name: "Save Bill" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Save as Bill" }));
    expect(dialog.getByLabelText(/Official receipt number/i)).toHaveValue("OR 20177");
    expect(dialog.getByLabelText(/Official receipt number/i)).toBeDisabled();
    expect(dialog.queryByRole("region", { name: "Price guide" })).not.toBeInTheDocument();
    await waitFor(() => expect(dialog.getByRole("combobox", { name: /AFhomes Direct Operation/i })).toHaveValue("Hot Spring Resort"));
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(bodies).toEqual([{
      action: "enter", membershipId: "membership", venueId: "venue", date: "2026-12-01", grossCentavos: 123_450, excludedCentavos: 0, holder: "primary",
      receiptId: "waiting", description: "Receipt sent by the member in the app.",
    }]));
  });

  it("does not save a number that is already used, and says why", async () => {
    open();
    fireEvent.click(await screen.findByRole("row", { name: "Open receipt OR 5 of Sample Member" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Receipt OR 5" }));
    expect(sheet.getByText(/already on a bill or payment/)).toBeInTheDocument();
    expect(sheet.getByRole("button", { name: /Save Bill/ })).toBeDisabled();
  });

  it("shows the member's photo next to the numbers, also while the bill is written", async () => {
    open();
    fireEvent.click(await screen.findByRole("row", { name: "Open receipt OR 20177 of Sample Member" }));
    const sheet = within(await screen.findByRole("dialog", { name: "Receipt OR 20177" }));
    expect(sheet.getByRole("button", { name: "View Receipt OR 20177 full size" }).querySelector("img")).toHaveAttribute("src", "/api/v1/stay-points/receipts/waiting/photo");
    fireEvent.click(sheet.getByRole("button", { name: "Save Bill" }));
    expect(within(await screen.findByRole("dialog", { name: "Save as Bill" })).getByRole("button", { name: "View Receipt OR 20177 full size" })).toBeInTheDocument();
  });

  it("says when no photo was sent", async () => {
    open();
    fireEvent.click(await screen.findByRole("row", { name: "Open receipt OR 5 of Sample Member" }));
    expect(within(await screen.findByRole("dialog", { name: "Receipt OR 5" })).getByText("None sent")).toBeInTheDocument();
  });

  it("declines with one of the three reasons", async () => {
    const user = userEvent.setup();
    const bodies = open();
    await openMenu("OR 20177");
    await user.click(await screen.findByRole("menuitem", { name: "Decline Receipt" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Decline Receipt" }));
    expect(dialog.getByText("The member sees this reason in the app.")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Decline Receipt" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Choose a reason.");
    await user.click(dialog.getByRole("combobox", { name: /Reason/ }));
    expect((await screen.findAllByRole("option")).map((item) => item.textContent)).toEqual(["Receipt not found", "Already recorded", "Does not count toward points"]);
    await user.click(screen.getByRole("option", { name: "Does not count toward points" }));
    await user.click(dialog.getByRole("button", { name: "Decline Receipt" }));
    await waitFor(() => expect(bodies).toEqual([{ action: "decline-receipt", receiptId: "waiting", reason: "not_eligible" }]));
  });

  it("offers a Clerk only the save", async () => {
    open("dev-clerk");
    await openMenu("OR 20177");
    expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim())).toEqual(["Save Bill"]);
  });
});
