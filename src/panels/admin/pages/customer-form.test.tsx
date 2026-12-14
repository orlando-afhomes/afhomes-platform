import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import { CustomerFormPage } from "./customer-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

afterEach(cleanup);

function renderCorrection(hasContract: boolean) {
  return renderWithApi(<CustomerFormPage customerId="customer-1" />, "dev-super-admin", (url) => {
    switch (url.pathname) {
      case "/api/v1/customers/customer-1":
        return json({ customer: { id: "customer-1", status: "approved", displayName: "Ana Santos", vipPlan: "G1", paymentSchemeId: "spot", contractClassification: "S" } });
      case "/api/v1/contracts":
        if (url.searchParams.get("customerId") !== "customer-1") return json({ items: [] });
        return json({ items: hasContract ? [{ id: "contract-1", status: "finalized", productCode: "G1", schemeLabel: "Spot Cash", classification: "N" }] : [] });
      case "/api/v1/products":
        return json({ items: [{ code: "G1", name: "Gold VIP", status: "active" }] });
      default:
        return undefined;
    }
  });
}

describe("Correct Data purchase fields", () => {
  it("opens on customer details and summarizes the contract without offering purchase edits", async () => {
    renderCorrection(true);

    expect(await screen.findByRole("link", { name: "Open Contract" })).toHaveAttribute("href", "/admin/sales/contracts/contract-1");
    expect(screen.getByRole("heading", { name: "Existing Contract" })).toBeVisible();
    expect(screen.getByRole("img", { name: "Gold VIP privilege card" })).toBeVisible();
    expect(screen.getByText("Spot Cash")).toBeVisible();
    expect(screen.getByText("Non-Standard (N)")).toBeVisible();
    expect(screen.getByLabelText(/first name/i)).toBeVisible();
    expect(screen.queryByText("More contract options")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /VIP card|payment plan|reservation/i })).not.toBeInTheDocument();
  });

  it("keeps the card choices available when there is no contract", async () => {
    renderCorrection(false);

    expect(await screen.findByRole("heading", { name: "Choose a VIP Card" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Open Contract" })).not.toBeInTheDocument();
  });
});
