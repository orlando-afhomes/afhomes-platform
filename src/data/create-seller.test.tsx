import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryObserver, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { DevIdentity } from "@/modules/identity/types";
import { IdentityContext } from "@/shared/providers/identity-provider";
import { QueryProvider } from "@/shared/providers/query-provider";

const fake = vi.hoisted(() => ({
  staff: {
    create: vi.fn(async () => ({ id: "staff-9" })),
    update: vi.fn(async () => ({ id: "staff-9" })),
    uploadAvatar: vi.fn(async () => undefined),
  },
  members: {
    createAccreditedSeller: vi.fn(async () => ({ memberId: "member-9", accountId: "account-9", accreditationId: "acc-9", aaNumber: "AAI26120099", expiryDate: "2027-12-07" })),
    getByAaNumber: vi.fn(async () => ({ id: "member-9", displayName: "New Seller" })),
    getById: vi.fn(async () => null),
    uploadAvatar: vi.fn(async () => undefined),
  },
  accounts: { updateStatus: vi.fn(async () => undefined) },
  accreditations: { listByMember: vi.fn(async () => [{ id: "acc-9" }]) },
}));
vi.mock("@/data/http/repositories", () => ({ createHttpRepositories: () => fake }));

const { useCreateAccreditedSeller, useUploadSalesNetworkMemberAvatar, useCreateStaff, useUpdateAccountStatus, useUpdateStaff, useUploadStaffAvatar } = await import("./queries");

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const identity = (roles: DevIdentity["roles"]): DevIdentity => ({ id: "account-1", displayName: "Operator", roles, roleAssignments: roles.map((role) => ({ role, status: "active" as const })), memberId: null, branchId: null, status: "active" });

function setupUpload(operator: DevIdentity) {
  const value = { identity: operator, identities: [operator], setIdentityId: vi.fn(), status: "signed-in" as const, signIn: vi.fn(), signOut: vi.fn(), reload: vi.fn(async () => undefined) };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryProvider>
      <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>
    </QueryProvider>
  );
  const { result } = renderHook(() => ({ client: useQueryClient(), upload: useUploadSalesNetworkMemberAvatar() }), { wrapper });
  result.current.client.setQueryData(["members", operator.id], ["private"]);
  return result;
}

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

describe("uploading a seller photo", () => {
  const file = new File(["x"], "photo.png", { type: "image/png" });

  it("keeps the operator's cached data when the photo belongs to another member", async () => {
    const result = setupUpload({ ...identity(["admin"]), memberId: "member-1" });
    await act(() => result.current.upload.mutateAsync({ id: "member-9", file }));
    expect(result.current.client.getQueryData(["members", "account-1"])).toEqual(["private"]);
    expect(fake.members.uploadAvatar).toHaveBeenCalledWith("member-9", file);
  });

  it("removes protected cached data when the photo belongs to the operator's own member record", async () => {
    const result = setupUpload({ ...identity(["admin"]), memberId: "member-1" });
    await act(() => result.current.upload.mutateAsync({ id: "member-1", file }));
    expect(result.current.client.getQueryData(["members", "account-1"])).toBeUndefined();
  });
});

describe("staff changes and the operator's own access", () => {
  function setupStaff(operator: DevIdentity) {
    const value = { identity: operator, identities: [operator], setIdentityId: vi.fn(), status: "signed-in" as const, signIn: vi.fn(), signOut: vi.fn(), reload: vi.fn(async () => undefined) };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryProvider>
        <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>
      </QueryProvider>
    );
    const { result } = renderHook(() => ({ client: useQueryClient(), create: useCreateStaff(), update: useUpdateStaff(), avatar: useUploadStaffAvatar(), status: useUpdateAccountStatus() }), { wrapper });
    result.current.client.setQueryData(["members", operator.id], ["private"]);
    return result;
  }
  const operator: DevIdentity = { ...identity(["admin"]), staffId: "staff-1" };
  const kept = (result: ReturnType<typeof setupStaff>) => result.current.client.getQueryData(["members", "account-1"]);
  const newStaff = { displayName: "New Staff", position: "Tester", email: "new.staff@example.com" };

  it("keeps cached data when staff are created or edited without touching the operator's own record", async () => {
    const result = setupStaff(operator);
    await act(() => result.current.create.mutateAsync({ ...newStaff, provisionPendingAccount: true }));
    await act(() => result.current.update.mutateAsync({ id: "staff-9", position: "Lead" }));
    await act(() => result.current.avatar.mutateAsync({ id: "staff-9", file: new File(["x"], "p.png") }));
    await act(() => result.current.status.mutateAsync({ id: "account-9", status: "suspended" }));
    expect(kept(result)).toEqual(["private"]);
  });

  it("removes protected cached data when the operator's own staff record, or own account link, changes", async () => {
    for (const run of [
      (r: ReturnType<typeof setupStaff>) => r.current.create.mutateAsync({ ...newStaff, accountId: "account-1" }),
      (r: ReturnType<typeof setupStaff>) => r.current.update.mutateAsync({ id: "staff-1", position: "Lead" }),
      (r: ReturnType<typeof setupStaff>) => r.current.update.mutateAsync({ id: "staff-9", accountId: "account-1" }),
      (r: ReturnType<typeof setupStaff>) => r.current.avatar.mutateAsync({ id: "staff-1", file: new File(["x"], "p.png") }),
      (r: ReturnType<typeof setupStaff>) => r.current.status.mutateAsync({ id: "account-1", status: "suspended" }),
    ]) {
      const result = setupStaff(operator);
      await act(async () => { await run(result); });
      expect(kept(result)).toBeUndefined();
      cleanup();
    }
  });
});
