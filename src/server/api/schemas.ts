import { z } from "zod";
import type { PrepareContractInput } from "@/data/contracts/contract-repository";
import type { SubmitPaymentInput } from "@/data/contracts/payment-repository";
import { AUDIT_ENTITY_TYPES, AUDIT_MAX_LATEST, AUDIT_MODULES } from "@/modules/audit/types";
import { TABLE_OCCASIONS } from "@/modules/booking/types";
import { RECEIPT_DECLINE_REASONS } from "@/modules/customer-portal/receipts";
import type { CustomerDraftInput } from "@/modules/customers/types";
import { FOLLOW_UP_RESULTS, type FollowUpResult } from "@/modules/finance/follow-up";
import { PAYMENT_METHODS, PAYMENT_PURPOSES } from "@/modules/finance/types";
import { RECONCILIATION_MEASURES } from "@/modules/reconciliation/rules";
import { isHexColor, isPresetColor } from "@/modules/vip/tier-levels";
import type { TierColorKey } from "@/modules/vip/types";
import { normalizeId } from "@/server/repositories/records";

/** An internal id in either UUID spelling, normalised to the database form. */
export const idField = z.string().refine((value) => normalizeId(value) !== null, "Not a valid id.").transform((value) => normalizeId(value)!);

const text = z.string().max(200);
const optText = text.nullable().optional();
const flatObject = z.record(z.string(), z.union([z.string().max(200), z.boolean(), z.null(), z.array(z.string().max(20))]).optional());
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the date format YYYY-MM-DD.");
const money = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const positiveMoney = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

/** Non-Standard price, number of monthly payments (1 to 12, owner amendment 2026-11-24) and reason. */
const NonStandardTermsBody = z.strictObject({
  priceCentavos: positiveMoney,
  months: z.number().int().min(1).max(12),
  justification: z.string().min(1).max(500),
});

// Unknown keys are refused. The government ID image is uploaded through its own file endpoint.
const customerFields = {
  displayName: text.default(""),
  ownerMemberId: idField.nullable().optional(),
  branchId: text.optional(),
  customerNumber: optText,
  customerIdMode: z.enum(["auto", "manual"]).optional(),
  firstName: optText, middleName: optText, noMiddleName: z.boolean().optional(), lastName: optText, suffix: optText, prefix: optText,
  gender: optText, civilStatus: optText, dateOfBirth: optText, mobileNumber: optText, email: optText,
  address: flatObject.nullable().optional(), officeAddress: flatObject.nullable().optional(),
  governmentIdType: optText, governmentIdNumber: optText, tinNumber: optText,
  citizenship: optText, citizenshipCodes: z.array(z.string().max(10)).max(10).nullable().optional(),
  landline: optText, occupation: optText, businessIndustry: optText, employedPosition: optText,
  vipPlan: z.string().max(20).nullable().optional(), paymentSchemeId: optText, contractClassification: z.enum(["S", "N"]).nullable().optional(),
  supplementaryHolder: flatObject.nullable().optional(),
  recommenderMemberId: idField.nullable().optional(), referrerMemberId: idField.nullable().optional(),
  referralReference: optText, referralDate: dateOnly.nullable().optional(), acquisitionChannel: optText, consentDataPrivacy: z.boolean().optional(), idReceivedCertified: z.boolean().optional(),
};

export const CustomerBody = z.strictObject(customerFields).transform((value) => value as unknown as CustomerDraftInput);

const stagedPrintAddress = z.record(z.string().max(40), z.union([text, z.null(), z.boolean()])).nullable().optional();
export const CustomerPrintDraftBody = z.strictObject({
  ...customerFields,
  address: stagedPrintAddress,
  officeAddress: stagedPrintAddress,
  supplementaryHolder: z.strictObject({
    prefix: optText, firstName: optText, middleName: optText, noMiddleName: z.boolean().optional(),
    lastName: optText, suffix: optText, gender: optText, civilStatus: optText, dateOfBirth: optText,
    mobileNumber: optText, email: optText, address: stagedPrintAddress, officeAddress: stagedPrintAddress,
    governmentIdType: optText, citizenship: optText, tinNumber: optText, landline: optText,
    occupation: optText, businessIndustry: optText, employedPosition: optText,
  }).nullable().optional(),
}).transform((value) => value as unknown as CustomerDraftInput);

export const CustomerCorrectBody = z.strictObject({ ...customerFields, reason: z.string().min(1).max(500) })
  .transform((value) => value as unknown as CustomerDraftInput & { reason: string });

export const CustomerReviewBody = z.strictObject({ reason: z.string().min(1).max(500) });

export const CustomerExportBody = z.strictObject({
  format: z.enum(["xlsx", "csv", "pdf"]),
  count: z.number().int().min(0).max(5_000),
  /** Export only these customers (the ones the page is showing), so the 5,000-row cap applies after the choice. */
  ids: z.array(z.string().max(100)).max(5_000).optional(),
});

export const PrepareContractBody = z.strictObject({
  customerId: idField,
  newPurchaseRequestId: z.string().max(100).optional(),
  schemeId: z.string().min(1).max(100),
  productCode: z.string().max(20).optional(),
  classification: z.enum(["S", "N"]).optional(),
  sellerMemberId: idField.optional(),
  referrerMemberId: idField.nullable().optional(),
  reservationDate: dateOnly.optional(),
  dueDates: z.record(z.string().regex(/^\d+$/), dateOnly.or(z.literal(""))).optional(),
  customerAccepted: z.boolean(),
  nonStandardTerms: NonStandardTermsBody.optional(),
}).transform((value) => value as unknown as PrepareContractInput);

export const UpdateContractBody = z.strictObject({
  dueDates: z.record(z.string().regex(/^\d+$/), dateOnly.or(z.literal(""))).optional(),
  customerAccepted: z.boolean().optional(),
  nonStandardTerms: NonStandardTermsBody.optional(),
});
export const ProposeTermsAmendmentBody = z.strictObject({
  priceCentavos: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  schemeId: z.string().min(1).max(100),
  reason: z.string().min(1).max(500),
  signedReference: z.string().max(200).optional(),
  months: z.number().int().min(1).max(12).optional(),
  dueDates: z.record(z.string().regex(/^\d+$/), dateOnly.or(z.literal(""))).optional(),
  /** Card level change through the amendment workflow, allowed only before a VIP Number exists (doc 05 §13 item 7). */
  productCode: z.string().min(1).max(20).optional(),
});

/** Request a card level change after the VIP Number exists (doc 06 §9.3). */
export const TierChangeBody = z.strictObject({
  productCode: z.string().min(1).max(20),
  schemeId: z.string().min(1).max(100),
  signedReference: z.string().max(200).optional(),
  reason: z.string().min(1).max(500),
  priceCentavos: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  months: z.number().int().min(1).max(12).optional(),
  sellerMemberId: idField.optional(),
  referrerMemberId: idField.nullable().optional(),
});

export const CancellationRequestBody = z.strictObject({
  ground: z.enum(["non_payment", "false_information", "voluntary_withdrawal"]),
  reason: z.string().min(1).max(500),
});

export const CancellationDecisionBody = z.strictObject({
  decision: z.enum(["confirm", "decline"]),
  reason: z.string().min(1).max(500),
});

export const ReferenceBody = z.strictObject({ reference: z.string().min(1).max(200) });

export const SaleCommissionCorrectionBody = z.strictObject({
  referrerMemberId: idField.nullable().optional(),
  dscRateBp: z.number().int().min(0).max(10_000).optional(),
  driRateBp: z.number().int().min(0).max(10_000).optional(),
  reason: z.string().min(1).max(500),
});

/** The Director-style status change for a sale (Commission System User Manual; doc 08 §14.1). */
export const SaleStatusChangeBody = z.strictObject({
  status: z.enum(["rescinded", "downgraded"]),
  reason: z.string().min(1).max(500),
});

// ---------------------------------------------------------------- finance lifecycle (F5)
const paymentMethod = z.enum(PAYMENT_METHODS as unknown as [string, ...string[]]);
const paymentPurpose = z.enum(PAYMENT_PURPOSES as unknown as [string, ...string[]]);

export const PaymentResubmitBody = z.strictObject({
  purpose: paymentPurpose.optional(),
  amountCentavos: positiveMoney.optional(),
  method: paymentMethod.optional(),
  paidDate: dateOnly.optional(),
  referenceNo: z.string().max(60).nullable().optional(),
  documentNo: z.string().max(60).nullable().optional(),
  evidenceFileName: z.string().max(200).nullable().optional(),
  bankId: z.string().max(60).nullable().optional(),
});

export const PaymentAdjustBody = z.strictObject({
  kind: z.enum(["reversal", "refund"]),
  amountCentavos: positiveMoney,
  reason: z.string().min(1).max(500),
});

export const UnmatchedReceiptBody = z.strictObject({
  amountCentavos: positiveMoney,
  method: paymentMethod,
  paidDate: dateOnly,
  orNumber: z.string().min(1).max(60),
  reason: z.string().min(1).max(500),
  evidenceFileName: z.string().max(200).nullable().optional(),
});

export const MatchUnmatchedBody = z.strictObject({
  contractId: idField,
  purpose: paymentPurpose,
  note: z.string().max(500).nullable().optional(),
});

const monthField = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use the month format YYYY-MM.");

export const ClosedMonthBody = z.strictObject({ month: monthField });

// ---------------------------------------------------------------- F8: audit read and reconciliation
/** Audit history filters and paging (doc 12 section 19). Unknown fields are refused. */
export const AuditQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(AUDIT_MAX_LATEST).default(25),
  latest: z.literal("true").transform(() => true).optional(),
  module: z.enum(AUDIT_MODULES).optional(),
  entityType: z.enum(AUDIT_ENTITY_TYPES).optional(),
  action: z.string().min(1).max(120).optional(),
  actorId: z.string().min(1).max(120).optional(),
  entityId: z.string().min(1).max(120).optional(),
  from: z.string().min(1).max(40).optional(),
  to: z.string().min(1).max(40).optional(),
  surface: z.enum(["activity", "security"]).optional(),
});

/** Preview and purge also accept ticked Audit Log rows. */
const deletableType = z.enum(["customer", "receipt", "sale", "member", "staff", "audit", "department", "role", "account", "tierLevel", "product", "outlet", "referenceEntry", "igpUnit", "igpProject"]);
export const DataCleanupRecordsDeleteBody = z.strictObject({ ids: z.array(idField).max(500).optional(), all: z.boolean().optional() });
export const DataCleanupPreviewBody = z.strictObject({
  type: deletableType,
  customerId: idField.optional(),
  paymentId: idField.optional(),
  saleId: idField.optional(),
  memberId: idField.optional(),
  staffId: idField.optional(),
  departmentId: idField.optional(),
  roleId: idField.optional(),
  accountId: idField.optional(),
  tierLevelId: z.string().min(1).max(120).optional(),
  productCode: z.string().min(1).max(20).optional(),
  outletId: z.string().min(1).max(120).optional(),
  referenceEntryId: z.string().min(1).max(120).optional(),
  igpUnitId: idField.optional(),
  igpProjectId: idField.optional(),
  ids: z.array(idField).max(50).optional(),
});
export const DataCleanupPurgeBody = z.strictObject({
  type: deletableType,
  customerId: idField.optional(),
  paymentId: idField.optional(),
  saleId: idField.optional(),
  memberId: idField.optional(),
  staffId: idField.optional(),
  departmentId: idField.optional(),
  roleId: idField.optional(),
  accountId: idField.optional(),
  tierLevelId: z.string().min(1).max(120).optional(),
  productCode: z.string().min(1).max(20).optional(),
  outletId: z.string().min(1).max(120).optional(),
  referenceEntryId: z.string().min(1).max(120).optional(),
  igpUnitId: idField.optional(),
  igpProjectId: idField.optional(),
  ids: z.array(idField).max(50).optional(),
  confirmation: z.string().min(1).max(200),
  reason: z.string().min(1).max(500),
});

/** One reconciliation decision: the company-spreadsheet total against the live total (doc 11 section 26). */
export const ReconciliationRecordBody = z.strictObject({
  period: monthField,
  measure: z.enum(RECONCILIATION_MEASURES),
  workbookCentavos: money,
  decision: z.enum(["signed_off", "explained_variance"]),
  reason: z.string().trim().max(500).optional(),
});

export const ReconciliationPeriodQuery = z.strictObject({ period: monthField });
export const ReconciliationMonthQuery = z.strictObject({ month: monthField });

export const SubmitPaymentBody = z.strictObject({
  contractId: idField,
  purpose: z.enum(PAYMENT_PURPOSES as unknown as [string, ...string[]]),
  amountCentavos: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  method: z.enum(PAYMENT_METHODS as unknown as [string, ...string[]]),
  paidDate: dateOnly,
  documentNo: z.string().max(100).nullable().optional(),
  evidenceFileName: z.string().max(200).nullable().optional(),
  bankId: z.string().max(100).nullable().optional(),
}).transform((value) => value as unknown as SubmitPaymentInput);

export const VerifyPaymentBody = z.strictObject({ exceptionReason: z.string().max(500).optional() }).default({});

/** IR-4B0E: optional search, status filter, sort and 1-based offset page for the directory lists; without `page` the cursor read is unchanged. */
const ListExtras = {
  page: z.coerce.number().int().min(1).max(100_000).optional(),
  q: z.string().trim().max(80).optional(),
  status: z.string().max(40).optional(),
  sort: z.string().max(30).optional(),
  dir: z.enum(["asc", "desc"]).optional(),
  contractId: idField.optional(),
  customerId: idField.optional(),
  submittedBy: z.literal("me").optional(),
  owner: z.literal("me").optional(),
  seller: z.literal("me").optional(),
  scope: z.enum(["all", "mine", "referred", "team"]).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
};
export const CustomerListQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50), after: idField.optional(), ...ListExtras });
/** Date range (and optional sales scope) of a summary request; `today` is never read from the client. */
export const SummaryQuery = z.object({
  from: dateOnly,
  to: dateOnly,
  scope: z.enum(["all", "mine", "referred", "team"]).optional(),
}).refine((value) => value.from <= value.to, "The start date must not be after the end date.");
export const CollectionsQuery = z.object({ from: dateOnly, to: dateOnly }).refine((value) => value.from <= value.to, "The start date must not be after the end date.");

/** Months of the Teams report, at most five years. */
export const TeamsQuery = CollectionsQuery.refine((value) => Number(value.to.slice(0, 4)) - Number(value.from.slice(0, 4)) < 5, "Choose a range of at most five years.");

/** Paging for lists of views: up to 500 per page, cursor = the last id of the previous page. */
export const PageQuery = z.object({ limit: z.coerce.number().int().min(1).max(500).default(100), after: idField.optional(), ...ListExtras });

/** One report export audit event: name, format, range and row count only, never row data. */
export const ReportExportBody = z.strictObject({
  report: z.string().min(1).max(120),
  format: z.enum(["xlsx", "csv", "pdf", "png"]),
  range: z.object({ from: dateOnly, to: dateOnly }).refine((value) => value.from <= value.to, "The start date must not be after the end date.").nullable(),
  rowCount: z.number().int().min(0).max(100_000),
});

// ---------------------------------------------------------------- organization (F1)
const orgName = z.string().min(1).max(120);
const orgEmail = z.string().min(3).max(200);
const profileFields = {
  firstName: optText, prefix: optText, middleName: optText, lastName: optText, suffix: optText,
  mobileNumber: optText, street: optText, province: optText, city: optText, barangay: optText,
  postalCode: optText, telephone: optText, facebook: optText, tin: optText, gender: optText,
  civilStatus: optText, dateOfBirth: dateOnly.optional(), governmentIdType: optText, governmentIdNumber: optText,
};

export const DepartmentBody = z.strictObject({
  name: orgName,
  code: z.string().max(20).optional(),
  description: z.string().max(500).optional(),
  headStaffId: idField.nullable().optional(),
  status: z.enum(["active", "deactivated"]).optional(),
});
export const DepartmentPatch = DepartmentBody.partial();

/** A user-created direct-access role: name plus the full crud:/op: grant list. */
const customRoleGrants = z.array(z.string().max(80)).max(400);
export const CustomRoleBody = z.strictObject({
  name: orgName,
  grants: customRoleGrants,
  status: z.enum(["active", "deactivated"]).optional(),
});
export const CustomRolePatch = z.strictObject({
  name: orgName.optional(),
  grants: customRoleGrants.optional(),
  status: z.enum(["active", "deactivated"]).optional(),
  version: z.number().int().min(0),
  confirmNoHolder: z.boolean().optional(),
});

/** One built-in role grid: the full box and special-permission list, with the version it was read at. */
export const RoleAccessDecisionBody = z.strictObject({
  decision: z.enum(["approve", "reject"]),
});

export const SystemRoleAccessBody = z.strictObject({
  grants: z.array(z.string().max(80)).max(400),
  version: z.number().int().min(0),
  confirmNoHolder: z.boolean().optional(),
});

/** Starting password an administrator sets for a new login; the person must change it at first sign-in. */
const initialPassword = z.string().min(12).max(128);

export const StaffBody = z.strictObject({
  displayName: orgName,
  position: z.string().max(120),
  departmentId: idField.nullable().optional(),
  email: orgEmail,
  avatarUrl: z.string().max(500).nullable().optional(),
  accountId: idField.nullable().optional(),
  provisionPendingAccount: z.boolean().optional(),
  initialPassword: initialPassword.optional(),
  systemRoleIds: z.array(z.string().max(80)).max(20).optional(),
  ...profileFields,
});
export const StaffPatch = z.strictObject({
  displayName: orgName.optional(),
  position: z.string().max(120).optional(),
  departmentId: idField.nullable().optional(),
  email: orgEmail.optional(),
  avatarUrl: z.string().max(500).nullable().optional(),
  accountId: idField.nullable().optional(),
  ...profileFields,
});

export const AccountBody = z.strictObject({
  displayName: orgName,
  email: orgEmail,
  roleIds: z.array(z.string().max(80)).max(20),
  departmentId: idField.nullable().optional(),
  initialPassword: initialPassword.optional(),
});
export const AccountPatch = z.strictObject({
  displayName: orgName.optional(),
  email: orgEmail.optional(),
  departmentId: idField.nullable().optional(),
});
export const AccountRoleBody = z.strictObject({ role: z.string().min(1).max(80) });
export const AccountStatusBody = z.strictObject({ status: z.enum(["pending", "active", "suspended", "deactivated"]) });
export const StaffStatusBody = z.strictObject({ status: z.enum(["active", "suspended", "deactivated"]) });

// ---------------------------------------------------------------- sales network (F2)
const designation = z.enum(["SVD", "SSM", "SM", "OST"]);
const salesStatus = z.enum(["active", "inactive", "suspended"]);

export const MemberBody = z.strictObject({
  displayName: orgName,
  designation,
  parentId: idField.nullable(),
  branchId: z.string().max(100).optional(),
  status: salesStatus.optional(),
  accountId: idField.nullable().optional(),
  aaNumber: z.string().max(20).nullable().optional(),
  mockAccreditationEligible: z.boolean().optional(),
  teamName: z.string().max(120).nullable().optional(),
});

const businessAddressBody = z.strictObject({
  street: z.string().max(200),
  province: z.string().max(120),
  city: z.string().max(120),
  barangay: z.string().max(120),
  postalCode: z.string().max(20),
});

export const MemberPatch = z.strictObject({
  displayName: orgName.optional(),
  firstName: z.string().max(120).optional(),
  middleName: z.string().max(120).nullable().optional(),
  noMiddleName: z.boolean().optional(),
  lastName: z.string().max(120).optional(),
  suffix: z.string().max(20).nullable().optional(),
  mobileNumber: z.string().max(30).optional(),
  dateOfBirth: dateOnly.optional(),
  email: orgEmail.optional(),
  street: z.string().max(200).optional(),
  province: z.string().max(120).optional(),
  city: z.string().max(120).optional(),
  barangay: z.string().max(120).optional(),
  postalCode: z.string().max(20).optional(),
  telephone: z.string().max(30).nullable().optional(),
  facebook: z.string().max(200).nullable().optional(),
  tin: z.string().max(30).nullable().optional(),
  businessEmployer: z.string().max(200).nullable().optional(),
  businessAddress: businessAddressBody.nullable().optional(),
  jobPosition: z.string().max(120).nullable().optional(),
  gender: z.string().max(30).optional(),
  civilStatus: z.string().max(30).optional(),
  governmentIdType: z.string().max(60).optional(),
  governmentIdNumber: z.string().max(60).optional(),
  cardApplicationDate: dateOnly.optional(),
  programCategory: z.string().max(60).optional(),
  vipCardLevel: z.string().max(10).optional(),
});

export const MemberTransferBody = z.strictObject({
  newParentId: idField.nullable(),
  designation: designation.optional(),
  teamName: z.string().max(120).nullable().optional(),
});

export const MemberStatusBody = z.strictObject({ status: salesStatus });

export const SeatVacancyBody = z.strictObject({ holderEndDate: dateOnly });
export const FillVacancyBody = z.strictObject({ method: z.enum(["promotion", "transfer"]), filledOn: dateOnly, newHolderMemberId: idField });

export const ApplicantBody = z.strictObject({
  firstName: z.string().max(120), middleName: z.string().max(120), noMiddleName: z.boolean(), lastName: z.string().max(120), suffix: z.string().max(20),
  mobileNumber: z.string().max(30), email: orgEmail, dateOfBirth: dateOnly,
  street: z.string().max(200), province: z.string().max(120), city: z.string().max(120), barangay: z.string().max(120), postalCode: z.string().max(20),
});

export const RegistrationBody = z.strictObject({ referralCode: z.string().min(1).max(60), applicant: ApplicantBody });
export const ResubmitBody = z.strictObject({ applicant: ApplicantBody });

export const RegistrationCompletionBody = z.strictObject({
  gender: z.string().max(30), civilStatus: z.string().max(30), governmentIdType: z.string().max(60), governmentIdNumber: z.string().max(60),
  cardApplicationDate: dateOnly, programCategory: z.string().max(60), vipCardLevel: z.string().max(10), profilePhotoName: z.string().max(200),
});

export const DecisionBody = z.strictObject({ reason: z.string().min(1).max(500) });
export const ApproveRegistrationBody = z.strictObject({ approvedStart: dateOnly });
export const AccreditationIssueBody = z.strictObject({ memberId: idField });
export const AccreditationStatusBody = z.strictObject({
  requested: z.enum(["pending", "active", "cancel", "expired"]),
  expectedPrevious: z.enum(["pending", "active", "suspended", "revoked", "cancelled"]).optional(),
  reason: z.string().max(500).optional(),
});
export const AccreditationRenewBody = z.strictObject({ renewalDate: dateOnly.optional(), expectedAaNumber: z.string().max(20).optional() });
export const AccreditationSuspendBody = z.strictObject({
  startDate: dateOnly,
  reason: z.string().min(1).max(500),
  expectedPrevious: z.enum(["pending", "active", "suspended", "revoked", "cancelled"]).optional(),
});
export const AccreditationLiftSuspensionBody = z.strictObject({
  liftDate: dateOnly,
  reason: z.string().min(1).max(500),
  expectedPrevious: z.enum(["pending", "active", "suspended", "revoked", "cancelled"]).optional(),
});
export const AccreditationEndBody = z.strictObject({
  kind: z.enum(["resigned", "terminated"]),
  endDate: dateOnly,
  reason: z.string().min(1).max(500),
  expectedPrevious: z.enum(["pending", "active", "suspended", "revoked", "cancelled"]).optional(),
});
export const AccreditationDateCorrectionBody = z.strictObject({
  correctedDate: dateOnly,
  expectedOriginalDate: dateOnly.optional(),
  reason: z.string().min(1).max(500),
});

// ---------------------------------------------------------------- settings content
export const ReferenceEntryBody = z.strictObject({ list: z.enum(["program-category", "gov-id-type", "bank"]), label: z.string().min(1).max(80) });
export const ReferenceEntryPatch = z.strictObject({ label: z.string().min(1).max(80).optional(), status: z.enum(["active", "inactive"]).optional() });
export const OutletBody = z.strictObject({ name: z.string().min(1).max(80), type: z.enum(["accommodation", "restaurant", "spa", "shop", "other"]) });
export const OutletPatch = z.strictObject({ name: z.string().min(1).max(80).optional(), type: z.enum(["accommodation", "restaurant", "spa", "shop", "other"]).optional(), status: z.enum(["active", "inactive"]).optional() });
export const ExperienceBody = z.strictObject({
  title: z.string().min(1).max(120),
  slug: z.string().min(1).max(60),
  category: z.string().max(60),
  summary: z.string().min(1).max(240),
  status: z.string().max(40),
  statusTone: z.enum(["progress", "upcoming", "live"]),
  imageSrc: z.string().min(1).max(500),
  imageAlt: z.string().min(1).max(200),
  overview: z.string().min(1).max(600),
  highlights: z.array(z.strictObject({ title: z.string().min(1).max(80), text: z.string().min(1).max(300) })).max(20),
});
export const ExperiencePublishBody = z.strictObject({ published: z.boolean() });
export const DealApprovalBody = z.strictObject({ approvalReference: z.string().max(200).optional() });

// ---------------------------------------------------------------- catalog (F4)
const tierCodeMap = z.record(z.string().max(10), z.string().max(10));
const tierCodeAmounts = z.record(z.string().max(10), money);
const tierCodeCounts = z.record(z.string().max(10), z.number().int().min(1).max(60));

const tierColorKey = z.custom<TierColorKey>(
  (value) => typeof value === "string" && (isPresetColor(value) || isHexColor(value)),
  "Choose a color or enter a six-digit hex color.",
);

export const TierLevelBody = z.strictObject({
  name: z.string().min(1).max(80),
  colorKey: tierColorKey,
  sortOrder: z.number().int().min(1).max(1000).optional(),
});

export const TierLevelPatch = z.strictObject({
  name: z.string().min(1).max(80).optional(),
  colorKey: tierColorKey.optional(),
  sortOrder: z.number().int().min(1).max(1000).optional(),
  status: z.enum(["active", "inactive"]).optional(),
});

const productTermFields = {
  name: z.string().min(1).max(120),
  tierLevelId: z.string().min(1).max(100),
  priceCentavos: positiveMoney,
  validityYears: z.number().int().min(1).max(50),
  earningCycles: z.number().int().min(1).max(50),
  vipDiscountPercent: z.number().int().min(0).max(100),
  lifetimePoints: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  pointsPerCycle: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  weekdayPointsPerCycle: money,
  weekendPointsPerCycle: money,
  minSpendPerCycleCentavos: money,
  supplementaryHolders: z.number().int().min(0).max(20),
};

export const ProductBody = z.strictObject({
  code: z.string().min(1).max(10),
  ...productTermFields,
  description: z.string().max(500).nullable().optional(),
  benefitsSummary: z.string().max(500).nullable().optional(),
  imageUrl: z.string().max(500).nullable().optional(),
  imageFileName: z.string().max(200).nullable().optional(),
  publiclyListed: z.boolean().optional(),
});

export const ProductPatch = z.strictObject({
  name: productTermFields.name.optional(),
  tierLevelId: productTermFields.tierLevelId.optional(),
  priceCentavos: productTermFields.priceCentavos.optional(),
  validityYears: productTermFields.validityYears.optional(),
  earningCycles: productTermFields.earningCycles.optional(),
  vipDiscountPercent: productTermFields.vipDiscountPercent.optional(),
  lifetimePoints: productTermFields.lifetimePoints.optional(),
  pointsPerCycle: productTermFields.pointsPerCycle.optional(),
  weekdayPointsPerCycle: productTermFields.weekdayPointsPerCycle.optional(),
  weekendPointsPerCycle: productTermFields.weekendPointsPerCycle.optional(),
  minSpendPerCycleCentavos: productTermFields.minSpendPerCycleCentavos.optional(),
  supplementaryHolders: productTermFields.supplementaryHolders.optional(),
  description: z.string().max(500).nullable().optional(),
  benefitsSummary: z.string().max(500).nullable().optional(),
  imageUrl: z.string().max(500).nullable().optional(),
  imageFileName: z.string().max(200).nullable().optional(),
  publiclyListed: z.boolean().optional(),
  status: z.enum(["active", "retired"]).optional(),
  priceStatus: z.enum(["contract_stated", "conflict"]).optional(),
});

export const PaymentSchemeBody = z.strictObject({
  label: z.string().min(1).max(120),
  paymentCode: z.string().max(10).nullable().optional(),
  paymentCodeByTier: tierCodeMap.optional(),
  applicableTiers: z.array(z.string().max(10)).max(50).optional(),
  reservationCentavos: positiveMoney.nullable().optional(),
  installmentCount: z.number().int().min(1).max(60).nullable().optional(),
  installmentCentavosByTier: tierCodeAmounts.optional(),
  priceCentavosByTier: tierCodeAmounts.optional(),
  installmentCountByTier: tierCodeCounts.optional(),
  downPaymentBasisPoints: z.number().int().min(1).max(9_999).nullable().optional(),
  availability: z.enum(["available", "unavailable"]).optional(),
});

export const PaymentSchemePatch = z.strictObject({
  label: z.string().min(1).max(120).optional(),
  paymentCode: z.string().max(10).nullable().optional(),
  paymentCodeByTier: tierCodeMap.optional(),
  applicableTiers: z.array(z.string().max(10)).max(50).optional(),
  reservationCentavos: positiveMoney.nullable().optional(),
  installmentCount: z.number().int().min(1).max(60).nullable().optional(),
  installmentCentavosByTier: tierCodeAmounts.optional(),
  priceCentavosByTier: tierCodeAmounts.optional(),
  installmentCountByTier: tierCodeCounts.optional(),
  downPaymentBasisPoints: z.number().int().min(1).max(9_999).nullable().optional(),
  availability: z.enum(["available", "unavailable"]).optional(),
});

export const ReasonBody = z.strictObject({ reason: z.string().min(1).max(500) });

// ---------------------------------------------------------------- property sales (IGP; F4)
const igpPayment = z.strictObject({
  amountCentavos: positiveMoney,
  method: z.enum(PAYMENT_METHODS as unknown as [string, ...string[]]),
  paidDate: dateOnly,
  documentNo: optText,
});

const igpIntake = {
  projectId: idField,
  unitId: idField,
  priceCentavos: positiveMoney,
  scheme: z.enum(["C", "T"]),
  termMonths: z.number().int().min(1).max(36),
  clauses: z.enum(["S", "N"]),
  sellerMemberId: idField,
  referrerMemberId: idField.nullable(),
  referralDate: dateOnly.nullable().optional(),
  entry: z.enum(["reservation", "cts"]),
  date: dateOnly,
};

const cashTermMonths = (value: { scheme: string; termMonths: number }, ctx: z.RefinementCtx) => {
  if (value.scheme === "C" && value.termMonths !== 1) ctx.addIssue({ code: "custom", path: ["termMonths"], message: "Cash uses one month." });
};

const IgpRecordBody = z.strictObject({ customerId: idField, ...igpIntake, payment: igpPayment }).superRefine(cashTermMonths);

const IgpReissueBody = z.strictObject({
  projectId: idField,
  unitId: idField,
  priceCentavos: positiveMoney,
  scheme: z.enum(["C", "T"]),
  termMonths: z.number().int().min(1).max(36),
  clauses: z.enum(["S", "N"]),
  date: dateOnly,
  reason: z.string().min(1).max(500),
}).superRefine(cashTermMonths);

const IgpCorrectBody = z.strictObject({
  priceCentavos: positiveMoney,
  referrerMemberId: idField.nullable(),
  referralDate: dateOnly.nullable().optional(),
  reason: z.string().min(1).max(500),
});

const IgpSubmitReceiptBody = z.strictObject({
  saleId: idField,
  purpose: z.enum(["down_payment", "installment", "full"]),
  amountCentavos: positiveMoney,
  method: z.enum(PAYMENT_METHODS as unknown as [string, ...string[]]),
  paidDate: dateOnly,
  documentNo: optText,
});

export const IgpActionBody = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("record"), input: IgpRecordBody }),
  z.strictObject({ type: z.literal("submitReceipt"), ...IgpSubmitReceiptBody.shape }),
  z.strictObject({ type: z.literal("verifyReceipt"), saleId: idField, receiptId: idField }),
  z.strictObject({ type: z.literal("rejectReceipt"), saleId: idField, receiptId: idField, reason: z.string().min(1).max(500) }),
  z.strictObject({ type: z.literal("accredit"), memberId: idField, number: z.string().min(1).max(20), approvedDate: dateOnly }),
  z.strictObject({ type: z.literal("threshold"), basisPoints: z.number().int().positive().max(10_000), reason: z.string().min(1).max(500) }),
  z.strictObject({ type: z.literal("grantTierRules"), rules: z.array(z.strictObject({ tier: z.string().min(1).max(10), minPriceCentavos: positiveMoney })).min(1).max(20), reason: z.string().min(1).max(500) }),
  z.strictObject({ type: z.literal("approve"), id: idField }),
  z.strictObject({ type: z.literal("default"), id: idField, reason: z.string().min(1).max(500) }),
  z.strictObject({ type: z.literal("cancel"), id: idField, refundCentavos: money, refundDate: dateOnly.nullable(), reason: z.string().min(1).max(500) }),
  z.strictObject({ type: z.literal("reissue"), id: idField, input: IgpReissueBody }),
  z.strictObject({ type: z.literal("correct"), id: idField, input: IgpCorrectBody }),
  z.strictObject({ type: z.literal("createCommissions"), id: idField, reason: z.string().min(1).max(500) }),
  z.strictObject({ type: z.literal("document"), id: idField, key: z.enum(["reservation", "cts", "goodwill_grant", "deed", "formal_grant", "lease", "spa"]), signedDate: dateOnly, signers: z.string().min(1).max(200) }),
]);

export const IgpProjectBody = z.strictObject({ name: z.string().min(1).max(80), location: z.string().max(80).optional() });
export const IgpProjectPatch = z.strictObject({ name: z.string().min(1).max(80).optional(), location: z.string().max(80).optional(), status: z.enum(["active", "inactive"]).optional() });
export const IgpUnitBody = z.strictObject({ projectId: idField, unitOrLot: z.string().min(1).max(40), propertyOwner: z.string().min(1).max(80) });
export const IgpUnitPatch = z.strictObject({ unitOrLot: z.string().min(1).max(40).optional(), propertyOwner: z.string().min(1).max(80).optional(), status: z.enum(["active", "inactive"]).optional() });

export const AccreditedSellerBody = z.strictObject({
  mode: z.enum(["IST", "OST"]),
  sellerIdentity: z.enum(["new", "existing"]),
  existingAccountId: idField.nullable().optional(),
  returningMemberId: idField.nullable().optional(),
  firstName: z.string().max(120), middleName: z.string().max(120), noMiddleName: z.boolean(), lastName: z.string().max(120), suffix: z.string().max(20).nullable().optional(),
  mobileNumber: z.string().max(30), dateOfBirth: dateOnly, email: orgEmail,
  profilePhotoName: z.string().max(200).nullable().optional(), profilePhotoUrl: z.string().max(500).nullable().optional(),
  street: z.string().max(200), province: z.string().max(120), city: z.string().max(120), barangay: z.string().max(120), postalCode: z.string().max(20),
  designation, teamName: z.string().max(120).nullable().optional(), parentId: idField.nullable(),
  cardApplicationDate: dateOnly, programCategory: z.string().max(60), vipCardLevel: z.string().max(10),
  gender: z.string().max(30), civilStatus: z.string().max(30), governmentIdType: z.string().max(60), governmentIdNumber: z.string().max(60),
  telephone: z.string().max(30).nullable().optional(), facebook: z.string().max(200).nullable().optional(), tin: z.string().max(30).nullable().optional(),
  businessEmployer: z.string().max(200).nullable().optional(), businessAddress: businessAddressBody.nullable().optional(), jobPosition: z.string().max(120).nullable().optional(),
  approvedStart: dateOnly, accreditationStatus: z.enum(["pending", "accredited", "cancel", "expired"]), aaMethod: z.enum(["automatic", "manual"]), manualAaSuffix: z.string().max(20).optional(),
  initialPassword: initialPassword.optional(),
});

// ---------------------------------------------------------------- F6: commissions
const MONTH = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use the month format YYYY-MM.");
const AllowanceStretchBody = z.strictObject({
  days: z.number().int().min(0).max(31),
  teamTcpCentavos: money,
  collectionsCentavos: money,
  assumedCreditCentavos: money,
});
const WorkbookTotals = z.strictObject({ baCentavos: money, paCentavos: money, pbCentavos: money });

// Owner decision, 2026-12-02: a single commission rate cannot exceed 100%.
const commissionRateBp = z.number().int().min(0).max(10_000);
export const CommissionRateBody = z.strictObject({
  memberId: idField, product: z.enum(["VIP", "IGP"]), role: z.enum(["DSC", "DRI"]),
  rateBp: commissionRateBp,
  reason: z.string().max(500).optional(),
});
export const CommissionRateRemoveBody = z.strictObject({
  memberId: idField, product: z.enum(["VIP", "IGP"]), role: z.enum(["DSC", "DRI"]),
  reason: z.string().max(500).optional(),
});
const commissionRatePeriodFields = {
  product: z.enum(["VIP", "IGP"]), designation: z.enum(["SVD", "SSM", "SM", "OST"]), role: z.enum(["DSC", "DRI"]),
  rateBp: commissionRateBp, effectiveFrom: dateOnly, effectiveUntil: dateOnly.nullable(),
  reason: z.string().max(500).optional(),
};
export const CommissionRatePeriodBody = z.strictObject(commissionRatePeriodFields);
export const CommissionRatePeriodEditBody = z.strictObject({ ...commissionRatePeriodFields, version: z.number().int().min(1) });
export const CommissionRatePeriodRemoveBody = z.strictObject({ version: z.number().int().min(1), reason: z.string().max(500).optional() });
const ratePairOf = <T extends z.ZodType>(item: T) => z.array(item).length(2);
const ratePairKey = { id: idField, version: z.number().int().min(1) };
export const CommissionRatePairEditBody = z.strictObject({
  periods: ratePairOf(z.strictObject({ ...ratePairKey, rateBp: commissionRateBp })),
  effectiveFrom: dateOnly, effectiveUntil: dateOnly.nullable(), reason: z.string().max(500).optional(),
});
export const CommissionRatePairRemoveBody = z.strictObject({ periods: ratePairOf(z.strictObject(ratePairKey)), reason: z.string().max(500).optional() });
export const ClawbackAddendumBody = z.strictObject({ memberId: idField, signedDate: dateOnly.nullable() });
export const ContractStartBody = z.strictObject({ memberId: idField, startDate: dateOnly.nullable() });
export const PreparePayoutListBody = z.strictObject({ month: MONTH });
export const DuplicateCheckBody = z.strictObject({
  customerId: idField.optional(),
  fields: z.strictObject({
    firstName: text.optional(), lastName: text.optional(), dateOfBirth: optText, mobileNumber: optText, email: optText, governmentIdType: optText, governmentIdNumber: optText,
  }).optional(),
}).refine((value) => value.customerId || value.fields, "Choose a customer or type the details.");
export const FollowUpBody = z.strictObject({
  contactDate: dateOnly, result: z.enum(FOLLOW_UP_RESULTS.map((item) => item.value) as [FollowUpResult, ...FollowUpResult[]]),
  note: z.string().max(1000).default(""), nextCallDate: dateOnly.nullable().default(null),
});
export const RefundPaidBody = z.strictObject({ date: dateOnly, method: z.string().min(1).max(40), reference: z.string().min(1).max(200) });
export const ClawbackRecoveryBody = z.strictObject({ amountCentavos: z.number().int().min(1), reference: z.string().min(1).max(200) });
export const CommissionAdjustBody = z.strictObject({ percentBp: z.number().int().min(0).max(10_000), reason: z.string().min(1).max(500) });
export const CommissionHoldBody = z.strictObject({ action: z.enum(["keep", "cancel", "restore"]), reason: z.string().min(1).max(500) });
export const CommissionPayoutBody = z.strictObject({
  reference: z.string().min(1).max(200), method: z.string().max(40).nullable().optional(),
  payoutDate: dateOnly, evidenceFileName: z.string().max(200).optional(), evidenceDataUrl: z.string().max(4_000_000).optional(),
});
export const CommissionEarlyPayoutBody = z.strictObject({
  reference: z.string().min(1).max(200), method: z.string().min(1).max(40), payoutDate: dateOnly,
  reason: z.string().min(1).max(500), evidenceFileName: z.string().max(200).optional(), evidenceDataUrl: z.string().max(4_000_000).optional(),
});
export const AllowanceReviewBody = z.strictObject({
  month: MONTH, memberId: idField, qualifying: AllowanceStretchBody, extended: AllowanceStretchBody,
  withholdingReason: z.string().max(300).optional(),
  workbook: WorkbookTotals.nullable(), workbookDifferenceReason: z.string().max(500).optional(),
});
export const AssembleQuery = z.object({ month: MONTH });

// ---------------------------------------------------------------- F7: membership and Stay Points
export const MembershipLookupQuery = z.object({ term: z.string().min(1).max(120) });
export const CardClaimBody = z.strictObject({
  termsVersion: z.string().max(100).optional(),
  signatureReference: z.string().max(200).optional(),
});
export const CardServiceBody = z.strictObject({
  kind: z.enum(["replacement", "transfer", "inheritance"]),
  requestReference: z.string().min(1).max(200), approvalReference: z.string().min(1).max(200),
  custody: z.enum(["voided", "recalled"]).optional(),
  nextCustomerId: idField.optional(),
  holderNotified: z.boolean().optional(),
  inheritanceReference: z.string().max(200).optional(),
  acknowledgementReference: z.string().max(200).optional(),
});
/** Staff must state that they checked a valid ID in person; anything else is refused. */
export const AppCodeBody = z.strictObject({ idChecked: z.literal(true, "Check the member's valid ID first.") });
export const FamilyStopBody = z.strictObject({ reason: z.string().trim().min(1, "Write a reason.").max(500) });
// Wrong shapes of a number, code or PIN are not named here: the member gets the one generic answer instead.
export const PortalActivateBody = z.strictObject({ vipNumber: z.string().max(60), code: z.string().max(40), pin: z.string().max(40), turnstileToken: z.string().max(4096) });
export const PortalSignInBody = z.strictObject({ vipNumber: z.string().max(60), pin: z.string().max(40), turnstileToken: z.string().max(4096) });
/** `auto` turns automatic claiming on or off; without it this only claims. */
export const PortalClaimBody = z.strictObject({ auto: z.boolean().optional() });
/** Ids of the messages the member's screen showed. */
export const PortalMessagesBody = z.strictObject({ seen: z.array(z.string().min(1).max(120)).max(100) });
export const PortalReceiptBody = z.strictObject({ venueId: idField, date: dateOnly, grossCentavos: z.number().int().min(1), receiptNumber: z.string().min(1).max(60) });
const stayRequest = {
  roomKey: z.string().min(1).max(60), checkIn: dateOnly, checkOut: dateOnly, guests: z.number().int().min(1).max(50), usePoints: z.boolean(), note: z.string().max(500).optional(),
  expected: z.strictObject({ weekdayPoints: z.number().int().min(0), weekendPoints: z.number().int().min(0), moneyNights: z.number().int().min(0), moneyCentavos: z.number().int().min(0).nullable() }),
};
const tableRequest = {
  venueKey: z.enum(["hotel", "resort", "alm"]), date: dateOnly, time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time."), people: z.number().int().min(1).max(50),
  occasion: z.enum(TABLE_OCCASIONS).optional(), note: z.string().max(500).optional(),
};
export const PortalStayBody = z.strictObject(stayRequest);
export const PortalTableBody = z.strictObject(tableRequest);
export const PortalWaitBody = z.strictObject({ roomKey: z.string().min(1).max(60), date: dateOnly });
export const PortalCancelBody = z.strictObject({ expected: z.enum(["free", "late"]) });
const bookingReason = z.string().trim().min(1, "Write the reason.").max(300);
export const BookingActionBody = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("stay-accept"), id: idField, moneyCentavos: z.number().int().min(1).max(1_000_000_000).optional(), reason: z.string().trim().max(300).optional() }),
  z.strictObject({ action: z.literal("stay-decline"), id: idField, reason: bookingReason }),
  z.strictObject({ action: z.literal("stay-payment"), id: idField, reference: z.string().trim().min(1).max(60) }),
  z.strictObject({ action: z.literal("stay-settled"), id: idField, note: bookingReason }),
  z.strictObject({ action: z.literal("stay-cancel"), id: idField, by: z.enum(["member", "afhomes"]), reason: bookingReason, expected: z.enum(["free", "late"]) }),
  z.strictObject({ action: z.literal("stay-check-in"), id: idField, holder: z.enum(["primary", "supplementary"]), idChecked: z.literal(true, "Check the guest's valid ID first.") }),
  z.strictObject({ action: z.literal("stay-complete"), id: idField, nightsStayed: z.number().int().min(1).max(31) }),
  z.strictObject({ action: z.literal("stay-no-show"), id: idField, reason: bookingReason }),
  z.strictObject({ action: z.literal("table-confirm"), id: idField }),
  z.strictObject({ action: z.literal("table-decline"), id: idField, reason: bookingReason }),
  z.strictObject({ action: z.literal("table-cancel"), id: idField, reason: bookingReason }),
  z.strictObject({ action: z.literal("table-came"), id: idField }),
  z.strictObject({ action: z.literal("table-missed"), id: idField }),
  z.strictObject({ action: z.literal("wait-offer"), id: idField }),
  z.strictObject({ action: z.literal("wait-end"), id: idField }),
  z.strictObject({ action: z.literal("stay-new"), membershipId: idField, ...stayRequest }),
  z.strictObject({ action: z.literal("table-new"), membershipId: idField, ...tableRequest }),
]);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use the time format HH:MM.");
export const BookingSetupBody = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("venue"), key: z.enum(["hotel", "resort", "alm"]), version: z.number().int().min(0), open: z.boolean(), closedDates: z.array(dateOnly).max(400), cutoffHours: z.number().int().min(0).max(720),
    checkInTime: clock, closedWeekdays: z.array(z.number().int().min(0).max(6)).max(7), tableTimes: z.array(clock).max(48), tableSeats: z.number().int().min(0).max(1000),
  }),
  z.strictObject({
    action: z.literal("room"), key: z.string().min(1).max(60), version: z.number().int().min(0), units: z.number().int().min(0).max(200), maxGuests: z.number().int().min(1).max(50),
  }),
  z.strictObject({ action: z.literal("holiday-add"), date: dateOnly, name: z.string().trim().min(1).max(80) }),
  z.strictObject({ action: z.literal("holiday-remove"), date: dateOnly }),
]);
export const CardScanBody = z.strictObject({ code: z.string().min(1).max(200) });
export const CardActionBody = z.discriminatedUnion("action", [
  z.object({ action: z.literal("report"), condition: z.enum(["lost", "stolen", "damaged"]), reason: z.string().max(500), idCheck: z.string().max(200), feeReceipt: z.string().max(100) }),
  z.object({ action: z.literal("decide"), requestId: z.string().min(1), approved: z.boolean(), note: z.string().max(500) }),
]);
export const CardResolveBody = z.object({ code: z.string().min(1).max(100) });

export const VipRequestBody = z.discriminatedUnion("action", [
  z.object({ action: z.literal("preview-years"), years: z.number().int(), notice: z.string().max(200), productCodes: z.array(z.string().max(20)).max(50), membershipId: z.string().min(1).nullable() }),
  z.object({ action: z.literal("request-years"), years: z.number().int(), notice: z.string().max(200), reason: z.string().max(500), membershipIds: z.array(z.string().min(1)).max(500) }),
  z.object({ action: z.literal("request-points"), membershipId: z.string().min(1), tranche: z.number().int().min(1), bucket: z.enum(["weekday", "weekend"]), points: z.number().int(), reason: z.string().max(500), reference: z.string().max(200) }),
  z.object({ action: z.literal("request-contact"), membershipId: z.string().min(1), mobile: z.string().max(30), email: z.string().max(200), idCheck: z.string().max(200), reason: z.string().max(500) }),
  z.object({ action: z.literal("request-upgrade"), membershipId: z.string().min(1), weekday: z.number().int(), weekend: z.number().int(), agreement: z.string().max(200), reason: z.string().max(500) }),
  z.object({ action: z.literal("decide"), requestIds: z.array(z.string().min(1)).min(1).max(500), approved: z.boolean(), note: z.string().max(500) }),
]);

export const LatePaymentActionBody = z.discriminatedUnion("action", [
  z.object({ action: z.literal("request-fix"), membershipId: z.string().min(1), kind: z.enum(["payment_date", "due_date"]), target: z.string().min(1), newDate: z.string().min(1), reason: z.string().max(500), proofReference: z.string().max(200) }),
  z.object({ action: z.literal("decide-fix"), requestId: z.string().min(1), approved: z.boolean(), note: z.string().max(500) }),
  z.object({ action: z.literal("recheck"), membershipId: z.string().min(1) }),
  z.object({ action: z.literal("confirm-loss"), membershipId: z.string().min(1), reason: z.string().max(500) }),
]);

export const VipWorkBody = z.object({ action: z.string().min(1).max(40), id: z.string().max(64).nullable(), values: z.record(z.string(), z.string().max(400_000)) });

export const PosUploadBody = z.object({ fileName: z.string().min(1).max(200), csv: z.string().min(1).max(500_000), save: z.boolean() });

export const StayPointsActionBody = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("enter"), membershipId: idField, venueId: idField, date: dateOnly,
    reference: z.string().max(100).optional(), grossCentavos: z.number().int().min(1), excludedCentavos: z.number().int().min(0).default(0),
    holder: z.enum(["primary", "supplementary"]), scannedCode: z.string().max(100).optional(), receiptId: idField.optional(), description: z.string().min(1).max(300),
  }),
  z.strictObject({ action: z.literal("approve"), spendId: idField }),
  z.strictObject({ action: z.literal("decline"), spendId: idField, reason: z.string().trim().min(1).max(500) }),
  z.strictObject({ action: z.literal("decline-receipt"), receiptId: idField, reason: z.enum(RECEIPT_DECLINE_REASONS) }),
  z.strictObject({ action: z.literal("refund"), spendId: idField, date: dateOnly, amountCentavos: z.number().int().min(1), reason: z.string().min(1).max(500) }),
  z.strictObject({ action: z.literal("request-waiver"), membershipId: idField, tranche: z.number().int().min(1), date: dateOnly, ground: z.string().min(1).max(120), supportingReference: z.string().min(1).max(200) }),
  z.strictObject({ action: z.literal("decide-waiver"), waiverId: idField, granted: z.boolean(), releaseDate: dateOnly.nullable(), reason: z.string().min(1).max(500) }),
]);

const oldText = (max = 120) => z.string().max(max);
const oldPerson = z.object({ firstName: oldText(), middleName: oldText(), lastName: oldText(), suffix: oldText(20), mobile: oldText(30), email: oldText(200), birthDate: oldText(10) });
const oldAnswers = { different: z.array(z.string().max(64)).max(100), confirmed: z.array(z.string().max(20)).max(10) };
const oldCentavos = z.number().int().min(0).max(100_000_000_000);
const oldPoints = z.number().int().min(0).max(1_000_000);
const OldSellerInput = z.object({
  ...oldAnswers, memberId: oldText(64), person: oldPerson, designation: z.enum(["SVD", "SSM", "SM", "OST", ""]), parentId: oldText(64), teamName: oldText(), aaNumber: oldText(40), startDate: oldText(10), validUntil: oldText(10),
  previous: z.array(z.object({ number: oldText(40), date: oldText(10), replacedOn: oldText(10) })).max(10), endedOn: oldText(10), endReason: oldText(500),
}).strict();
const OldSaleInput = z.object({
  ...oldAnswers, customerId: oldText(64), person: oldPerson, customerNumber: oldText(20), vipNumber: oldText(40), contractDate: oldText(10), productCode: oldText(20), schemeId: oldText(64), classification: z.enum(["S", "N"]),
  priceCentavos: oldCentavos, reservationCentavos: oldCentavos, downCentavos: oldCentavos, months: z.number().int().min(0).max(60), dueDates: z.record(z.string().max(3), oldText(10)), validityYears: z.number().int().min(0).max(50),
  raNumber: oldText(40), sellerId: oldText(64), referrerId: oldText(64),
  receipts: z.array(z.object({ number: oldText(60), noNumber: z.boolean(), date: oldText(10), amountCentavos: oldCentavos, method: oldText(60), purpose: oldText(30) })).max(60), receiptNote: oldText(500),
  card: z.enum(["none", "pending", "active"]), activationDate: oldText(10), claimDate: oldText(10), endDate: oldText(10), padDate: oldText(10), padStay: z.boolean(),
  gifts: z.array(z.object({ weekday: oldPoints, weekend: oldPoints }).nullable()).max(50),
}).strict();
const oldId = z.string().regex(/^[0-9a-f-]{32,36}$/i);
const oldBatchRef = { batchId: oldId, version: z.number().int().min(0) };
const oldNumberType = z.enum(["AA", "VIP"]);
const oldNumbers = z.array(oldText(40)).min(1).max(200);
export const OldRecordsBody = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create-batch"), title: oldText(), kind: z.enum(["accreditation", "sale"]) }),
  z.object({ action: z.literal("save-row"), ...oldBatchRef, rowId: oldId.nullable(), input: z.union([OldSellerInput, OldSaleInput]) }),
  z.object({ action: z.literal("remove-row"), ...oldBatchRef, rowId: oldId }),
  z.object({ action: z.literal("remove-batch"), ...oldBatchRef }),
  z.object({ action: z.literal("save-official"), ...oldBatchRef, official: z.object({ rows: z.number().int().min(0).max(1000), receipts: z.number().int().min(0).max(100_000), priceCentavos: oldCentavos, paidCentavos: oldCentavos, source: oldText(200) }), note: oldText(500) }),
  z.object({ action: z.literal("submit"), ...oldBatchRef }),
  z.object({ action: z.literal("decide"), ...oldBatchRef, decision: z.enum(["approve", "return", "reject"]), reason: oldText(500) }),
  z.object({ action: z.literal("save-remaining"), batchId: oldId }),
  z.object({ action: z.literal("move-failed"), ...oldBatchRef }),
  z.object({ action: z.literal("check-numbers"), type: oldNumberType, numbers: oldNumbers }),
  z.object({ action: z.literal("keep-numbers"), type: oldNumberType, numbers: oldNumbers, note: oldText(500), confirmed: z.boolean() }),
  z.object({ action: z.literal("handled"), rowId: oldId, stage: oldText(20), note: oldText(500) }),
]);
