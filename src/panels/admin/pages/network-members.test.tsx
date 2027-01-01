import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import Swal from "sweetalert2";
import { afterEach, expect, it, vi } from "vitest";
import type { OrgMember } from "@/modules/organization/types";
import { json, renderWithApi, type ApiHandler } from "@/test/api-harness";
import { SalesNetworkMembersPage } from "./network-members";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/sales-network", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

afterEach(() => {
  cleanup();
  Swal.close();
  vi.unstubAllGlobals();
});

const members = [
  { id: "mem-svd-a", displayName: "Ramon Leader", designation: "SVD", parentId: null, branchId: "branch-a", status: "active", accountId: "acct-leader" },
  { id: "mem-sm-a", displayName: "Jose Seller", designation: "SM", parentId: "mem-svd-a", branchId: "branch-a", status: "active", accountId: "acct-seller" },
  { id: "mem-sm-b", displayName: "Nora Nologin", designation: "SM", parentId: "mem-svd-a", branchId: "branch-a", status: "active", accountId: null },
] as unknown as OrgMember[];

async function openMenu(name: string) {
  fireEvent.click((await screen.findAllByRole("button", { name: new RegExp(`Actions for.*${name}`) }))[0]!);
  return within(await screen.findByRole("menu"));
}

function renderList(identityId: string, handler?: ApiHandler) {
  renderWithApi(<SalesNetworkMembersPage embedded />, identityId, (url, init) => {
    const custom = handler?.(url, init);
    return custom ?? (url.pathname === "/api/v1/members" ? json({ items: members }) : undefined);
  });
}

it("lets an Administrator send a seller the password reset email", async () => {
  const requests: string[] = [];
  renderList("dev-admin", (url, init) => {
    if (init?.method !== "POST") return undefined;
    requests.push(url.pathname);
    return json({ email: "jose@example.test", resetLink: "http://localhost/reset-link" });
  });
  const menu = await openMenu("Jose Seller");
  fireEvent.click(menu.getByRole("menuitem", { name: "Reset Password" }));
  const alert = await screen.findByRole("alertdialog", { name: "Send a password reset email to Jose Seller?" });
  fireEvent.click(within(alert).getByRole("button", { name: "Send Reset Email" }));
  await waitFor(() => expect(requests).toEqual(["/api/v1/accounts/acct-seller/password-reset"]));
  expect(await screen.findByText(/Password reset requested for jose@example.test/)).toBeInTheDocument();
});

it("offers no password reset for a seller without a sign-in", async () => {
  renderList("dev-admin");
  const menu = await openMenu("Nora Nologin");
  expect(menu.getByRole("menuitem", { name: "Deactivate" })).toBeInTheDocument();
  expect(menu.queryByRole("menuitem", { name: "Reset Password" })).toBeNull();
});

it("hides Deactivate on a team leader's own row but keeps it for the team", async () => {
  renderList("dev-svd-a");
  const own = await openMenu("Ramon Leader");
  expect(own.getByRole("menuitem", { name: "Edit" })).toBeInTheDocument();
  expect(own.queryByRole("menuitem", { name: "Deactivate" })).toBeNull();
  cleanup();
  renderList("dev-svd-a");
  const team = await openMenu("Jose Seller");
  expect(team.getByRole("menuitem", { name: "Deactivate" })).toBeInTheDocument();
  expect(team.queryByRole("menuitem", { name: "Reset Password" })).toBeNull();
});
