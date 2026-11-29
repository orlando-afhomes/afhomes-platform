// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ApiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import type { DevIdentity } from "@/modules/identity/types";

const state = vi.hoisted(() => ({ actor: null as Actor | null, error: null as unknown }));

vi.mock("@/server/auth/actor", () => ({
  requireActor: vi.fn(async () => {
    if (state.error) throw state.error;
    return state.actor;
  }),
}));

import { GET } from "./route";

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

function request() {
  return new NextRequest("http://localhost:3000/api/v1/help/review", {
    headers: { cookie: "afhomes_session=test" },
  });
}

afterEach(() => {
  state.actor = null;
  state.error = null;
  vi.unstubAllEnvs();
});

describe("GET /api/v1/help/review", () => {
  it("redirects the configured reviewer to the private responses tab", async () => {
    vi.stubEnv("HELP_CENTER_REVIEW_URL", REVIEW_URL);
    vi.stubEnv("HELP_CENTER_REVIEWER_ACCOUNT_ID", ACCOUNT_ID);
    state.actor = actor();

    const response = await GET(request());

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(REVIEW_URL);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("denies a different Super Administrator", async () => {
    vi.stubEnv("HELP_CENTER_REVIEW_URL", REVIEW_URL);
    vi.stubEnv("HELP_CENTER_REVIEWER_ACCOUNT_ID", ACCOUNT_ID);
    state.actor = actor({ accountId: "account-other" });

    const response = await GET(request());

    expect(response.status).toBe(403);
    expect(response.headers.get("location")).toBeNull();
  });

  it("denies the configured account when the Super Administrator role is inactive", async () => {
    vi.stubEnv("HELP_CENTER_REVIEW_URL", REVIEW_URL);
    vi.stubEnv("HELP_CENTER_REVIEWER_ACCOUNT_ID", ACCOUNT_ID);
    state.actor = actor({ roleStatus: "inactive" });

    expect((await GET(request())).status).toBe(403);
  });

  it("asks a signed-out visitor to sign in", async () => {
    vi.stubEnv("HELP_CENTER_REVIEW_URL", REVIEW_URL);
    vi.stubEnv("HELP_CENTER_REVIEWER_ACCOUNT_ID", ACCOUNT_ID);
    state.error = new ApiError(401, "unauthenticated", "Sign in to continue.");

    expect((await GET(request())).status).toBe(401);
  });
});
