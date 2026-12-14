import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { apiFetch } from "@/data/http/client";
import { PayrollSettingsDialog } from "./payroll-settings";

vi.mock("@/data/http/client", () => ({ apiFetch: vi.fn() }));
vi.mock("@/data/business-queries", () => ({ useOperation: () => true }));

it("saves a leader profile with an explicit zero BA override and no payroll totals", async () => {
  vi.mocked(apiFetch).mockResolvedValue({ profiles: [], positionTerms: {} });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <PayrollSettingsDialog leader={{ memberId: "leader-1", name: "Test Leader", position: "SM" }} onClose={() => {}} />
  </QueryClientProvider>);
  fireEvent.change(await screen.findByLabelText("BA Override (PHP)"), { target: { value: "0" } });
  fireEvent.change(screen.getByLabelText(/Reason For Change/), { target: { value: "Approved terms" } });
  fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
  await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/commissions/payroll-settings", { method: "POST", body: {
    kind: "profile", memberId: "leader-1", version: 0, reason: "Approved terms", appointmentDate: null,
    engagementEndDate: null, suspensionPeriods: [], overrides: { ba: 0, pa: null, pbRateBp: null },
  } }));
});
