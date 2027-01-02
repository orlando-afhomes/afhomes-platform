import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AccreditationRecord } from "@/modules/accreditation/types";
import { json, renderWithApi } from "@/test/api-harness";
import { RenewDialog, renewalDateError } from "./renew-dialog";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("refuses the same dates as the server", () => {
  expect(renewalDateError("2026-12-20", "2026-12-01", "2027-01-02")).toBeUndefined();
  expect(renewalDateError("2026-12-20", "2026-11-30", "2027-01-02")).toMatch(/month the accreditation ends/);
  expect(renewalDateError("2026-12-20", "2027-01-03", "2027-01-02")).toMatch(/future/);
  expect(renewalDateError("2028-02-20", "2028-02-29", "2028-03-02")).toMatch(/February 29/);
  expect(renewalDateError("2026-12-20", "", "2027-01-02")).toMatch(/valid date/);
});

it("shows the new validity and sends the chosen date with the current number", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-02T04:00:00Z") });
  const sent: unknown[] = [];
  const onClose = vi.fn();
  renderWithApi(<RenewDialog record={{ id: "acc-1", aaNumber: "AAI-OLD", expiryDate: "2026-12-20" } as AccreditationRecord} memberName="Jose Seller" onClose={onClose} />, "dev-admin", (url, init) => {
    if (init?.method !== "POST") return undefined;
    sent.push([url.pathname, JSON.parse(String(init.body))]);
    return json({ accreditation: { id: "acc-1", aaNumber: "AAI-NEW", expiryDate: "2027-12-28" } });
  });
  const date = await screen.findByLabelText(/Renewal Date/);
  expect(date).toHaveValue("2027-01-02");
  fireEvent.change(date, { target: { value: "2026-11-30" } });
  fireEvent.click(screen.getByRole("button", { name: "Renew" }));
  expect(screen.getByText(/month the accreditation ends/)).toBeInTheDocument();
  expect(sent).toEqual([]);
  fireEvent.change(date, { target: { value: "2026-12-28" } });
  expect(screen.getByText(/Until December 28, 2027|Until Dec 28, 2027/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Renew" }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(sent).toEqual([[expect.stringContaining("/accreditations/acc-1"), expect.objectContaining({ expectedAaNumber: "AAI-OLD", renewalDate: "2026-12-28" })]]);
});
