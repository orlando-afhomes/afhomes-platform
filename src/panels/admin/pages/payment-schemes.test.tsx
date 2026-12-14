import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { PaymentScheme } from "@/modules/vip/types";
import { json, renderWithApi } from "@/test/api-harness";
import { PaymentSchemesTab } from "./payment-schemes";

const plan: PaymentScheme = {
  id: "plan", label: "Sample Plan", historicalLabel: null, category: "cash", paymentCode: "C01",
  applicableTiers: ["B1"], reservationCentavos: null, installmentCount: null,
  installmentCentavosByTier: {}, priceCentavosByTier: {}, commercialStatus: "configured",
  source: "Test", availability: "available", configVersion: 1, effectiveDate: null, changes: [],
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("offers Edit Payment Plan from the row menu and detail footer", async () => {
  renderWithApi(<PaymentSchemesTab creating={false} onCloseCreate={() => undefined} />, "dev-super-admin", (url) => {
    if (url.pathname === "/api/v1/payment-schemes") return json({ items: [plan] });
  });

  fireEvent.click(await screen.findByRole("button", { name: "Actions for Sample Plan" }));
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim())).toEqual(["Edit Payment Plan"]);
  fireEvent.keyDown(document, { key: "Escape" });

  fireEvent.click(screen.getByRole("row", { name: "Open Sample Plan" }));
  const sheet = within(await screen.findByRole("dialog", { name: "Sample Plan" }));
  expect(sheet.getByRole("button", { name: "Edit Payment Plan" })).toBeInTheDocument();
});
