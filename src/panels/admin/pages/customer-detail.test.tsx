import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import { CustomerDetailPage } from "./customer-detail";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/admin/customers/customer-1" }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const membership = { id: "membership-1", customerId: "customer-1", contractId: "contract-1", status: "active", cardId: "CARD-1", productCode: "G1", activationDate: "2026-12-10", history: [] };

function renderPage(identityId: string, memberships: () => Response, slips: (init?: RequestInit) => Response = () => json({ items: [], canAdd: false })) {
  renderWithApi(<CustomerDetailPage customerId="customer-1" />, identityId, (url, init) => {
    switch (url.pathname) {
      case "/api/v1/customers/customer-1":
        return json({ customer: { id: "customer-1", status: "approved", displayName: "Ana Santos", vipPlan: "G1", ownerMemberId: "mem-ost-a1" } });
      case "/api/v1/contracts":
        return json({ items: [{ id: "contract-1", customerId: "customer-1", status: "finalized", finalizedAt: "2026-12-07", productCode: "G1", schemeLabel: "Spot Cash", classification: "S", priceCentavos: 31_200_000, history: [], genealogy: [] }], total: 1 });
      case "/api/v1/customers/customer-1/payment-slips":
        return slips(init);
      case "/api/v1/memberships":
        return memberships();
      default:
        return undefined;
    }
  });
}
const calls = (path: string) => vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes(path)).length;

describe("payment slips on the Files tab", () => {
  const openFiles = async () => userEvent.setup().click(await screen.findByRole("tab", { name: /Files/ }));

  it("lets the seller add a slip of their own customer and shows it in the list", async () => {
    const items: unknown[] = [];
    renderPage("dev-ost-a1", () => json({ items: [] }), (init) => {
      if (init?.method !== "POST") return json({ items, canAdd: true });
      const file = (init.body as FormData).get("file") as File;
      items.push({ slipId: "slip-1", fileName: file.name, size: 3, contentType: "image/png", uploadedAt: "2027-01-01T02:00:00Z", url: "/api/v1/customers/customer-1/payment-slips/slip-1" });
      return json(items[0], 201);
    });
    await openFiles();
    const box = await screen.findByRole("region", { name: "Payment Slips" });
    expect(within(box).getByRole("button", { name: "Add Payment Slip" })).toBeDisabled();
    await userEvent.upload(within(box).getByLabelText("Payment slip", { selector: "input" }), new File(["png"], "gcash.png", { type: "image/png" }));
    await userEvent.click(within(box).getByRole("button", { name: "Add Payment Slip" }));
    expect(await within(box).findByText("Added Jan 1, 2027")).toBeVisible();
    expect(within(box).getByText("No image selected")).toBeVisible();
  });

  it("shows the server's reason when a slip is refused, and nothing to a person who may not see slips", async () => {
    renderPage("dev-ost-a1", () => json({ items: [] }), (init) => init?.method === "POST"
      ? json({ error: { code: "too_many_slips", message: "10 payment slips are already waiting." } }, 409) : json({ items: [], canAdd: true }));
    await openFiles();
    await userEvent.upload(await screen.findByLabelText("Payment slip", { selector: "input" }), new File(["png"], "gcash.png", { type: "image/png" }));
    await userEvent.click(screen.getByRole("button", { name: "Add Payment Slip" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("10 payment slips are already waiting.");
    cleanup();
    renderPage("dev-sm-a", () => json({ items: [] }));
    await openFiles();
    expect(await screen.findByRole("region", { name: "Customer Files" })).toBeVisible();
    expect(screen.queryByRole("region", { name: "Payment Slips" })).toBeNull();
  });
});

describe("membership on the customer page", () => {
  it("says the data is hidden, without asking for it, when the account cannot read memberships", async () => {
    const user = userEvent.setup();
    renderPage("dev-clerk", () => json({ error: { code: "forbidden", message: "No." } }, 403));
    const box = await screen.findByRole("region", { name: "VIP Membership" });
    expect(await within(box).findByText("This account cannot view membership and card details.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Open Membership" })).toBeNull();
    expect(screen.getByText("Membership Activated").parentElement).toHaveTextContent("Not Shown");
    await user.click(screen.getByRole("tab", { name: /Membership/ }));
    expect(await screen.findByText("Membership data is hidden")).toBeVisible();
    expect(screen.queryByText("Not on hold")).toBeNull();
    expect(calls("/memberships")).toBe(0);
  });

  it("shows the real status to an account that can read memberships, and never a false one when loading fails", async () => {
    renderPage("dev-admin", () => json({ items: [membership] }));
    expect(await within(await screen.findByRole("region", { name: "VIP Membership" })).findByText("CARD-1")).toBeVisible();
    expect(screen.getByText("Membership Activated").parentElement).toHaveTextContent("Done");
    cleanup();
    renderPage("dev-admin", () => json({ error: { code: "internal", message: "Down." } }, 500));
    expect(await screen.findByText(/Membership details could not be loaded/)).toBeVisible();
    expect(screen.queryByText("Not created yet.", { selector: "[aria-label='VIP Membership'] p" })).toBeNull();
  });
});
