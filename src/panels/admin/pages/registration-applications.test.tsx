import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { RegistrationApplication } from "@/modules/accreditation/types";
import { AppToaster } from "@/shared/components/modern/app-toaster";
import { json, renderWithApi } from "@/test/api-harness";
import { RegistrationApplicationsPage } from "./registration-applications";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/sales-network", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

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

it.each([
  ["asks for the password email after an approval", 200, "Password email requested."],
  ["keeps the approval and points to Reset Password when the password email fails", 500, "The application is approved, but the password email was not sent."],
])("%s", async (_name, resetStatus, notice) => {
  const application = {
    id: "application-2", classification: "OST", memberId: null, accountId: null, sponsorMemberId: "mem-sm-a",
    status: "pending_review", createdAt: "2026-12-01", updatedAt: "2026-12-01", submittedAt: "2026-12-01", decidedAt: null, reviewerId: null,
    history: [], sponsorLabel: "Test Sponsor", reference: "APP-2", version: 1, versions: [], completion: null,
    applicant: { firstName: "Rosa", middleName: "", noMiddleName: true, lastName: "Cruz", suffix: "", mobileNumber: "09123456789",
      email: "rosa@example.test", dateOfBirth: "1990-01-01", street: "Test Street", province: "Test Province", city: "Test City", barangay: "Test Barangay", postalCode: "1234" },
  } as unknown as RegistrationApplication;
  const posts: string[] = [];
  renderWithApi(<><RegistrationApplicationsPage embedded /><AppToaster /></>, "dev-admin", (url, init) => {
    if (init?.method === "POST" && url.pathname.startsWith("/api/v1/registrations/")) {
      posts.push("approve");
      return json({ application: { ...application, status: "approved", accountId: "acct-new", memberId: "mem-new" } });
    }
    if (url.pathname === "/api/v1/accounts/acct-new/password-reset") {
      posts.push("reset");
      return resetStatus === 200 ? json({ email: "rosa@example.test", resetLink: "http://localhost/reset-link" }) : json({ error: { code: "server_error", message: "Mail failed." } }, resetStatus);
    }
    if (url.pathname === "/api/v1/registrations") return json({ items: [application] });
    return undefined;
  });
  fireEvent.click(await screen.findByRole("button", { name: "Actions for application APP-2" }));
  fireEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Approve/ }));
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: /^Approve/ }));
  expect(await screen.findByText("Application approved.")).toBeInTheDocument();
  expect(await screen.findByText(notice)).toBeInTheDocument();
  expect(posts).toEqual(["approve", "reset"]);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  if (resetStatus !== 200) expect(screen.getByText(/choose Reset Password/)).toBeInTheDocument();
});
