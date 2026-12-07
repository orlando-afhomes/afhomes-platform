import { describe, expect, it } from "vitest";
import type { OrgMember, SellerProfile } from "@/modules/organization/types";
import { hasFullSellerProfile, slimMemberForList } from "./list-view";

const profile: SellerProfile = {
  firstName: "Faye", middleName: null, lastName: "Seller", suffix: null, mobileNumber: "09170000001", dateOfBirth: "1990-01-01", email: "faye@example.test",
  profilePhotoName: "me.png", profilePhotoUrl: "/api/v1/members/m1/avatar/f1",
  address: { street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027" },
  governmentIdType: "Passport", governmentIdNumber: "P1234567", cardApplicationDate: "2025-08-01", programCategory: "vip", vipCardLevel: "B1",
  gender: "Female", civilStatus: "Single", tin: "123-456-789", telephone: "(049) 555 1234", sellerSource: "manual-admin", originalAccreditationDate: "2025-09-01", expiryDate: "2026-09-01",
} as SellerProfile;
const member = { id: "m1", displayName: "Faye Seller", designation: "SVD", branchId: "b1", parentId: null, status: "active", aaNumber: "AAI25090001", sellerProfile: profile } as OrgMember;

describe("members list view", () => {
  it("keeps contact and photo and drops address, government ID, birth date and the rest", () => {
    const slim = slimMemberForList(member);
    expect(slim.sellerProfile).toEqual({ email: "faye@example.test", mobileNumber: "09170000001", profilePhotoUrl: "/api/v1/members/m1/avatar/f1" });
    expect(JSON.stringify(slim)).not.toMatch(/P1234567|1 Test Street|1990-01-01|123-456-789/);
    expect(slim).toMatchObject({ id: "m1", displayName: "Faye Seller", designation: "SVD", aaNumber: "AAI25090001", parentId: null, status: "active" });
  });

  it("leaves a member with no seller profile untouched and does not change the source record", () => {
    const staffOnly = { ...member, sellerProfile: undefined } as OrgMember;
    expect(slimMemberForList(staffOnly)).toBe(staffOnly);
    slimMemberForList(member);
    expect(member.sellerProfile).toBe(profile);
  });

  it("tells a full profile from a list profile", () => {
    expect(hasFullSellerProfile(member)).toBe(true);
    expect(hasFullSellerProfile(slimMemberForList(member))).toBe(false);
    expect(hasFullSellerProfile({ sellerProfile: undefined })).toBe(false);
  });
});
