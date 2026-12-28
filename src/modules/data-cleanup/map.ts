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
    "PortalReceipt",
    "PortalSession",
    "PortalAccess",
    "VipServiceRequest",
    "VipRecord",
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
    "PortalReceipt",
    "PortalSession",
    "PortalAccess",
    "VipServiceRequest",
    "VipRecord",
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
  // Roles are removed first; staff keep their row and only lose the department link (owner decision, 2026-12-13).
  department: ["DepartmentRole", "AuditEvent", "Department"],
  role: ["AuditEvent", "DepartmentRole"],
  account: ["AccountStatusEvent", "AuditEvent", "UserAccount"],
  // A card level goes with its products; a product used by a contract or sale blocks the delete (owner decision, 2026-12-13).
  tierLevel: ["Product", "AuditEvent", "TierLevel"],
  product: ["AuditEvent", "Product"],
  // Outlets and list entries are standalone rows; the Lists page blocks a delete while records use them.
  outlet: ["AuditEvent", "Outlet"],
  referenceEntry: ["AuditEvent", "ReferenceEntry"],
  // An IGP unit used by an IGP sale blocks the delete, the same as a product used by a contract or sale.
  igpUnit: ["AuditEvent", "IgpUnit"],
  // An IGP project goes with its units; an IGP sale that uses it blocks the delete (owner decision, 2026-12-14).
  igpProject: ["AuditEvent", "IgpUnit", "IgpProject"],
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
] as const;

/** Tables that point at a covered record but must stay (configuration or the audit note itself). */
export const PURGE_KEEP_TABLES = new Set([
  "IssuedNumberReservation",
  "MonthLock",
  "ClosedMonth",
  "CommissionRatePeriod",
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
