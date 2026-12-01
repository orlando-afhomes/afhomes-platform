import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionIdentityProvider } from "@/shared/providers/session-identity-provider";
import { json, stubApi } from "@/test/api-harness";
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

function mount(identityId: string, helpReview: boolean, getAvatarUrl: () => string | null = () => null) {
  stubApi(identityId, (url) => url.pathname === "/api/v1/staff/self"
    ? json({ profile: { staff: { avatarUrl: getAvatarUrl() }, linkedAccount: null } })
    : undefined, { helpReview });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <SessionIdentityProvider>
        <AdminHeader collapsed={false} onCollapse={() => undefined} />
      </SessionIdentityProvider>
    </QueryClientProvider>,
  );
  return client;
}

async function openAccountMenu() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: /Account options for/ }));
  return user;
}

describe("Staff Panel account menu", () => {
  it("refreshes the header photo with the saved profile and falls back when it is removed", async () => {
    // jsdom does not download images. Use Base UI's cached image path.
    vi.stubGlobal("Image", class {
      complete = true;
      naturalWidth = 1;
    });
    let avatarUrl: string | null = "/api/v1/staff/s1/avatar/first";
    const client = mount("dev-super-admin", false, () => avatarUrl);
    const menu = await screen.findByRole("button", { name: /Account options for/ });
    const image = () => menu.querySelector("img");
    await waitFor(() => expect(image()).toHaveAttribute("src", avatarUrl));

    avatarUrl = "/api/v1/staff/s1/avatar/replacement";
    await act(() => client.invalidateQueries({ queryKey: ["my-profile"] }));
    await waitFor(() => expect(image()).toHaveAttribute("src", avatarUrl));

    avatarUrl = null;
    await act(() => client.invalidateQueries({ queryKey: ["my-profile"] }));
    await waitFor(() => expect(image()).toBeNull());
    expect(menu.querySelector('[data-slot="avatar-fallback"]')).toHaveTextContent(/\S/);
  });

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
