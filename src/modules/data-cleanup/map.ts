import type { PurgeType } from "./types";

/**
 * Delete order per record type: children first, root last. A new table that points
 * to one of these records must be added here before the cleanup service may run.
 * The unit test reads schema.gql and fails when a new link is not covered.
 */
export const PURGE_TABLE_ORDER: Record<PurgeType, readonly string[]> = {
  customer: [
    "PaymentAdjustment",
    "SaleAdjustment",
    "CommissionClawback",
    "Commission",
    "StayPointsLedgerEntry",
    "ResortSpend",
    "StayPointsWaiver",
    "UnmatchedReceipt",
    "Payment",
    "Membership",
    "Sale",
    "Contract",
    "IgpBuyerMembership",
    "IgpSale",
    "Customer",
    "AuditEvent",
  ],
  audit: ["AuditEvent"],
  receipt: ["PaymentAdjustment", "UnmatchedReceipt", "Payment", "AuditEvent"],
  sale: [
    "PaymentAdjustment",
    "SaleAdjustment",
    "CommissionClawback",
    "Commission",
    "StayPointsLedgerEntry",
    "ResortSpend",
    "StayPointsWaiver",
    "UnmatchedReceipt",
    "Payment",
    "Membership",
    "Sale",
    "Contract",
    "AuditEvent",
  ],
  member: [
    "CommissionClawback",
    "Commission",
    "AllowanceReview",
    "CommissionRateSetting",
    "AccreditationNumber",
    "Accreditation",
    "IgpAccreditation",
    "RegistrationApplication",
    "SeatVacancy",
    "IgpBuyerMembership",
    "IgpSale",
    "Member",
    "AuditEvent",
  ],
  staff: ["RoleAssignment", "AccountStatusEvent", "IdempotencyRecord", "StaffMember", "UserAccount", "AuditEvent"],
};

/** JSON fields that keep record ids without a database relation. The purge rewrites them. */
export const PURGE_JSON_REFERENCES = [
  { table: "CommissionPayoutList", field: "entries", idKey: "commissionId" },
  { table: "CommissionPayoutList", field: "approvedCommissionIds" },
  { table: "CommissionPayoutList", field: "offsets", idKey: "clawbackId" },
  { table: "AllowanceReview", field: "inputs" },
  { table: "Sale", field: "details" },
  { table: "Contract", field: "details" },
  { table: "AuditEvent", field: "details" },
  { table: "CustomerImportJob", field: "createdCustomerIds" },
] as const;

/** Tables that point at a covered record but must stay (configuration or the audit note itself). */
export const PURGE_KEEP_TABLES = new Set([
  "IssuedNumberReservation",
  "MonthLock",
  "ClosedMonth",
  "VipPositionRate",
  "TierLevel",
  "Product",
  "Experience",
  "Outlet",
  "ReferenceEntry",
  "PrintTemplate",
  "PaymentScheme",
  "IgpProject",
  "IgpUnit",
  "IgpSettings",
  "PublicSecuritySettings",
  "VerifySearchQuota",
  "PurgeSettings",
  "PurgeRecord",
]);
