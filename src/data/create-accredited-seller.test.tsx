import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryObserver, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { DevIdentity } from "@/modules/identity/types";
import { IdentityContext } from "@/shared/providers/identity-provider";
import { QueryProvider } from "@/shared/providers/query-provider";

const fake = vi.hoisted(() => ({
  members: {
    createAccreditedSeller: vi.fn(async () => ({ memberId: "member-9", accountId: "account-9", accreditationId: "acc-9", aaNumber: "AAI26120099", expiryDate: "2027-12-07" })),
    getByAaNumber: vi.fn(async () => ({ id: "member-9", displayName: "New Seller" })),
    getById: vi.fn(async () => null),
  },
  accreditations: { listByMember: vi.fn(async () => [{ id: "acc-9" }]) },
}));
vi.mock("@/data/http/repositories", () => ({ createHttpRepositories: () => fake }));

const { useCreateAccreditedSeller } = await import("./queries");

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const identity = (roles: DevIdentity["roles"]): DevIdentity => ({ id: "account-1", displayName: "Operator", roles, roleAssignments: roles.map((role) => ({ role, status: "active" as const })), memberId: null, branchId: null, status: "active" });

function setup(operator: DevIdentity) {
  const value = { identity: operator, identities: [operator], setIdentityId: vi.fn(), status: "signed-in" as const, signIn: vi.fn(), signOut: vi.fn(), reload: vi.fn(async () => undefined) };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryProvider>
      <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>
    </QueryProvider>
  );
  const { result } = renderHook(() => ({ client: useQueryClient(), create: useCreateAccreditedSeller() }), { wrapper });
  result.current.client.setQueryData(["members", operator.id], ["private"]);
  return result;
}

describe("creating an accredited seller", () => {
  it("keeps the office operator's cached data, only marks lists out of date, and starts the new seller's two reads", async () => {
    const result = setup(identity(["admin"]));
    const { client } = result.current;
    // A list that is on screen (an active observer) must not be re-read while the screen is being left.
    const lists = vi.fn(async () => ["new list"]);
    client.setQueryData(["sales-network-members", "account-1"], ["old list"]);
    const unsubscribe = new QueryObserver(client, { queryKey: ["sales-network-members", "account-1"], queryFn: lists, staleTime: Infinity }).subscribe(() => undefined);
    await act(() => result.current.create.mutateAsync({ sellerIdentity: "new" } as never));
    unsubscribe();
    // Nothing protected was removed and no session reload was started.
    expect(client.getQueryData(["members", "account-1"])).toEqual(["private"]);
    expect(client.getQueryState(["members", "account-1"])?.isInvalidated).toBe(true);
    expect(client.getQueryData(["sales-network-members", "account-1"])).toEqual(["old list"]);
    expect(lists).not.toHaveBeenCalled();
    // The detail page's two reads are already in the cache under the keys it will use.
    await vi.waitFor(() => expect(client.getQueryData(["sales-network-member", "AAI26120099", "account-1"])).toEqual({ id: "member-9", displayName: "New Seller" }));
    await vi.waitFor(() => expect(client.getQueryData(["member-accreditations", "member-9", "account-1"])).toEqual([{ id: "acc-9" }]));
    expect(fake.members.getByAaNumber).toHaveBeenCalledTimes(1);
    expect(fake.members.getByAaNumber).toHaveBeenCalledWith("AAI26120099", expect.anything());
    expect(fake.accreditations.listByMember).toHaveBeenCalledTimes(1);
    expect(fake.accreditations.listByMember).toHaveBeenCalledWith("member-9", expect.anything());
  });

  it("removes protected cached data when the operator links their own account", async () => {
    const result = setup(identity(["admin"]));
    await act(() => result.current.create.mutateAsync({ sellerIdentity: "existing", existingAccountId: "account-1" } as never));
    expect(result.current.client.getQueryData(["members", "account-1"])).toBeUndefined();
  });

  it("removes protected cached data when the operator's visibility comes from the network", async () => {
    const result = setup(identity(["svd"]));
    await act(() => result.current.create.mutateAsync({ sellerIdentity: "new" } as never));
    expect(result.current.client.getQueryData(["members", "account-1"])).toBeUndefined();
  });
});
