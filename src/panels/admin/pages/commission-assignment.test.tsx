import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import Swal from "sweetalert2";
import { afterEach, expect, it, vi } from "vitest";
import type { CommissionRateDirectory, CommissionView } from "@/data/contracts/commission-repository";
import { json, renderWithApi } from "@/test/api-harness";
import { SellerCommissionDetails, SellerCommissionsPanel } from "./seller-commissions";

const directory: CommissionRateDirectory = {
  rates: [{ memberId: "seller", memberName: "Sample Seller", role: "DSC", product: "VIP", rateBp: 300 }],
  members: [{ id: "seller", name: "Sample Seller", designation: "SM", status: "active", eligibleProducts: ["VIP", "IGP"], clawbackAddendumSignedDate: null, contractStartDate: null }],
  periods: [{ id: "period-1", product: "VIP", designation: "OST", role: "DSC", rateBp: 1000, effectiveFrom: "2020-01-01", effectiveUntil: null, version: 1 }],
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); Swal.close(); });

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams("product=VIP&search=Sample"),
}));

const commission: CommissionView = {
  id: "commission-1", saleId: "sale", contractId: "contract", recipientMemberId: "former",
  recipientName: "Former Sample Referrer", recipientDesignation: "OST", customerName: "VIP buyer",
  basisCentavos: 100_000, percentBp: 300, amountCentavos: 3_000, product: "VIP", status: "released",
  approvedBy: "", approvedAt: "", payoutReleaseDate: null, holdReason: null, payout: null, history: [],
};
const records: CommissionView[] = [
  commission,
  { ...commission, id: "commission-2", product: "IGP", customerName: "IGP buyer" },
  { ...commission, id: "commission-3", recipientMemberId: "other", recipientName: "Other Sample Seller", customerName: "Other buyer" },
];

function directoryApi(url: URL) {
  if (url.pathname === "/api/v1/commissions/rates") return json(directory);
  if (url.pathname === "/api/v1/commissions") return json({ items: records });
  if (url.pathname === "/api/v1/commissions/payout-lists") return json({ items: [] });
}

it("combines eligible people and commission recipients into one list for the selected product", async () => {
  renderWithApi(<SellerCommissionsPanel />, "dev-super-admin", directoryApi);
  const table = within(await screen.findByRole("table", { name: "Seller Commissions" }));
  const seller = await table.findByRole("row", { name: "Open commission details for Sample Seller" });
  expect(within(seller).getByText("3%")).toBeInTheDocument();
  expect(within(seller).getByText("0")).toBeInTheDocument();
  const former = table.getByRole("row", { name: "Open commission details for Former Sample Referrer" });
  expect(within(former).getByText("1")).toBeInTheDocument();
  fireEvent.keyDown(former, { key: "Enter" });
  expect(push).toHaveBeenCalledWith("/admin/commissions/sellers/former?product=VIP&search=Sample");
});

it("leaves out the two rate columns for people who may not see the rates", async () => {
  renderWithApi(<SellerCommissionsPanel />, "dev-finance", directoryApi);
  const table = within(await screen.findByRole("table", { name: "Seller Commissions" }));
  expect(table.getByText("Position")).toBeInTheDocument();
  expect(table.queryByText("Today’s DSC")).toBeNull();
  expect(table.queryByText("Today’s DRI")).toBeNull();
});

it("shows only the selected person's records for the selected product and restores the list filters", async () => {
  renderWithApi(<SellerCommissionDetails sellerId="former" />, "dev-super-admin", directoryApi);
  expect(await screen.findByRole("heading", { name: "Former Sample Referrer" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Back to Seller Commissions" })).toHaveAttribute("href", "/admin/commissions?tab=commissions&product=VIP&search=Sample");
  const table = within(await screen.findByRole("table", { name: "Commission Records" }));
  expect(table.getByText("VIP buyer")).toBeInTheDocument();
  expect(table.getByText("3% recorded")).toBeInTheDocument();
  expect(table.queryByText("Other buyer")).not.toBeInTheDocument();
  expect(table.queryByText("IGP buyer")).not.toBeInTheDocument();
});

it("edits a released commission row's recorded rate from the Actions menu and logs the reason", async () => {
  const user = userEvent.setup();
  const changes: unknown[] = [];
  let adjusted = false;
  renderWithApi(<SellerCommissionDetails sellerId="former" />, "dev-super-admin", (url, init) => {
    if (url.pathname === "/api/v1/commissions/commission-1/adjust" && init?.method === "POST") {
      changes.push(JSON.parse(String(init.body)));
      adjusted = true;
      return json({ commission: { ...commission, percentBp: 800, amountCentavos: 8_000 } });
    }
    if (url.pathname === "/api/v1/commissions") {
      return json({ items: adjusted ? [{ ...commission, percentBp: 800, amountCentavos: 8_000 }, ...records.slice(1)] : records });
    }
    return directoryApi(url);
  });

  const table = within(await screen.findByRole("table", { name: "Commission Records" }));
  expect(table.getByText("3% recorded")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Actions for commission for VIP buyer" }));
  await user.click(await screen.findByRole("menuitem", { name: "Edit Rate" }));
  const form = within(await screen.findByRole("dialog", { name: "Edit Rate" }));
  expect(form.getByLabelText(/rate/i)).toHaveValue("3");
  expect(form.getByLabelText(/reason/i)).toHaveAttribute("placeholder", "Corrected rate per management approval");
  fireEvent.change(form.getByLabelText(/rate/i), { target: { value: "8" } });
  fireEvent.change(form.getByLabelText(/reason/i), { target: { value: "Correct sales rate" } });
  fireEvent.click(form.getByRole("button", { name: "Save Rate" }));

  await waitFor(() => expect(changes).toEqual([{ percentBp: 800, reason: "Correct sales rate" }]));
  expect(await screen.findByText("8% recorded")).toBeInTheDocument();
});

it("does not offer Edit Rate on a commission already on an approved payout list", async () => {
  const user = userEvent.setup();
  const approved = { ...commission, status: "approved" as const, approvedAt: "2026-12-17T01:00:00.000Z" };
  renderWithApi(<SellerCommissionDetails sellerId="former" />, "dev-super-admin", (url) => {
    if (url.pathname === "/api/v1/commissions") return json({ items: [approved, ...records.slice(1)] });
    return directoryApi(url);
  });

  await user.click(await screen.findByRole("button", { name: "Actions for commission for VIP buyer" }));
  expect(await screen.findByRole("menuitem", { name: "Cancel Commission" })).toBeVisible();
  expect(screen.queryByRole("menuitem", { name: "Edit Rate" })).not.toBeInTheDocument();
});

it("does not offer Edit Rate on a held commission approved by approver even without an approval date", async () => {
  const user = userEvent.setup();
  const held = { ...commission, status: "on_hold" as const, holdReason: "Review hold", approvedBy: "approver", approvedAt: "" };
  renderWithApi(<SellerCommissionDetails sellerId="former" />, "dev-super-admin", (url) => {
    if (url.pathname === "/api/v1/commissions") return json({ items: [held, ...records.slice(1)] });
    return directoryApi(url);
  });

  await user.click(await screen.findByRole("button", { name: "Actions for commission for VIP buyer" }));
  expect(screen.queryByRole("menuitem", { name: "Edit Rate" })).not.toBeInTheDocument();
});

it("removes a seller override after confirmation so the seller follows the schedule", async () => {
  const removed: unknown[] = [];
  let isRemoved = false;
  renderWithApi(<SellerCommissionDetails sellerId="seller" />, "dev-super-admin", (url, init) => {
    if (url.pathname === "/api/v1/commissions/rates") return json(isRemoved ? { ...directory, rates: [] } : directory);
    if (url.pathname === "/api/v1/commissions/rates/remove" && init?.method === "POST") {
      removed.push(JSON.parse(String(init.body)));
      isRemoved = true;
      return json({ ok: true }, 201);
    }
    return directoryApi(url);
  });

  const trigger = await screen.findByRole("button", { name: "Manage Overrides" });
  expect(screen.queryByRole("button", { name: /Actions for .* override/ })).not.toBeInTheDocument();
  fireEvent.click(trigger);
  const form = within(await screen.findByRole("dialog", { name: "Manage Overrides" }));
  expect(form.getByDisplayValue("DSC (Closing Seller) · 3% override")).toBeInTheDocument();
  expect(form.getByRole("button", { name: "Save Changes" })).toBeInTheDocument();
  fireEvent.click(form.getByRole("button", { name: "Remove Override" }));
  const alert = await screen.findByRole("alertdialog", { name: "Remove seller override?" });
  expect(within(alert).getByText(/will follow the Commission Rate Schedule/i)).toBeInTheDocument();
  fireEvent.click(within(alert).getByRole("button", { name: "Remove Override" }));
  await waitFor(() => expect(removed).toHaveLength(1));
  expect(removed[0]).toEqual({ memberId: "seller", product: "VIP", role: "DSC" });
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  fireEvent.click(trigger);
  const updatedForm = within(await screen.findByRole("dialog", { name: "Manage Overrides" }));
  expect(await updatedForm.findByDisplayValue("DSC (Closing Seller) · No override")).toBeInTheDocument();
  expect(updatedForm.getByRole("button", { name: "Add Override" })).toBeInTheDocument();
});
