export type AuditModule =
  | "sales-network" | "accreditation" | "organization"
  | "customers" | "vip-products" | "experiences" | "contracts" | "finance" | "sales" | "commissions" | "membership" | "stay-points";

export type AuditEntityType =
  | "member" | "accreditation" | "registration" | "account" | "staff" | "department-role" | "custom-role" | "system-role" | "department"
  | "customer" | "customer-import" | "customer-export" | "report-export" | "product" | "payment-scheme" | "contract" | "sale" | "payment" | "membership" | "commission" | "commission-position-rate" | "commission-rate-period" | "resort-spend" | "reconciliation" | "redemption-booking" | "redemption-config" | "reference-entry" | "tier-level" | "outlet" | "promo" | "igp-project" | "igp-unit" | "experience" | "restaurant-reservation" | "member-receipt";

/** Minimal append-only mock audit event for Sales Network / Accreditation / Organization actions. */
export type AuditEvent = {
  id: string;
  /** ISO timestamp of the actual event. */
  timestamp: string;
  actorId: string;
  actorRoles: string[];
  module: AuditModule;
  /** Exact operation performed, e.g. ACCREDITATION_STATUS_CHANGED. */
  action: string;
  entityType: AuditEntityType;
  /** Immutable canonical record ID. */
  entityId: string;
  /** Official AA number when issued; never an internal member ID. */
  displayReference?: string | null;
  previousValue?: string | null;
  newValue?: string | null;
  outcome: "success";
  reason?: string | null;
  relatedRecordIds?: string[];
};

/** Successful organization audit actions (S3-C1). Sales Network and
 *  Accreditation actions keep their existing inline strings. */
export const AUDIT_ACTIONS = {
  ACCOUNT_CREATED: "ACCOUNT_CREATED",
  ACCOUNT_DELETED: "ACCOUNT_DELETED",
  ACCOUNT_UPDATED: "ACCOUNT_UPDATED",
  ACCOUNT_PASSWORD_RESET: "ACCOUNT_PASSWORD_RESET",
  ACCOUNT_STATUS_CHANGED: "ACCOUNT_STATUS_CHANGED",
  ACCOUNT_ROLE_ASSIGNED: "ACCOUNT_ROLE_ASSIGNED",
  ACCOUNT_ROLE_REVOKED: "ACCOUNT_ROLE_REVOKED",
  ACCOUNT_ROLE_CHANGE_REQUESTED: "ACCOUNT_ROLE_CHANGE_REQUESTED",
  ACCOUNT_ROLE_CHANGE_APPROVED: "ACCOUNT_ROLE_CHANGE_APPROVED",
  ACCOUNT_ROLE_CHANGE_REJECTED: "ACCOUNT_ROLE_CHANGE_REJECTED",
  STAFF_CREATED: "STAFF_CREATED",
  STAFF_UPDATED: "STAFF_UPDATED",
  STAFF_DELETED: "STAFF_DELETED",
  ROLE_CREATED: "ROLE_CREATED",
  ROLE_UPDATED: "ROLE_UPDATED",
  ROLE_DELETED: "ROLE_DELETED",
  ROLE_ACCESS_REQUESTED: "ROLE_ACCESS_REQUESTED",
  ROLE_ACCESS_APPROVED: "ROLE_ACCESS_APPROVED",
  ROLE_ACCESS_REJECTED: "ROLE_ACCESS_REJECTED",
  DEPARTMENT_CREATED: "DEPARTMENT_CREATED",
  DEPARTMENT_UPDATED: "DEPARTMENT_UPDATED",
  DEPARTMENT_DELETED: "DEPARTMENT_DELETED",
  DEPARTMENT_STATUS_CHANGED: "DEPARTMENT_STATUS_CHANGED",
} as const;

export const AUDIT_MODULES = [
  "sales-network", "accreditation", "organization",
  "customers", "vip-products", "experiences", "contracts", "finance", "sales", "commissions", "membership", "stay-points",
] as const satisfies ReadonlyArray<AuditEvent["module"]>;
export const AUDIT_ENTITY_TYPES = [
  "member", "accreditation", "registration", "account", "staff", "department-role", "custom-role", "system-role", "department",
  "customer", "report-export", "product", "payment-scheme", "contract", "sale", "payment", "membership", "commission", "commission-position-rate", "commission-rate-period", "resort-spend", "reconciliation", "redemption-booking", "redemption-config", "reference-entry", "tier-level", "outlet", "promo", "igp-project", "igp-unit", "experience", "member-receipt",
] as const satisfies ReadonlyArray<AuditEvent["entityType"]>;

/** Plain labels for record types whose automatic title-casing reads wrong (acronyms, sentence case). */
export const AUDIT_ENTITY_LABELS: Partial<Record<AuditEvent["entityType"], string>> = {
  "igp-project": "IGP project",
  "igp-unit": "IGP unit",
  "tier-level": "Tier level",
  "custom-role": "Custom role",
  "system-role": "System role",
  "commission-rate-period": "Commission rate period",
};

export const AUDIT_DEFAULT_PAGE_SIZE = 25;
export const AUDIT_MAX_PAGE_SIZE = 100;

/**
 * Owning module of a record type, used only when an audit payload carries no module value.
 * Business modules write the module in the payload; this covers older organization-era events.
 */
export const AUDIT_MODULE_BY_ENTITY: Readonly<Record<string, AuditModule>> = {
  member: "sales-network",
  "seat-vacancy": "sales-network",
  accreditation: "accreditation",
  registration: "accreditation",
  account: "organization",
  staff: "organization",
  "department-role": "organization",
  "custom-role": "organization",
  "system-role": "organization",
  department: "organization",
  "report-export": "organization",
  customer: "customers",
  "customer-import": "customers",
  "customer-export": "customers",
  product: "vip-products",
  "payment-scheme": "vip-products",
  "tier-level": "vip-products",
  "reference-entry": "vip-products",
  contract: "contracts",
  sale: "sales",
  payment: "finance",
  "closed-month": "finance",
  reconciliation: "finance",
  membership: "membership",
  commission: "commissions",
  "commission-position-rate": "commissions",
  "commission-rate-period": "commissions",
  "resort-spend": "stay-points",
  "member-receipt": "stay-points",
};

/** Filters and paging for the read-only audit history. Every field is optional. */
export type AuditQuery = {
  page?: number;
  pageSize?: number;
  module?: AuditEvent["module"];
  entityType?: AuditEvent["entityType"];
  action?: string;
  actorId?: string;
  entityId?: string;
  /** Matches events whose relatedRecordIds contain this id exactly. */
  relatedRecordId?: string;
  /** Inclusive ISO date or timestamp bounds on the event time. */
  from?: string;
  to?: string;
  /** `activity` (default) is business history; `security` is the oversight-only Security and Compliance view. */
  surface?: "activity" | "security";
};

/**
 * Safe projection of an AuditEvent. Values the policy withholds are null
 * (never moved into another field); `reasonRecorded` only says a reason exists.
 */
export type AuditEventView = {
  id: string;
  timestamp: string;
  actorId: string;
  actorRoles: string[];
  module: AuditEvent["module"];
  action: string;
  entityType: AuditEvent["entityType"];
  entityId: string;
  /** Human label of the record (never an internal id). */
  entityLabel: string;
  /** Name of the record only (customer or person name); null when the record has none. */
  entityName?: string | null;
  /** Extra identifier of the record, such as an amount or product code; null when there is none. */
  entityDetail?: string | null;
  /** Human name of the actor (never an internal id). */
  actorName: string;
  outcome: "success";
  displayReference: string | null;
  previousValue: string | null;
  newValue: string | null;
  reason: string | null;
  reasonRecorded: boolean;
  relatedRecordIds: string[];
};

/** One person (or "System") that appears in the audit history, for the actor filter. `value` is what `AuditQuery.actorId` accepts. */
export type AuditActorOption = { value: string; label: string };

export type AuditPage = {
  items: AuditEventView[];
  page: number;
  pageSize: number;
  total: number;
};

/** Controlled validation failure for an invalid audit query. */
export class AuditQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuditQueryError";
  }
}

/**
 * Audit actions written by the business modules. Payloads carry only statuses,
 * identifiers and amounts: never names, contact details, government IDs, bank
 * details, receipt contents or credentials (doc 12 section 9).
 */
export const BUSINESS_AUDIT_ACTIONS = {
  CUSTOMER_DRAFT_CREATED: "CUSTOMER_DRAFT_CREATED",
  CUSTOMER_DRAFT_UPDATED: "CUSTOMER_DRAFT_UPDATED",
  CUSTOMER_DRAFT_DISCARDED: "CUSTOMER_DRAFT_DISCARDED",
  CUSTOMER_SUBMITTED: "CUSTOMER_SUBMITTED",
  CUSTOMER_APPROVED: "CUSTOMER_APPROVED",
  CUSTOMER_SENT_BACK: "CUSTOMER_SENT_BACK",
  CUSTOMER_REJECTED: "CUSTOMER_REJECTED",
  CUSTOMER_REJECTED_DELETED: "CUSTOMER_REJECTED_DELETED",
  CUSTOMER_CORRECTED: "CUSTOMER_CORRECTED",
  CUSTOMER_ID_IMAGE_UPLOADED: "CUSTOMER_ID_IMAGE_UPLOADED",
  CUSTOMER_IMPORT_COMPLETED: "CUSTOMER_IMPORT_COMPLETED",
  CUSTOMERS_EXPORTED: "CUSTOMERS_EXPORTED",
  REPORT_EXPORTED: "REPORT_EXPORTED",
  PAYROLL_EXPORTED: "PAYROLL_EXPORTED",
  PRODUCT_CREATED: "PRODUCT_CREATED",
  PRODUCT_DELETED: "PRODUCT_DELETED",
  PRODUCT_UPDATED: "PRODUCT_UPDATED",
  PRODUCT_RETIRED: "PRODUCT_RETIRED",
  PRODUCT_APPROVED: "PRODUCT_APPROVED",
  EXPERIENCE_CREATED: "EXPERIENCE_CREATED",
  EXPERIENCE_UPDATED: "EXPERIENCE_UPDATED",
  EXPERIENCE_ARCHIVED: "EXPERIENCE_ARCHIVED",
  EXPERIENCE_RESTORED: "EXPERIENCE_RESTORED",
  REFERRAL_CODE_ISSUED: "REFERRAL_CODE_ISSUED",
  ACCREDITATION_DATE_CORRECTED: "ACCREDITATION_DATE_CORRECTED",
  PAYMENT_SCHEME_CREATED: "PAYMENT_SCHEME_CREATED",
  PAYMENT_SCHEME_UPDATED: "PAYMENT_SCHEME_UPDATED",
  CONTRACT_PREPARED: "CONTRACT_PREPARED",
  CONTRACT_SUBMITTED: "CONTRACT_SUBMITTED",
  CONTRACT_REVIEW_STARTED: "CONTRACT_REVIEW_STARTED",
  CONTRACT_RETURNED: "CONTRACT_RETURNED",
  CONTRACT_FINALIZED: "CONTRACT_FINALIZED",
  CONTRACT_CANCELLED: "CONTRACT_CANCELLED",
  CONTRACT_CANCELLATION_REQUESTED: "CONTRACT_CANCELLATION_REQUESTED",
  CONTRACT_CANCELLATION_DECLINED: "CONTRACT_CANCELLATION_DECLINED",
  CONTRACT_RA_RECORDED: "CONTRACT_RA_RECORDED",
  CONTRACT_RA_FILE_ATTACHED: "CONTRACT_RA_FILE_ATTACHED",
  CONTRACT_RA_FILE_REPLACED: "CONTRACT_RA_FILE_REPLACED",
  CONTRACT_ARRANGEMENT_APPROVED: "CONTRACT_ARRANGEMENT_APPROVED",
  CONTRACT_NONSTANDARD_CHANGED: "CONTRACT_NONSTANDARD_CHANGED",
  CONTRACT_NONSTANDARD_APPROVED: "CONTRACT_NONSTANDARD_APPROVED",
  CONTRACT_NONSTANDARD_CONFIRMED: "CONTRACT_NONSTANDARD_CONFIRMED",
  CONTRACT_EDITED: "CONTRACT_EDITED",
  CONTRACT_PAYMENT_CODE_RESOLVED: "CONTRACT_PAYMENT_CODE_RESOLVED",
  SALE_RECORDED: "SALE_RECORDED",
  SALE_APPROVED: "SALE_APPROVED",
  SALE_DEFAULTED: "SALE_DEFAULTED",
  SALE_RESCINDED: "SALE_RESCINDED",
  SALE_DOWNGRADED: "SALE_DOWNGRADED",
  SALE_UPGRADED: "SALE_UPGRADED",
  SALE_TIER_CHANGE_REQUESTED: "SALE_TIER_CHANGE_REQUESTED",
  SALE_TIER_CHANGE_APPROVED: "SALE_TIER_CHANGE_APPROVED",
  NON_STANDARD_LEVEL_CHANGE_RETURNED: "NON_STANDARD_LEVEL_CHANGE_RETURNED",
  SALE_TIER_CHANGE_CONFIRMED: "SALE_TIER_CHANGE_CONFIRMED",
  SALE_REINSTATED: "SALE_REINSTATED",
  SALE_VALUE_CHANGED: "SALE_VALUE_CHANGED",
  VIP_SALE_COMMISSION_CORRECTED: "VIP_SALE_COMMISSION_CORRECTED",
  JAD_ACCREDITATION_RECORDED: "JAD_ACCREDITATION_RECORDED",
  IGP_SERIES_ISSUED: "IGP_SERIES_ISSUED",
  IGP_SERIES_REPLACED: "IGP_SERIES_REPLACED",
  IGP_SALE_APPROVED: "IGP_SALE_APPROVED",
  IGP_SALE_DEFAULTED: "IGP_SALE_DEFAULTED",
  IGP_SALE_CANCELLED: "IGP_SALE_CANCELLED",
  IGP_SALE_CORRECTED: "IGP_SALE_CORRECTED",
  IGP_DOCUMENT_RECORDED: "IGP_DOCUMENT_RECORDED",
  IGP_GRANT_TIER_FROZEN: "IGP_GRANT_TIER_FROZEN",
  VERIFY_LIMIT_CHANGED: "VERIFY_LIMIT_CHANGED",
  IGP_THRESHOLD_CHANGED: "IGP_THRESHOLD_CHANGED",
  IGP_GRANT_TIER_RULES_CHANGED: "IGP_GRANT_TIER_RULES_CHANGED",
  IGP_HISTORY_IMPORTED: "IGP_HISTORY_IMPORTED",
  /** Staff history-entry batch lifecycle (owner decision 2026-12-13). */
  HISTORY_BATCH_CREATED: "HISTORY_BATCH_CREATED",
  HISTORY_BATCH_STATUS_CHANGED: "HISTORY_BATCH_STATUS_CHANGED",
  HISTORY_BATCH_APPROVED: "HISTORY_BATCH_APPROVED",
  IGP_PAYMENT_MOVED: "IGP_PAYMENT_MOVED",
  IGP_PROJECT_CREATED: "IGP_PROJECT_CREATED",
  IGP_PROJECT_UPDATED: "IGP_PROJECT_UPDATED",
  IGP_PROJECT_DEACTIVATED: "IGP_PROJECT_DEACTIVATED",
  IGP_PROJECT_REACTIVATED: "IGP_PROJECT_REACTIVATED",
  IGP_PROJECT_DELETED: "IGP_PROJECT_DELETED",
  IGP_UNIT_CREATED: "IGP_UNIT_CREATED",
  IGP_UNIT_UPDATED: "IGP_UNIT_UPDATED",
  IGP_UNIT_DEACTIVATED: "IGP_UNIT_DEACTIVATED",
  IGP_UNIT_REACTIVATED: "IGP_UNIT_REACTIVATED",
  IGP_UNIT_DELETED: "IGP_UNIT_DELETED",
  MONTH_CLOSED: "MONTH_CLOSED",
  SALE_CONFIRMED: "SALE_CONFIRMED",
  SALE_REVERSED: "SALE_REVERSED",
  SALE_RECONFIRMED: "SALE_RECONFIRMED",
  SALE_CANCELLED: "SALE_CANCELLED",
  PAYMENTS_FORFEITED: "PAYMENTS_FORFEITED",
  MEMBERSHIP_CANCELLED: "MEMBERSHIP_CANCELLED",
  PAYMENT_SUBMITTED: "PAYMENT_SUBMITTED",
  PAYMENT_EVIDENCE_UPLOADED: "PAYMENT_EVIDENCE_UPLOADED",
  PAYMENT_REVIEW_STARTED: "PAYMENT_REVIEW_STARTED",
  PAYMENT_VERIFIED: "PAYMENT_VERIFIED",
  PAYMENT_REJECTED: "PAYMENT_REJECTED",
  PAYMENT_RETURNED: "PAYMENT_RETURNED",
  PAYMENT_RESUBMITTED: "PAYMENT_RESUBMITTED",
  PAYMENT_REVERSED: "PAYMENT_REVERSED",
  PAYMENT_REFUNDED: "PAYMENT_REFUNDED",
  PAYMENT_CREDIT_TRANSFERRED: "PAYMENT_CREDIT_TRANSFERRED",
  UNMATCHED_RECEIPT_SUBMITTED: "UNMATCHED_RECEIPT_SUBMITTED",
  UNMATCHED_RECEIPT_MATCHED: "UNMATCHED_RECEIPT_MATCHED",
  UNMATCHED_RECEIPT_REJECTED: "UNMATCHED_RECEIPT_REJECTED",
  COMMISSION_CLAWBACK_ESCALATED: "COMMISSION_CLAWBACK_ESCALATED",
  PAYROLL_EVIDENCE_UPLOADED: "PAYROLL_EVIDENCE_UPLOADED",
  FINANCIAL_HOLD_APPLIED: "FINANCIAL_HOLD_APPLIED",
  FINANCIAL_HOLD_RELEASED: "FINANCIAL_HOLD_RELEASED",
  MEMBERSHIP_CREATED: "MEMBERSHIP_CREATED",
  MEMBERSHIP_ACTIVATED: "MEMBERSHIP_ACTIVATED",
  CARD_ID_ISSUED: "CARD_ID_ISSUED",
  VIP_NUMBER_ISSUED: "VIP_NUMBER_ISSUED",
  VIP_NUMBER_REPLACED: "VIP_NUMBER_REPLACED",
  CARD_VOIDED: "CARD_VOIDED",
  COMMISSION_APPROVED: "COMMISSION_APPROVED",
  COMMISSION_ADJUSTED: "COMMISSION_ADJUSTED",
  COMMISSION_HELD: "COMMISSION_HELD",
  COMMISSION_HOLD_RESOLVED: "COMMISSION_HOLD_RESOLVED",
  COMMISSION_CANCELLED: "COMMISSION_CANCELLED",
  COMMISSION_PAYOUT_RECORDED: "COMMISSION_PAYOUT_RECORDED",
  COMMISSION_PAID: "COMMISSION_PAID",
  COMMISSION_RELEASED: "COMMISSION_RELEASED",
  COMMISSION_RESTORED: "COMMISSION_RESTORED",
  COMMISSION_CLAWBACK_RAISED: "COMMISSION_CLAWBACK_RAISED",
  COMMISSION_CLAWBACK_RECOVERED: "COMMISSION_CLAWBACK_RECOVERED",
  COMMISSION_CLAWBACK_WRITTEN_OFF: "COMMISSION_CLAWBACK_WRITTEN_OFF",
  COMMISSION_CLAWBACK_OFFSET: "COMMISSION_CLAWBACK_OFFSET",
  COMMISSION_DEFAULT_REINSTATED: "COMMISSION_DEFAULT_REINSTATED",
  COMMISSION_PAYOUT_VOIDED: "COMMISSION_PAYOUT_VOIDED",
  COMMISSION_PAYOUT_LIST_PREPARED: "COMMISSION_PAYOUT_LIST_PREPARED",
  COMMISSION_PAYOUT_LIST_APPROVED: "COMMISSION_PAYOUT_LIST_APPROVED",
  COMMISSION_RATE_SET: "COMMISSION_RATE_SET",
  COMMISSION_RATE_REMOVED: "COMMISSION_RATE_REMOVED",
  COMMISSION_RATE_PERIOD_CREATED: "COMMISSION_RATE_PERIOD_CREATED",
  COMMISSION_RATE_PERIOD_UPDATED: "COMMISSION_RATE_PERIOD_UPDATED",
  COMMISSION_RATE_PERIOD_REMOVED: "COMMISSION_RATE_PERIOD_REMOVED",
  COMMISSION_POSITION_RATE_SET: "COMMISSION_POSITION_RATE_SET",
  COMMISSION_POSITION_RATE_APPLIED: "COMMISSION_POSITION_RATE_APPLIED",
  COMMISSION_ADDENDUM_RECORDED: "COMMISSION_ADDENDUM_RECORDED",
  COMMISSION_CONTRACT_START_RECORDED: "COMMISSION_CONTRACT_START_RECORDED",
  COMMISSION_ALLOWANCE_REVIEWED: "COMMISSION_ALLOWANCE_REVIEWED",
  POINTS_ACTIVATION_DEEMED: "POINTS_ACTIVATION_DEEMED",
  STAY_POINTS_RELEASED: "STAY_POINTS_RELEASED",
  STAY_POINTS_EXPIRED: "STAY_POINTS_EXPIRED",
  STAY_POINTS_TRANSFERRED: "STAY_POINTS_TRANSFERRED",
  STAY_POINTS_CARRIED_OVER: "STAY_POINTS_CARRIED_OVER",
  CARD_CLAIM_RECORDED: "CARD_CLAIM_RECORDED",
  CARD_CLAIM_DEEMED: "CARD_CLAIM_DEEMED",
  CARD_REPLACED: "CARD_REPLACED",
  CARD_TRANSFERRED: "CARD_TRANSFERRED",
  /** Member app (docs/implementation/member-portal). Never the code, the PIN, a token or a hash. */
  MEMBER_APP_CODE_GIVEN: "MEMBER_APP_CODE_GIVEN",
  MEMBER_APP_OPENED: "MEMBER_APP_OPENED",
  MEMBER_APP_SIGN_IN: "MEMBER_APP_SIGN_IN",
  MEMBER_APP_LOCKED: "MEMBER_APP_LOCKED",
  MEMBER_APP_PHOTO_CHANGED: "MEMBER_APP_PHOTO_CHANGED",
  MEMBER_POINTS_CLAIMED: "MEMBER_POINTS_CLAIMED",
  MEMBER_AUTO_CLAIM_CHANGED: "MEMBER_AUTO_CLAIM_CHANGED",
  MEMBER_RECEIPT_SENT: "MEMBER_RECEIPT_SENT",
  MEMBER_RECEIPT_SAVED: "MEMBER_RECEIPT_SAVED",
  MEMBER_RECEIPT_DECLINED: "MEMBER_RECEIPT_DECLINED",
  RESORT_BILL_ENTERED: "RESORT_BILL_ENTERED",
  RESORT_BILL_APPROVED: "RESORT_BILL_APPROVED",
  RESORT_BILL_REFUNDED: "RESORT_BILL_REFUNDED",
  RESORT_BILL_DECLINED: "RESORT_BILL_DECLINED",
  COMPASSIONATE_WAIVER_REQUESTED: "COMPASSIONATE_WAIVER_REQUESTED",
  COMPASSIONATE_WAIVER_GRANTED: "COMPASSIONATE_WAIVER_GRANTED",
  COMPASSIONATE_WAIVER_REFUSED: "COMPASSIONATE_WAIVER_REFUSED",
  POINTS_HOLD_RECONCILED: "POINTS_HOLD_RECONCILED",
  RECONCILIATION_SIGNED_OFF: "RECONCILIATION_SIGNED_OFF",
  RECONCILIATION_VARIANCE_EXPLAINED: "RECONCILIATION_VARIANCE_EXPLAINED",
  /** Super Administrator sign-off switching pay off the company workbooks (docs 08 section 16, 11 section 26). */
  PARALLEL_RUN_SWITCH_SIGNED_OFF: "PARALLEL_RUN_SWITCH_SIGNED_OFF",
  REFERENCE_ENTRY_CREATED: "REFERENCE_ENTRY_CREATED",
  REFERENCE_ENTRY_UPDATED: "REFERENCE_ENTRY_UPDATED",
  REFERENCE_ENTRY_DELETED: "REFERENCE_ENTRY_DELETED",
  TIER_LEVEL_CREATED: "TIER_LEVEL_CREATED",
  TIER_LEVEL_UPDATED: "TIER_LEVEL_UPDATED",
  TIER_LEVEL_DEACTIVATED: "TIER_LEVEL_DEACTIVATED",
  TIER_LEVEL_REACTIVATED: "TIER_LEVEL_REACTIVATED",
  TIER_LEVEL_DELETED: "TIER_LEVEL_DELETED",
  OUTLET_CREATED: "OUTLET_CREATED",
  OUTLET_UPDATED: "OUTLET_UPDATED",
  OUTLET_DELETED: "OUTLET_DELETED",
  PROMO_CREATED: "PROMO_CREATED",
  PROMO_UPDATED: "PROMO_UPDATED",
  PROMO_ENDED: "PROMO_ENDED",
  PROMO_DELETED: "PROMO_DELETED",
  PROMO_POINTS_EARNED: "PROMO_POINTS_EARNED",
  PROMO_POINTS_EARN_REVERSED: "PROMO_POINTS_EARN_REVERSED",
  PROMO_POINTS_USED: "PROMO_POINTS_USED",
  PROMO_POINTS_USE_VOIDED: "PROMO_POINTS_USE_VOIDED",
} as const;

/** Actor id used for automated actions (overdue, holds). */
export const SYSTEM_ACTOR_ID = "system";
