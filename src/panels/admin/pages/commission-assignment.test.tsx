import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { CommissionRateDirectory } from "@/data/contracts/commission-repository";
import { json, renderWithApi } from "@/test/api-harness";
import { CommissionRatesPanel } from "./commission-assignment";

const directory: CommissionRateDirectory = {
  rates: [{ memberId: "seller", memberName: "Sample Seller", role: "DSC", product: "VIP", rateBp: 300, standardRateBp: null }],
  members: [{ id: "seller", name: "Sample Seller", designation: "SM", clawbackAddendumSignedDate: null, contractStartDate: null }],
  positionRates: [],
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("offers Edit Rate from the row menu and detail footer", async () => {
  renderWithApi(<CommissionRatesPanel editing={false} onEditingChange={() => undefined} />, "dev-super-admin", (url) => {
    if (url.pathname === "/api/v1/commissions/rates") return json(directory);
  });

  fireEvent.click(await screen.findByRole("button", { name: "Actions for Sample Seller" }));
  expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim())).toEqual(["Edit Rate"]);
  fireEvent.keyDown(document, { key: "Escape" });

  fireEvent.click(screen.getByRole("row", { name: "Open rate for Sample Seller" }));
  const sheet = within(await screen.findByRole("dialog", { name: "Sample Seller" }));
  expect(sheet.getByRole("button", { name: "Edit Rate" })).toBeInTheDocument();
});
