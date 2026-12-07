import { describe, expect, it } from "vitest";
import type { DevIdentity } from "@/modules/identity/types";
import { sellerEntryMayChangeOwnAccess, validateAccreditedSellerFields, type CreateAccreditedSellerInput } from "./accredited-seller";

function validSeller(overrides: Partial<CreateAccreditedSellerInput> = {}): CreateAccreditedSellerInput {
  return {
    mode: "OST",
    sellerIdentity: "new",
    firstName: "Faye",
    middleName: "",
    noMiddleName: true,
    lastName: "Seller",
    suffix: null,
    mobileNumber: "09170000001",
    dateOfBirth: "1990-01-01",
    email: "faye.seller@example.com",
    profilePhotoName: null,
    street: "1 Test Street",
    province: "Laguna",
    city: "Calamba City",
    barangay: "Banlic",
    postalCode: "4027",
    designation: "OST",
    teamName: null,
    parentId: "00000000-0000-0000-0000-000000000000",
    cardApplicationDate: "2026-11-01",
    programCategory: "non_vip_client",
    vipCardLevel: "",
    gender: "Male",
    civilStatus: "Single",
    governmentIdType: "Passport",
    governmentIdNumber: "P1234567",
    approvedStart: "2026-01-01",
    accreditationStatus: "pending",
    aaMethod: "automatic",
    ...overrides,
  };
}

describe("validateAccreditedSellerFields", () => {
  it("gives a Non-VIP Client no card level and requires one for the other categories", () => {
    expect(validateAccreditedSellerFields(validSeller({ programCategory: "non_vip_client", vipCardLevel: "" }))).toBeNull();
    expect(validateAccreditedSellerFields(validSeller({ programCategory: "non_vip_client", vipCardLevel: "B1" }))).toBe("A Non-VIP Client has no card level.");
    expect(validateAccreditedSellerFields(validSeller({ programCategory: "future_vip_privilege_card_holder", vipCardLevel: "" }))).toBe("Card level must be valid.");
  });

  it("accepts a seller without a profile photo", () => {
    expect(validateAccreditedSellerFields(validSeller({ profilePhotoName: null }), ["non_vip_client"])).toBeNull();
  });

  it("says a seller entry can change the operator's own access only when it links their account or their visibility comes from the network", () => {
    const operator = (roles: DevIdentity["roles"], overrides: Partial<DevIdentity> = {}): DevIdentity => ({ id: "account-1", displayName: "Op", roles, memberId: null, branchId: null, status: "active", roleAssignments: roles.map((role) => ({ role, status: "active" as const })), ...overrides });
    const newSeller = { sellerIdentity: "new" as const, existingAccountId: null };
    for (const role of ["super_admin", "admin", "clerk"] as const) expect(sellerEntryMayChangeOwnAccess(operator([role]), newSeller)).toBe(false);
    expect(sellerEntryMayChangeOwnAccess(operator(["admin"]), { sellerIdentity: "existing", existingAccountId: "someone-else" })).toBe(false);
    // Linking the operator's own account changes their access.
    expect(sellerEntryMayChangeOwnAccess(operator(["admin"]), { sellerIdentity: "existing", existingAccountId: "account-1" })).toBe(true);
    // Visibility that comes from the network, or from a department grant without a broad role, can grow with the new member.
    expect(sellerEntryMayChangeOwnAccess(operator(["svd"]), newSeller)).toBe(true);
    expect(sellerEntryMayChangeOwnAccess(operator(["finance"]), newSeller)).toBe(true);
    // An inactive account has no active role, so it is never treated as broad.
    expect(sellerEntryMayChangeOwnAccess(operator(["admin"], { status: "suspended" }), newSeller)).toBe(true);
  });

  it("validates the ID number against the selected type", () => {
    const error = validateAccreditedSellerFields(validSeller({
      governmentIdType: "Digital National ID",
      governmentIdNumber: "AB12CD",
    }), ["non_vip_client"]);
    expect(error).toBe("Enter a valid Digital National ID (16-digit National ID Card Number).");
  });
});
