import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionIdentityProvider } from "@/shared/providers/session-identity-provider";
import { stubApi } from "@/test/api-harness";
import { AdminHeader } from "./admin-header";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/admin",
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("./notifications-menu", () => ({
  NotificationsMenu: () => null,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mount(identityId: string, helpReview: boolean) {
  stubApi(identityId, undefined, { helpReview });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <SessionIdentityProvider>
        <AdminHeader collapsed={false} onCollapse={() => undefined} />
      </SessionIdentityProvider>
    </QueryClientProvider>,
  );
}

async function openAccountMenu() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: /Account options for/ }));
  return user;
}

describe("Staff Panel account menu", () => {
  it("links every signed-in staff member to the Help Center", async () => {
    mount("dev-admin", false);
    await openAccountMenu();

    expect(await screen.findByRole("menuitem", { name: "Help Center" })).toHaveAttribute("href", "/help");
    expect(screen.queryByRole("menuitem", { name: /Review Tickets/ })).toBeNull();
  });

  it("shows Review Tickets only to the configured reviewer and opens it in a new tab", async () => {
    mount("dev-super-admin", true);
    await openAccountMenu();

    const review = await screen.findByRole("menuitem", { name: /Review Tickets/ });
    expect(review).toHaveAttribute("href", "/api/v1/help/review");
    expect(review).toHaveAttribute("target", "_blank");
    expect(review.getAttribute("rel")).toContain("noopener");
  });
});
