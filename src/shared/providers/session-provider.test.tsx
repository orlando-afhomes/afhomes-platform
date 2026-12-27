import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { json, sessionBody } from "@/test/api-harness";
import { SessionIdentityProvider } from "./session-provider";

const nav = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));
vi.mock("@/shared/components/modern/force-dialog", () => ({ ForcePasswordChangeDialog: ({ email }: { email: string }) => <p>change password for {email}</p> }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

function mount(path: string, body: object = sessionBody("dev-admin")) {
  window.history.replaceState(null, "", path);
  nav.path = path;
  const fetchMock = vi.fn(async () => json(body));
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient();
  // A new child each time, as when a link opens another page inside the same provider.
  const page = () => <QueryClientProvider client={client}><SessionIdentityProvider><p>page</p></SessionIdentityProvider></QueryClientProvider>;
  const { rerender } = render(page());
  return Object.assign(fetchMock, { follow: (next: string) => { nav.path = next; rerender(page()); } });
}

describe("staff session provider", () => {
  it.each(["/customer", "/customer/sign-in"])("does not ask for the staff session on %s", async (path) => {
    const fetchMock = mount(path);
    expect(screen.getByText("page")).toBeInTheDocument();
    await Promise.resolve();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks for it once, on the first page a link opens outside the member pages", async () => {
    const fetchMock = mount("/customer/point");
    fetchMock.follow("/customer");
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.follow("/admin");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/v1/session", { cache: "no-store" }));
    fetchMock.follow("/customer");
    fetchMock.follow("/admin/customers");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each(["/", "/login", "/admin/customers", "/customers"])("still asks for it on %s", async (path) => {
    const fetchMock = mount(path);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/v1/session", { cache: "no-store" }));
  });

  it("still shows the forced password change to someone with a starting password", async () => {
    mount("/admin", { ...sessionBody("dev-admin"), changePassword: { email: "a@sample.afhomes.test", portal: "admin" } });
    expect(await screen.findByText("change password for a@sample.afhomes.test")).toBeInTheDocument();
  });
});
