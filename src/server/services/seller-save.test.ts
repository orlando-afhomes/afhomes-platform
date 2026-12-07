// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/server/auth/actor";
import type { CreateAccreditedSellerInput } from "@/modules/sales-network/types";

const firebase = {
  createUser: vi.fn(),
  setCustomUserClaims: vi.fn(),
  deleteUser: vi.fn(),
};
const read = vi.fn();
const write = vi.fn();
vi.mock("firebase-admin/auth", () => ({ getAuth: () => firebase }));
vi.mock("firebase-admin/data-connect", () => ({
  getDataConnect: () => ({ executeGraphqlRead: read, executeGraphql: write }),
}));
vi.mock("@/server/firebase-admin", () => ({ getAdminApp: () => ({}) }));

const { commitAccreditedSeller, withAaAllocation } = await import("@/server/services/sales-network");
const actor: Actor = {
  userId: "admin", portal: "admin", accountStatus: "active",
  identity: { id: "admin", displayName: "Admin", roles: ["admin"], status: "active", memberId: null, branchId: null },
};
const input: CreateAccreditedSellerInput = {
  mode: "IST", sellerIdentity: "new", designation: "SVD", parentId: null, teamName: "Test Team",
  firstName: "Faye", middleName: "", noMiddleName: true, lastName: "Seller",
  mobileNumber: "09170000001", dateOfBirth: "1990-01-01", email: "seller@example.test", initialPassword: "Test-only-123",
  street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027",
  cardApplicationDate: "2025-08-01", programCategory: "vip_privilege_card_holder", vipCardLevel: "B1",
  gender: "Male", civilStatus: "Single", governmentIdType: "Passport", governmentIdNumber: "P1234567",
  approvedStart: "2025-09-01", accreditationStatus: "accredited", aaMethod: "automatic",
};

const readList = (query: string) => {
  const field = /\{\s*(\w+)\(/.exec(query)?.[1];
  if (!field) throw new Error("Expected a list query");
  if (field === "member") return { data: { member: null } };
  if (field === "referenceEntries") {
    return { data: { referenceEntries: [{ key: "vip", list: "program-category", value: input.programCategory, label: "VIP", status: "active", sortOrder: 1 }] } };
  }
  return { data: { [field]: [] } };
};

beforeEach(() => {
  read.mockReset().mockImplementation(async (query: string) => readList(query));
  write.mockReset().mockResolvedValue({ data: {} });
  firebase.createUser.mockReset().mockResolvedValue({ uid: "new-user" });
  firebase.setCustomUserClaims.mockReset().mockResolvedValue(undefined);
  firebase.deleteUser.mockReset().mockResolvedValue(undefined);
});

describe("seller save", () => {
  const save = () => commitAccreditedSeller(actor, input, input.programCategory);

  it("starts the login before checking the account email and cleans up a rejected seller", async () => {
    let loginStartedAtAccountCheck = false;
    read.mockImplementation(async (query: string) => {
      if (query.includes("userAccounts(where: { email:")) {
        loginStartedAtAccountCheck = firebase.createUser.mock.calls.length === 1;
        return { data: { userAccounts: [{ id: "duplicate" }] } };
      }
      return readList(query);
    });

    await expect(save()).rejects.toMatchObject({ status: 409, code: "account_email_exists" });
    expect(loginStartedAtAccountCheck).toBe(true);
    expect(firebase.deleteUser.mock.calls).toEqual([["new-user"]]);
    expect(write).not.toHaveBeenCalled();
  });

  it("reads the AA sequence while the password claim is pending and waits for it before writing", async () => {
    let resolveClaim!: () => void;
    const claim = new Promise<void>((resolve) => { resolveClaim = resolve; });
    firebase.setCustomUserClaims.mockReturnValue(claim);
    const saved = Promise.allSettled([save()]);

    try {
      await vi.waitFor(() => expect(read.mock.calls.some(([query]) => query.includes("issuedNumberReservations("))).toBe(true));
      expect(write).not.toHaveBeenCalled();
    } finally {
      resolveClaim();
    }
    expect(await saved).toEqual([{ status: "fulfilled", value: expect.objectContaining({ aaNumber: "AAI25090001" }) }]);
    expect(firebase.setCustomUserClaims.mock.calls).toEqual([["new-user", { mustChangePassword: true }]]);
    const [, options] = write.mock.calls[0];
    expect(options.variables.account.firebaseUid).toBe("new-user");
  });

  it("rejects a seller email already on a member through the indexed email column, and cleans up the login", async () => {
    let lookup = "";
    read.mockImplementation(async (query: string, options?: { variables?: Record<string, unknown> }) => {
      if (query.includes("normalizedEmail: { eq:")) {
        lookup = String(options?.variables?.email);
        return { data: { members: [{ id: "existing-member" }] } };
      }
      return readList(query);
    });
    await expect(save()).rejects.toMatchObject({ status: 409, code: "seller_email_exists" });
    expect(lookup).toBe("seller@example.test");
    expect(read.mock.calls.some(([query]) => /members\(orderBy[^)]*\)\s*\{[^}]*details/.test(query))).toBe(false); // no whole-table member read
    expect(firebase.deleteUser.mock.calls).toEqual([["new-user"]]);
    expect(write).not.toHaveBeenCalled();
  });

  it("reports a Firebase email conflict without deleting that existing login", async () => {
    firebase.createUser.mockRejectedValue(Object.assign(new Error("duplicate"), { code: "auth/email-already-exists" }));
    await expect(save()).rejects.toMatchObject({ status: 409, code: "account_email_exists" });
    expect(firebase.deleteUser).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it("cleans up the login if the password claim fails", async () => {
    firebase.setCustomUserClaims.mockRejectedValue(new Error("claim failed"));
    await expect(save()).rejects.toThrow("claim failed");
    expect(firebase.deleteUser.mock.calls).toEqual([["new-user"]]);
    expect(write).not.toHaveBeenCalled();
  });

  it("cleans up the login if the seller transaction fails", async () => {
    write.mockRejectedValue(new Error("transaction failed"));
    await expect(save()).rejects.toThrow("transaction failed");
    expect(firebase.deleteUser.mock.calls).toEqual([["new-user"]]);
  });
});

it("asks every AA source for the allocation month and reloads it after a collision", async () => {
  const months: string[] = [];
  let attempted = false;
  read.mockImplementation(async (query: string, options: { variables: { month?: string } }) => {
    const { month } = options.variables;
    months.push(month ?? "");
    if (query.includes("accreditationNumbers(")) return { data: { accreditationNumbers: [{ aaNumber: "AAO25090001" }] } };
    if (query.includes("members(")) return { data: { members: [{ aaNumber: " ai25090002 " }] } };
    return { data: { issuedNumberReservations: [{ number: "AAI25090003" }, ...(attempted ? [{ number: "AAO25090004" }] : [])] } };
  });

  const result = await withAaAllocation("AAI", "2509", async (number) => {
    if (attempted) return number;
    attempted = true;
    expect(number).toBe("AAI25090004");
    throw new Error("violates SQL unique constraint: issued_number_reservation_month_sequence");
  });

  expect(result).toBe("AAI25090005");
  expect(months).toEqual(Array<string>(6).fill("2509"));
});

it("loads one sponsor and its accreditation for an office seller save", async () => {
  const sponsor = {
    id: "sponsor", displayName: "Sponsor", designation: "SM", status: "active", branchId: "branch",
    details: { mockAccreditationEligible: true }, userAccounts_on_member: [],
  };
  read.mockImplementation(async (query: string) => {
    if (query.includes("member(id:")) return { data: { member: sponsor } };
    if (query.includes("members(") && query.includes("displayName")) return { data: { members: [sponsor] } };
    return readList(query);
  });
  await expect(commitAccreditedSeller(actor, { ...input, mode: "OST", designation: "OST", parentId: sponsor.id })).resolves.toMatchObject({ aaNumber: "AAO25090001" });
  const queries = read.mock.calls.map(([query]) => query);
  expect(queries.some((query) => query.includes("member(id:"))).toBe(true);
  expect(queries.some((query) => query.includes("accreditations(") && query.includes("where: { member:"))).toBe(true);
  expect(queries.some((query) => query.includes("members(") && query.includes("displayName"))).toBe(false);
});

// A historical seller (profile email, no matching account) is found through Member.normalizedEmail once npm run db:reconcile:member-email
// has filled the column; the emulator test in sales-network.test.ts proves that repair. Run it on every environment before this release.

it("rejects a missing sponsor and removes the provisional login", async () => {
  await expect(commitAccreditedSeller(actor, { ...input, mode: "OST", designation: "OST", parentId: "missing" })).rejects
    .toMatchObject({ status: 422, message: "Selected sponsor no longer exists." });
  expect(firebase.deleteUser.mock.calls).toEqual([["new-user"]]);
});

it("rejects a sponsor outside a seller's scope", async () => {
  const scopedActor: Actor = { ...actor, identity: { ...actor.identity, roles: ["sm"], memberId: "own-member" } };
  read.mockImplementation(async (query: string) => {
    if (query.includes("members(") && query.includes("displayName")) {
      return { data: { members: [{ id: "other-sponsor", status: "active", designation: "SM", userAccounts_on_member: [] }] } };
    }
    return readList(query);
  });
  await expect(commitAccreditedSeller(scopedActor, { ...input, mode: "OST", designation: "OST", parentId: "other-sponsor" })).rejects
    .toMatchObject({ status: 403, code: "outside_scope" });
  expect(write).not.toHaveBeenCalled();
});

it("rejects an existing employee account already linked to a seller", async () => {
  read.mockImplementation(async (query: string) => {
    if (query.includes("userAccount(id:")) {
      return { data: { userAccount: { id: "linked", email: input.email, status: "active", createdAt: "2025-09-01", roleAssignments_on_user: [] } } };
    }
    if (query.includes("userAccounts_on_member: { exist:")) return { data: { members: [{ id: "seller" }] } };
    return readList(query);
  });
  await expect(commitAccreditedSeller(actor, { ...input, sellerIdentity: "existing", existingAccountId: "linked" })).rejects
    .toMatchObject({ status: 409, code: "account_linked" });
  expect(firebase.createUser).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});
