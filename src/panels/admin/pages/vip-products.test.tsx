import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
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
].flatMap((row) => [[...row, true], [...row, false]]) as unknown as ReadonlyArray<readonly ["draft" | "approved", "retired" | "active", string, boolean]>)("matches row and detail actions for a %s, %s product with permanent delete %s", async (approvalStatus, status, action, deleteOn) => {
  let settingsRequested = false;
  renderWithApi(<VipProductsTab creating={false} onCloseCreate={() => undefined} />, "dev-super-admin", (url) => {
    if (url.pathname === "/api/v1/data-cleanup/settings") { settingsRequested = true; return json({ testingMode: deleteOn, updatedAt: null }); }
    if (url.pathname === "/api/v1/products") return json({ items: [{ ...product, approvalStatus, status }] });
  });

  fireEvent.click(await screen.findByRole("button", { name: "Actions for Sample Product" }));
  await waitFor(() => expect(settingsRequested).toBe(true));
  if (deleteOn) await screen.findByRole("menuitem", { name: /^Delete Product/ });
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim())).toEqual([
    // An approval sits in the Review group, ahead of the others.
    ...(action === "Approve Product" ? [action, "Edit Product"] : ["Edit Product", action]),
    ...(deleteOn ? ["Delete ProductErases linked records too"] : []),
  ]);
  fireEvent.keyDown(document, { key: "Escape" });

  fireEvent.click(screen.getByRole("row", { name: "Open Sample Product" }));
  const sheet = within(await screen.findByRole("dialog", { name: "Sample Product" }));
  expect(sheet.getByRole("button", { name: "Edit Product" })).toBeInTheDocument();
  expect(sheet.getByRole("button", { name: action })).toBeInTheDocument();
  if (deleteOn) {
    fireEvent.click(sheet.getByRole("button", { name: "More actions" }));
    expect(await screen.findByRole("menuitem", { name: "Delete Product" })).toBeInTheDocument();
  } else {
    expect(sheet.queryByRole("button", { name: "More actions" })).toBeNull();
  }
});
