import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { hasOperationPermission } from "@/modules/identity/permissions";
import type { DevIdentity } from "@/modules/identity/types";
import { SalesTab } from "./sales-page";

const test = vi.hoisted(() => ({ identity: undefined as DevIdentity | undefined, salesPage: vi.fn(() => ({})), salesSummary: vi.fn(() => ({})) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/shared/providers/identity-provider", () => ({ useDevIdentity: () => ({ identity: test.identity }) }));
vi.mock("@/shared/providers/notifications-provider", () => ({ useNotifications: () => ({}) }));
vi.mock("@/data/access-snapshot", () => ({ useAccessSnapshot: () => ({ can: () => false }) }));
vi.mock("@/data/queries", () => ({ useEffectiveModuleIds: () => new Set(["sales"]), usePurgeSettings: () => ({}) }));
vi.mock("@/data/business-queries", () => ({
  useApproveDeal: () => ({}),
  useDuplicateCheck: () => async () => undefined,
  useMarkSaleDefaulted: () => ({}),
  useOperation: (operation: Parameters<typeof hasOperationPermission>[1]) => hasOperationPermission(test.identity!, operation),
  useSalesPage: test.salesPage,
  useSalesSummary: test.salesSummary,
  useVipProducts: () => ({}),
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("opens Team sales for a Super Admin and lets them switch to My sales", async () => {
  test.identity = { id: "account", displayName: "Test account", roles: ["super_admin"], status: "active", memberId: "member", branchId: null };
  const user = userEvent.setup();
  render(<SalesTab />);
  expect(test.salesPage).toHaveBeenLastCalledWith(expect.objectContaining({ scope: "team" }));
  expect(test.salesSummary).toHaveBeenLastCalledWith(expect.objectContaining({ scope: "team" }), { enabled: true });

  await user.click(screen.getByRole("combobox", { name: "Show" }));
  await user.click(await screen.findByRole("option", { name: "My sales" }));
  expect(test.salesPage).toHaveBeenLastCalledWith(expect.objectContaining({ scope: "mine" }));
});

it.each([
  ["super_admin", null, "all"],
  ["admin", "member", "mine"],
  ["svd", "member", "mine"],
] as const)("keeps the existing default for %s with member %s", (role, memberId, scope) => {
  test.identity = { id: "account", displayName: "Test account", roles: [role], status: "active", memberId, branchId: null };
  render(<SalesTab />);
  expect(test.salesPage).toHaveBeenLastCalledWith(expect.objectContaining({ scope }));
});
