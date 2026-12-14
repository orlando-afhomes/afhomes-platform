import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { VipProduct } from "@/modules/vip/types";
import { json, renderWithApi } from "@/test/api-harness";
import { VipProductsTab } from "./vip-products";

const product: VipProduct = {
  code: "B1", name: "Sample Product", tierLevelId: "bronze", tier: "Bronze", priceCentavos: 100_000,
  priceStatus: "contract_stated", priceNote: null, validityYears: 1, earningCycles: 1, vipDiscountPercent: 0,
  lifetimePoints: 0, pointsPerCycle: 0, weekdayPointsPerCycle: 0, weekendPointsPerCycle: 0,
  minSpendPerCycleCentavos: 0, supplementaryHolders: 0, status: "retired", approvalStatus: "draft",
  publiclyListed: false, configVersion: 1, effectiveDate: null, changes: [],
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it.each([
  ["draft", "retired", "Approve Product"],
  ["approved", "retired", "Make Available"],
  ["approved", "active", "Make Unavailable"],
] as const)("matches row and detail actions for a %s, %s product", async (approvalStatus, status, action) => {
  renderWithApi(<VipProductsTab creating={false} onCloseCreate={() => undefined} />, "dev-super-admin", (url) => {
    if (url.pathname === "/api/v1/products") return json({ items: [{ ...product, approvalStatus, status }] });
  });

  fireEvent.click(await screen.findByRole("button", { name: "Actions for Sample Product" }));
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim())).toEqual(["Edit Product", action, "Delete Product"]);
  fireEvent.keyDown(document, { key: "Escape" });

  fireEvent.click(screen.getByRole("row", { name: "Open Sample Product" }));
  const sheet = within(await screen.findByRole("dialog", { name: "Sample Product" }));
  expect(sheet.getByRole("button", { name: "Edit Product" })).toBeInTheDocument();
  expect(sheet.getByRole("button", { name: action })).toBeInTheDocument();
  fireEvent.click(sheet.getByRole("button", { name: "More actions" }));
  expect(await screen.findByRole("menuitem", { name: "Delete Product" })).toBeInTheDocument();
});
