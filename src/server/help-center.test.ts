// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DevIdentity } from "@/modules/identity/types";
import type { Actor } from "@/server/auth/actor";
import { canReviewHelpTickets, helpReviewUrlFor } from "./help-center";

const REVIEW_URL = "https://docs.google.com/forms/d/e/1FAIpQLSexample/edit#responses";
const ACCOUNT_ID = "account-orlando";

function actor(options: { accountId?: string; roles?: string[]; roleStatus?: "active" | "inactive"; status?: DevIdentity["status"] } = {}): Actor {
  const role = (options.roles ?? ["super_admin"])[0] as DevIdentity["roles"][number];
  const identity: DevIdentity = {
    id: "identity-orlando",
    displayName: "Orlando Dela Cruz",
    roles: [role],
    roleAssignments: [{ role, status: options.roleStatus ?? "active" }],
    memberId: null,
    branchId: null,
    status: options.status ?? "active",
  };
  return { identity, userId: options.accountId ?? ACCOUNT_ID, portal: "admin", accountStatus: "active" };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Help Center review access", () => {
  it("grants the configured account while it holds the active Super Administrator role", () => {
    vi.stubEnv("HELP_CENTER_REVIEW_URL", REVIEW_URL);
    vi.stubEnv("HELP_CENTER_REVIEWER_ACCOUNT_ID", ACCOUNT_ID);

    expect(canReviewHelpTickets(actor())).toBe(true);
    expect(helpReviewUrlFor(actor())).toBe(REVIEW_URL);
  });

  it("matches the configured account whether the UUID is hyphenated or compact", () => {
    vi.stubEnv("HELP_CENTER_REVIEW_URL", REVIEW_URL);
    vi.stubEnv("HELP_CENTER_REVIEWER_ACCOUNT_ID", "01234567-89ab-cdef-0123-456789abcdef");

    expect(canReviewHelpTickets(actor({ accountId: "0123456789abcdef0123456789abcdef" }))).toBe(true);
  });

  it("denies a different account even when it is a Super Administrator", () => {
    vi.stubEnv("HELP_CENTER_REVIEW_URL", REVIEW_URL);
    vi.stubEnv("HELP_CENTER_REVIEWER_ACCOUNT_ID", ACCOUNT_ID);

    expect(canReviewHelpTickets(actor({ accountId: "account-other" }))).toBe(false);
    expect(helpReviewUrlFor(actor({ accountId: "account-other" }))).toBeNull();
  });

  it("denies the configured account without an active Super Administrator role", () => {
    vi.stubEnv("HELP_CENTER_REVIEW_URL", REVIEW_URL);
    vi.stubEnv("HELP_CENTER_REVIEWER_ACCOUNT_ID", ACCOUNT_ID);

    expect(canReviewHelpTickets(actor({ roles: ["admin"] }))).toBe(false);
    expect(canReviewHelpTickets(actor({ roleStatus: "inactive" }))).toBe(false);
    expect(canReviewHelpTickets(actor({ status: "inactive" }))).toBe(false);
  });

  it("stays closed until both the reviewer account and the review link are configured", () => {
    vi.stubEnv("HELP_CENTER_REVIEW_URL", "");
    vi.stubEnv("HELP_CENTER_REVIEWER_ACCOUNT_ID", ACCOUNT_ID);
    expect(helpReviewUrlFor(actor())).toBeNull();

    vi.stubEnv("HELP_CENTER_REVIEW_URL", "https://example.com/forms/private");
    vi.stubEnv("HELP_CENTER_REVIEWER_ACCOUNT_ID", ACCOUNT_ID);
    expect(helpReviewUrlFor(actor())).toBeNull();

    vi.stubEnv("HELP_CENTER_REVIEW_URL", REVIEW_URL);
    vi.stubEnv("HELP_CENTER_REVIEWER_ACCOUNT_ID", "");
    expect(helpReviewUrlFor(actor())).toBeNull();
  });
});
