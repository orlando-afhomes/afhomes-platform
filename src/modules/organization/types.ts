import type { VipTierCode } from "@/modules/vip/types";
import type { LinkedAccountSummary } from "@/modules/accounts/types";

export type Designation = "SVD" | "SSM" | "SM" | "OST";

export type MemberStatus = "active" | "inactive" | "suspended";

export type OrgMember = {
  id: string;
  displayName: string;
  designation: Designation;
  branchId: string;
  parentId: string | null;
  status: MemberStatus;
  departmentId?: string | null;
  /** Optional link to a system account. Absence means no linked login account. */
  accountId?: string | null;
  /**
   * Human-readable Team Name stored on the SVD root that owns the branch.
   * Non-root members inherit their Team from the root via genealogy; the
   * canonical branch identifier stays in `branchId`.
   */
  teamName?: string | null;
  /** Preserved historical/seeded referral code only. No issuance or generation in Phase 05.2. */
  referralCode?: string | null;
  /** Read-only accreditation eligibility fixture for mock validation. Phase 06 replaces this. */
  mockAccreditationEligible?: boolean;
  /** Read-only mock accreditation number fixture. Phase 06 owns real issuance. */
  aaNumber?: string | null;
  /**
   * Date-only. The day this Internal Seller signed the IST Commission and Clawback Addendum (owner decision 2026-11-22).
   * Automatic payout offsets apply only to this person, and only to clawbacks raised on or after this date. Never set for an OST.
   */
  clawbackAddendumSignedDate?: string | null;
  /**
   * Date-only. The day this Internal Seller's service contract starts (IST service contracts v2.4). The Qualifying Period is that day
   * to one month later, less a day; the Extended Period follows (doc 08 section 15.3). Never set for an OST.
   */
  contractStartDate?: string | null;
  /** Append-only parent/branch relationship history. */
  parentHistory?: Array<{
    previousParentId: string | null;
    newParentId: string | null;
    previousBranchId: string;
    newBranchId: string;
    operation: "create" | "transfer" | "branch-move" | "status";
    actorId: string;
    changedAt: string;
  }>;
  /**
   * Optional seller-profile extension for administratively created IST/OST
   * sellers (owner-approved manual creation). Employment records (Staff) and
   * system accounts stay untouched; the seller affiliation lives here on the
   * canonical member record. No second registry. Sensitive fields in this
   * shape must never be rendered in directory tables, genealogy views, or
   * public projections.
   */
  sellerProfile?: SellerProfile | null;
};

/** Optional employment address, split like the residential address. */
export type BusinessAddress = {
  street: string;
  province: string;
  city: string;
  barangay: string;
  /** Preserved as text so leading zeros survive. */
  postalCode: string;
};

/** Private profile-photo metadata kept on the seller profile; the browser only sees an authenticated URL. */
export type SellerPhotoFile = {
  fileId: string;
  storagePath: string;
  fileName: string;
  size: number;
  contentType: string;
  uploadedAt: string;
  uploadedBy: string;
};

/** Extra seller-application fields captured by manual Add IST/OST creation. */
export type SellerProfile = {
  firstName: string;
  /** Null when the applicant attested they have no middle name. */
  middleName: string | null;
  lastName: string;
  /** Optional name suffix (Jr., Sr., II–V); null when absent. */
  suffix: string | null;
  mobileNumber: string;
  /** Date-only YYYY-MM-DD. */
  dateOfBirth: string;
  email: string;
  /** Original photo file name, kept for display. */
  profilePhotoName: string | null;
  /** Authenticated URL that streams the private photo. */
  profilePhotoUrl?: string | null;
  /** Server-owned file metadata; never used by the browser to reach storage directly. */
  profilePhotoFile?: SellerPhotoFile | null;
  address: {
    street: string;
    province: string;
    city: string;
    barangay: string;
    /** Preserved as text so leading zeros survive. */
    postalCode: string;
  };
  governmentIdType: string;
  governmentIdNumber: string;
  /** Date-only YYYY-MM-DD. Application metadata only. */
  cardApplicationDate: string;
  /** Free-text policy-dependent category; no official registry exists yet. */
  programCategory: string;
  /** Application metadata only; never creates VIP membership or benefits. */
  vipCardLevel: VipTierCode;
  gender: string;
  civilStatus: string;
  telephone: string | null;
  facebook: string | null;
  tin: string | null;
  businessEmployer: string | null;
  businessAddress: BusinessAddress | null;
  jobPosition: string | null;
  /** Creation source label; manual admin creation only in this workflow. */
  sellerSource: "manual-admin";
  /** Date-only YYYY-MM-DD approved start (== original accreditation date). */
  originalAccreditationDate: string;
  /** Date-only YYYY-MM-DD canonical annual expiry. */
  expiryDate: string;
};

export type DepartmentStatus = "active" | "deactivated";

export type Department = {
  id: string;
  name: string;
  code: string;
  description: string;
  headStaffId: string | null;
  status: DepartmentStatus;
};

export type DepartmentRoleStatus = "active" | "deactivated";

export type DepartmentRole = {
  id: string;
  name: string;
  departmentId: string;
  moduleIds: string[];
  status: DepartmentRoleStatus;
  createdAt: string;
  /** Protected Super Admin role: only a Super Administrator may assign, modify, (de)activate, or delete it. */
  isProtected?: boolean;
};

/** A department role with the acting identity's authority over it. */
export type DepartmentRoleOption = DepartmentRole & {
  /** The actor may modify, reactivate, delete, assign, or remove this role. */
  manageable: boolean;
  /** Manageable, active, and in an active department: offered for new assignments. */
  assignable: boolean;
};


/** What the acting identity may do to one staff record. */
export type StaffActionPolicy = {
  canDelete: boolean;
  deleteRestriction: string | null;
  /** Why department and role cannot be changed, or null when they can. */
  assignmentRestriction: string | null;
  /** Why the staff name and email cannot be changed, or null when they can. */
  identityRestriction: string | null;
  linkedAccount: LinkedAccountSummary | null;
};

export type StaffStatus = "active" | "inactive" | "suspended";

export type StaffMember = {
  id: string;
  displayName: string;
  position: string;
  departmentId: string | null;
  /** Primary department role under the Department → Roles → Staff model. */
  departmentRoleId: string | null;
  status: StaffStatus;
  email: string;
  createdAt: string;
  avatarUrl: string | null;
  /** Private avatar metadata stored with the staff profile; used when a staff member becomes a seller. */
  avatarFile?: { fileName?: string | null; contentType?: string | null } | null;
  accountId: string | null;
  /** Optional person-profile fields captured by the Add/Edit staff form. */
  firstName?: string | null;
  /** Optional name prefix (Mr., Ms., Dr., …); null when absent. */
  prefix?: string | null;
  /** Null when the staff member attested they have no middle name. */
  middleName?: string | null;
  lastName?: string | null;
  /** Optional name suffix (Jr., Sr., II–V); null when absent. */
  suffix?: string | null;
  mobileNumber?: string | null;
  street?: string | null;
  province?: string | null;
  city?: string | null;
  barangay?: string | null;
  /** Preserved as text so leading zeros survive. */
  postalCode?: string | null;
  telephone?: string | null;
  facebook?: string | null;
  tin?: string | null;
  gender?: string | null;
  civilStatus?: string | null;
  /** Date-only YYYY-MM-DD; used with the aligned personal details. */
  dateOfBirth?: string | null;
  governmentIdType?: string | null;
  governmentIdNumber?: string | null;
};
