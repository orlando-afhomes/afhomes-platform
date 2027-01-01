import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AdminAuthGate } from "./auth-gate";
import { SessionIdentityProvider } from "@/shared/providers/session-provider";
import { json, sessionBody } from "@/test/api-harness";

const replace = vi.fn();
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => "/admin",
  useSearchParams: () => new URLSearchParams(""),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  replace.mockClear();
});

function mount(signedIn: boolean, change: object = {}) {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/session")) return signedIn ? json({ ...sessionBody("dev-admin"), ...change }) : new Response(null, { status: 401 });
    return json({ items: [] });
  }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SessionIdentityProvider>
        <AdminAuthGate>
          <p>protected</p>
        </AdminAuthGate>
      </SessionIdentityProvider>
    </QueryClientProvider>,
  );
}

describe("admin auth gate", () => {
  it("sends a signed-out visitor straight to the login page without a sign-in notice", async () => {
    mount(false);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
    expect(screen.queryByRole("heading", { name: "Please sign in" })).toBeNull();
    expect(screen.queryByText("protected")).toBeNull();
  });

  it("tells a person without a role why, and lets them log out", async () => {
    mount(true, { modules: [], operations: [] });
    expect(await screen.findByText(/your role may still be waiting for approval by the office: ask an Administrator/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByText("protected")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Log Out" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith(expect.stringMatching(/^\/login/)));
  });

  it("renders the protected page for a signed-in session", async () => {
    mount(true);
    expect(await screen.findByText("protected")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Please sign in" })).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });
});
