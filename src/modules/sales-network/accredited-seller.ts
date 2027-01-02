import { isValidTierCode, type VipTierCode } from "@/modules/vip/types";
import { humanize } from "@/shared/lib/humanize";
import { hasOperationPermission } from "@/modules/identity/permissions";
import type { DevIdentity } from "@/modules/identity/types";
import type { BusinessAddress, Designation } from "@/modules/organization/types";
import {
  addOneYear,
  formatManilaDateParts,
  parseManilaDateOnly,
} from "@/modules/accreditation/dates";
import { validatePersonName, validateMiddleName, validateSuffix } from "@/shared/forms/validation/person-name";
import {
  validateEmailAddress,
  validateFacebook,
  validateLandline,
  validateMobileNumber,
} from "@/shared/forms/validation/contact";
import {
  validateBarangay,
  validateBusinessAddressParts,
  validateBusinessName,
  validateCity,
  validateJobPosition,
  validatePostalCode,
  validateProvince,
  validateStreet,
  validateTeamName,
} from "@/shared/forms/validation/address";
import { validateGovIdNumber, validateTinNumber } from "@/shared/forms/validation/identification";
import { validateDateString, validatePastDate } from "@/shared/forms/validation/dates";

export type AccreditedSellerMode = "IST" | "OST";

export type SellerIdentityKind = "new" | "existing";

export type AaIssuanceMethod = "automatic" | "manual";

/** Requested Accreditation Status labels; creation completes Pending or Accredited. Cancelled applies to existing Pending records via the Members table. */
export type AccreditationFormStatus = "pending" | "accredited" | "cancel" | "expired";

export const ACCREDITATION_STATUS_OPTIONS: ReadonlyArray<{ value: AccreditationFormStatus; label: string }> = [
  { value: "pending", label: "Pending" },
  { value: "accredited", label: "Accredited" },
  { value: "cancel", label: "Cancelled" },
  { value: "expired", label: "Expired" },
];

/** Program Category labels with stable internal keys. Seed and fallback of the admin-managed list (Settings, Lists). */
export const PROGRAM_CATEGORY_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "vip_privilege_card_holder", label: "VIP Privilege Card Holder" },
  { value: "non_vip_client", label: "Non-VIP Client" },
  { value: "future_vip_privilege_card_holder", label: "Future VIP Privilege Card Holder" },
];

/** A Non-VIP Client holds no VIP card, so it carries no card level (owner decision, 2026-12-06). */
export const NON_VIP_PROGRAM_CATEGORY = "non_vip_client";

export function programHasCardLevel(programCategory: string): boolean {
  return programCategory !== NON_VIP_PROGRAM_CATEGORY;
}

/** Non-VIP Client: the level must be empty. Every other category needs a valid tier code. */
export function validateCardLevelForProgram(programCategory: string, level: string, message = "Card level must be valid."): string | null {
  if (!programHasCardLevel(programCategory)) return level ? "A Non-VIP Client has no card level." : null;
  return isValidTierCode(level) ? null : message;
}

/** Shared person-detail option sets used by the Add and Edit seller modals. */
export const GENDER_OPTIONS = [
  { value: "Male", label: "Male" },
  { value: "Female", label: "Female" },
];

export const CIVIL_STATUS_OPTIONS = ["Single", "Married", "Widowed", "Separated", "Divorced"].map((value) => ({
  value,
  label: value,
}));

export const GOV_ID_OPTIONS = [
  "Philippine National ID",
  "Digital National ID",
  "Passport",
  "Driver's License",
  "SSS ID",
  "GSIS ID",
  "UMID",
  "PRC ID",
  "Voter's ID",
  "Postal ID",
  "PhilHealth ID",
  "Pag-IBIG ID",
  "TIN ID",
  "Other",
].map((value) => ({ value, label: value }));

/**
 * Label of a stored category value; pass the managed list so admin-added
 * categories resolve too. An unknown value shows humanized, never as a raw slug.
 */
export function programCategoryLabel(value: string, options: ReadonlyArray<{ value: string; label: string }> = PROGRAM_CATEGORY_OPTIONS): string {
  return options.find((option) => option.value === value)?.label ?? PROGRAM_CATEGORY_OPTIONS.find((option) => option.value === value)?.label ?? humanize(value);
}

export type CreateAccreditedSellerInput = {
  /** Starting password for a new login; the seller must change it at first sign-in. Never stored or audited. */
  initialPassword?: string;
  mode: AccreditedSellerMode;
  sellerIdentity: SellerIdentityKind;
  /** Required when sellerIdentity is "existing": canonical account id. */
  existingAccountId?: string | null;
  /** A cancelled or ended seller returning: reuse this old member's login for a new member and number. */
  returningMemberId?: string | null;
  firstName: string;
  middleName: string;
  noMiddleName: boolean;
  lastName: string;
  /** Optional name suffix (Jr., Sr., II–V); null when absent. */
  suffix?: string | null;
  mobileNumber: string;
  /** Date-only YYYY-MM-DD. */
  dateOfBirth: string;
  email: string;
  /** Ephemeral preview file name only; no binary stored. */
  profilePhotoName?: string | null;
  /** Optional placeholder image URL; object-URL previews must never be persisted. */
  profilePhotoUrl?: string | null;
  street: string;
  province: string;
  city: string;
  barangay: string;
  postalCode: string;
  designation: Designation;
  /** Required Team Name when creating an SVD root; inherited otherwise. */
  teamName?: string | null;
  /** Null only for an SVD root. */
  parentId: string | null;
  /** Date-only YYYY-MM-DD. */
  cardApplicationDate: string;
  programCategory: string;
  vipCardLevel: VipTierCode;
  gender: string;
  civilStatus: string;
  governmentIdType: string;
  governmentIdNumber: string;
  telephone?: string | null;
  facebook?: string | null;
  tin?: string | null;
  businessEmployer?: string | null;
  /** Split employment address; null or all-empty clears it. */
  businessAddress?: BusinessAddress | null;
  jobPosition?: string | null;
  /** Date-only YYYY-MM-DD approved start. */
  approvedStart: string;
  accreditationStatus: AccreditationFormStatus;
  aaMethod: AaIssuanceMethod;
  /** Required when aaMethod is "manual": YYMM + sequence after the fixed prefix. */
  manualAaSuffix?: string;
};

export type AccreditedSellerResult = {
  memberId: string;
  accountId: string;
  accreditationId: string;
  aaNumber: string;
  expiryDate: string;
  /** The saved status: a Clerk's entry stays pending whatever the form asked for. */
  adminStatus: "active" | "pending";
};

/**
 * Entering a seller changes the operator's own access only when it links the operator's own account, or when the operator's
 * visibility comes from the network (no Super Administrator, Administrator or Clerk role) and so can grow with the new member.
 * Anything else leaves the operator's authority as it was, so the protected-cache wipe and session reload can be skipped.
 */
export function sellerEntryMayChangeOwnAccess(identity: DevIdentity, input: Pick<CreateAccreditedSellerInput, "sellerIdentity" | "existingAccountId">): boolean {
  if (input.sellerIdentity === "existing" && input.existingAccountId === identity.id) return true;
  return !hasOperationPermission(identity, "customers.viewAll");
}

/** True for 02-29 starts, whose annual convention is owner-unresolved. */
export function isLeapDayStart(approvedStart: string): boolean {
  const parts = parseManilaDateOnly(approvedStart);
  return parts !== null && parts.month === 2 && parts.day === 29;
}

/** Canonical annual expiry for an approved start; null when unparseable. */
export function calculateApprovedExpiry(approvedStart: string): string | null {
  const parts = parseManilaDateOnly(approvedStart);
  if (!parts) return null;
  return formatManilaDateParts(addOneYear(parts));
}

/**
 * Shared field validation used by the form preview and rechecked inside the
 * repository before anything is committed. Returns the first error or null.
 */
/** `allowedProgramCategories`: active values of the managed list; defaults to the seed values. */
export function validateAccreditedSellerFields(
  input: CreateAccreditedSellerInput,
  allowedProgramCategories: readonly string[] = PROGRAM_CATEGORY_OPTIONS.map((option) => option.value),
): string | null {
  if (input.mode === "IST" && !["SVD", "SSM", "SM"].includes(input.designation)) {
    return "An Internal Seller needs a Sales Vice Director, Senior Sales Manager or Sales Manager position.";
  }
  if (input.mode === "OST" && input.designation !== "OST") {
    return "The Outsourced Seller position is fixed.";
  }
  if (input.sellerIdentity === "existing" && !input.existingAccountId) {
    return "Select an employee account.";
  }
  return (
    validatePersonName(input.firstName, "First name") ??
    validateMiddleName(input.middleName, input.noMiddleName) ??
    validatePersonName(input.lastName, "Last name") ??
    validateSuffix(input.suffix ?? "") ??
    validateMobileNumber(input.mobileNumber) ??
    validatePastDate(input.dateOfBirth, "Birth date", "Birth date cannot be future.") ??
    validateEmailAddress(input.email) ??
    validateStreet(input.street) ??
    validateProvince(input.province) ??
    validateCity(input.city) ??
    validateBarangay(input.barangay) ??
    validatePostalCode(input.postalCode) ??
    validateSponsor(input) ??
    validateDateString(input.cardApplicationDate, "Application date") ??
    validateProgramCategoryValue(input.programCategory, allowedProgramCategories) ??
    validateCardLevelForProgram(input.programCategory, input.vipCardLevel) ??
    validateRequiredText(input.gender, "Gender") ??
    validateRequiredText(input.civilStatus, "Civil Status") ??
    validateGovIdType(input.governmentIdType) ??
    validateGovIdNumber(input.governmentIdNumber, input.governmentIdType) ??
    validateTeamNameForDesignation(input) ??
    validateStartDate(input.approvedStart) ??
    validateAccreditationSelection(input) ??
    validateManualAa(input) ??
    validateOptionalFields(input)
  );
}

function validateSponsor(input: CreateAccreditedSellerInput): string | null {
  if (input.designation === "SVD") return null;
  return input.parentId ? null : "Sponsor is required.";
}

function validateTeamNameForDesignation(input: CreateAccreditedSellerInput): string | null {
  if (input.designation !== "SVD") return null;
  return validateTeamName(input.teamName ?? "", true);
}

function validateProgramCategoryValue(value: string, allowed: readonly string[]): string | null {
  return allowed.includes(value) ? null : "Select a program category.";
}

function validateRequiredText(value: string, label: string): string | null {
  return value.trim() ? null : `${label} is required.`;
}

function validateGovIdType(value: string): string | null {
  return value.trim() ? null : "Government ID type is required.";
}

function validateStartDate(value: string): string | null {
  return validateDateString(value, "Start date") ?? (isLeapDayStart(value) ? "Leap-day starts need policy confirmation." : null);
}

function validateAccreditationSelection(input: CreateAccreditedSellerInput): string | null {
  if (!["pending", "accredited", "cancel", "expired"].includes(input.accreditationStatus)) {
    return "Accreditation Status is required.";
  }
  if (input.accreditationStatus === "cancel") {
    return "Cancelled has no approved mapping.";
  }
  if (input.accreditationStatus === "expired") {
    return "Expired cannot override calculated expiry.";
  }
  return null;
}

function validateManualAa(input: CreateAccreditedSellerInput): string | null {
  if (input.aaMethod !== "manual") return null;
  if (!(input.manualAaSuffix ?? "").trim()) return "Accreditation number required in Manual.";
  return null;
}

function validateOptionalFields(input: CreateAccreditedSellerInput): string | null {
  return (
    validateFacebook(input.facebook ?? "") ??
    validateLandline(input.telephone ?? "") ??
    validateTinNumber(input.tin ?? "") ??
    validateBusinessName(input.businessEmployer ?? "") ??
    validateBusinessAddressParts(input.businessAddress) ??
    validateJobPosition(input.jobPosition ?? "")
  );
}
