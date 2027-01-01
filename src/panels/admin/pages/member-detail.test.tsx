import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { json, renderWithApi } from "@/test/api-harness";
import { SalesNetworkMemberDetailPage } from "./member-detail";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "seat" }), usePathname: () => "/admin/sales-network/members/seat", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("offers Fill Seat and Reset Password on the page of a leader who left the seat vacant", async () => {
  const member = { id: "seat", displayName: "Gone Leader", designation: "SM", parentId: "mem-svd-a", branchId: "branch-a", status: "inactive", accountId: "acct-seat" };
  renderWithApi(<SalesNetworkMemberDetailPage />, "dev-admin", (url) => {
    if (url.pathname.startsWith("/api/v1/members/")) return json({ member, items: [] });
    if (url.pathname === "/api/v1/members") return json({ items: [member] });
    if (url.pathname === "/api/v1/seat-vacancies") return json({ items: [{ id: "vac-1", seatMemberId: "seat", holderEndDate: "2026-12-19", startDate: "2026-12-20", filledOn: null, filledMethod: null, filledByMemberId: null }] });
    return undefined;
  });
  expect(await screen.findByRole("button", { name: "Fill Seat" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /More actions/ }));
  expect(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "Reset Password" })).toBeInTheDocument();
});
