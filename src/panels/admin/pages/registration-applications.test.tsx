import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { RegistrationApplication } from "@/modules/accreditation/types";
import { json, renderWithApi } from "@/test/api-harness";
import { RegistrationApplicationsPage } from "./registration-applications";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/sales-network", useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("copies the private correction link from the returned application's row menu", async () => {
  const application: RegistrationApplication = {
    id: "application-1", classification: "OST", memberId: null, accountId: null, sponsorMemberId: null,
    status: "needs_info", createdAt: "2026-12-01", updatedAt: "2026-12-01", submittedAt: "2026-12-01", decidedAt: null, reviewerId: null,
    history: [], sponsorLabel: "Test Sponsor", reference: "APP-1", version: 1, versions: [], completion: null,
    correctionToken: "test-correction-token", decisionReason: "Correct application details.",
    applicant: { firstName: "Rosa", middleName: "", noMiddleName: true, lastName: "Cruz", suffix: "", mobileNumber: "09123456789",
      email: "rosa@example.test", dateOfBirth: "1990-01-01", street: "Test Street", province: "Test Province", city: "Test City", barangay: "Test Barangay", postalCode: "1234" },
  };
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { writeText } }));
  renderWithApi(<RegistrationApplicationsPage embedded />, "dev-admin", (url) => {
    if (url.pathname === "/api/v1/registrations") return json({ items: [application] });
  });

  fireEvent.click(await screen.findByRole("button", { name: "Actions for application APP-1" }));
  fireEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "Copy Link" }));
  expect(writeText).toHaveBeenCalledWith(expect.stringContaining("test-correction-token"));
});
