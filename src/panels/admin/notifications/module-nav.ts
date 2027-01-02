import { ADMIN_AREA_TABS, type AdminAreaKey, type AdminAreaTabValue, type AdminNavKey } from "@/panels/admin/navigation";
import type { AuditEventView, AuditModule } from "@/modules/audit/types";

/**
 * One visible sidebar key per audit module (the flat area list, owner ruling
 * 2026-11-15). A module's badge renders on this key; several modules may share
 * an area. The hidden accounts entry is never a primary, because it has no
 * rendered navlink to badge.
 */
export const MODULE_PRIMARY_NAV: Readonly<Record<AuditModule, AdminAreaKey>> = {
  organization: "organization",
  "sales-network": "sales-network",
  accreditation: "sales-network",
  customers: "customers",
  "vip-products": "vip-products",
  experiences: "vip-products",
  contracts: "sales",
  finance: "finance",
  sales: "sales",
  commissions: "commissions",
  membership: "membership",
  "stay-points": "stay-points",
} as const;

/**
 * The area tab each module's events open on (a `?tab=` value of
 * `ADMIN_AREA_TABS[MODULE_PRIMARY_NAV[module]]`). The tab's access rule is the
 * former page's rule, so notification visibility stays per module.
 */
export const MODULE_PRIMARY_TAB: Readonly<Record<AuditModule, string>> = {
  organization: "staff",
  "sales-network": "members",
  accreditation: "registrations",
  customers: "customers",
  "vip-products": "products",
  experiences: "experiences",
  contracts: "contracts",
  finance: "verification",
  sales: "sales",
  commissions: "commissions",
  membership: "memberships",
  "stay-points": "welcome-gift",
} as const satisfies Readonly<Record<AuditModule, string>>;

type NotificationDestination = { area: AdminAreaKey; tab: string };

// Only record types with a live row view or action belong here. Activity also includes audit-only events.
const RECORD_TABS: Readonly<Record<string, NotificationDestination>> = {
  customer: { area: "customers", tab: "customers" },
  contract: { area: "sales", tab: "contracts" },
  sale: { area: "sales", tab: "sales" },
  payment: { area: "finance", tab: "verification" },
  "unmatched-receipt": { area: "finance", tab: "verification" },
  member: { area: "sales-network", tab: "members" },
  registration: { area: "sales-network", tab: "registrations" },
  staff: { area: "organization", tab: "staff" },
  account: { area: "organization", tab: "staff" },
  department: { area: "organization", tab: "departments" },
  "department-role": { area: "organization", tab: "roles" },
  "custom-role": { area: "organization", tab: "roles" },
  "system-role": { area: "organization", tab: "roles" },
  commission: { area: "commissions", tab: "commissions" },
  "commission-position-rate": { area: "commissions", tab: "rates" },
  "commission-rate-period": { area: "commissions", tab: "rates" },
  membership: { area: "membership", tab: "memberships" },
  "resort-spend": { area: "stay-points", tab: "resort-bills" },
  "member-receipt": { area: "stay-points", tab: "member-receipts" },
  "redemption-booking": { area: "bookings", tab: "stays" },
  "restaurant-reservation": { area: "bookings", tab: "tables" },
  "stay-wait": { area: "bookings", tab: "waiting" },
  product: { area: "vip-products", tab: "products" },
  "payment-scheme": { area: "vip-products", tab: "schemes" },
  "tier-level": { area: "vip-products", tab: "tier-codes" },
  "reference-entry": { area: "vip-products", tab: "lists" },
  outlet: { area: "vip-products", tab: "lists" },
  experience: { area: "vip-products", tab: "experiences" },
  "closed-month": { area: "finance", tab: "month-end-close" },
  reconciliation: { area: "finance", tab: "reconciliation" },
  "igp-project": { area: "vip-products", tab: "igp-projects" },
  "igp-unit": { area: "vip-products", tab: "igp-projects" },
};

export function notificationRowDestination(event: Pick<AuditEventView, "entityType" | "entityId" | "module" | "action">): NotificationDestination | undefined {
  if (!event.entityId || !Object.hasOwn(RECORD_TABS, event.entityType)) return;
  const destination = notificationDestination(event);
  const row = RECORD_TABS[event.entityType];
  // Preserve specific workflow destinations only where the same record has a row there.
  if (event.entityType === "contract" && destination.tab === "collections") return destination;
  if (event.entityType === "sale" && event.action.startsWith("IGP_")) return { area: "sales", tab: "igp" };
  return row;
}

/** Events owned by a more specific tab than the audit module's default view. */
const ACTION_TABS: Partial<Record<AuditModule, Readonly<Record<string, string>>>> = {
  organization: {
    DEPARTMENT_CREATED: "departments", DEPARTMENT_UPDATED: "departments", DEPARTMENT_STATUS_CHANGED: "departments",
    ROLE_CREATED: "roles", ROLE_UPDATED: "roles", ROLE_DELETED: "roles",
    REFERENCE_ENTRY_CREATED: "lists", REFERENCE_ENTRY_UPDATED: "lists", REFERENCE_ENTRY_DELETED: "lists",
    OUTLET_CREATED: "lists", OUTLET_UPDATED: "lists", OUTLET_DELETED: "lists",
  },
  customers: {},
  "vip-products": {
    PAYMENT_SCHEME_CREATED: "schemes", PAYMENT_SCHEME_UPDATED: "schemes",
    TIER_LEVEL_CREATED: "tier-codes", TIER_LEVEL_UPDATED: "tier-codes", TIER_LEVEL_DEACTIVATED: "tier-codes",
    TIER_LEVEL_REACTIVATED: "tier-codes", TIER_LEVEL_DELETED: "tier-codes",
    DATA_CLEANUP_PURGED: "data-cleanup", DATA_CLEANUP_TESTING_MODE_CHANGED: "data-cleanup",
  },
  finance: {
    MONTH_CLOSED: "month-end-close", RECONCILIATION_SIGNED_OFF: "reconciliation", RECONCILIATION_VARIANCE_EXPLAINED: "reconciliation",
    FINANCIAL_HOLD_APPLIED: "collections", FINANCIAL_HOLD_RELEASED: "collections", COLLECTION_FOLLOW_UP_RECORDED: "collections",
    CLOSED_MONTH_CHANGED_AFTER_CLOSE: "month-end-close",
  },
  sales: { IGP_SERIES_ISSUED: "igp", IGP_PROJECT_CREATED: "igp-projects", IGP_UNIT_CREATED: "igp-projects" },
  commissions: {
    COMMISSION_POSITION_RATE_SET: "commissions", COMMISSION_POSITION_RATE_APPLIED: "commissions",
    COMMISSION_RATE_SET: "commissions", COMMISSION_RATE_REMOVED: "commissions",
    COMMISSION_RATE_PERIOD_CREATED: "rates", COMMISSION_RATE_PERIOD_UPDATED: "rates", COMMISSION_RATE_PERIOD_REMOVED: "rates",
    // Payout list and payout events open the default Commissions tab, which hosts the payout bar.
    COMMISSION_CLAWBACK_RAISED: "recovery", COMMISSION_CLAWBACK_RECOVERED: "recovery", COMMISSION_CLAWBACK_WRITTEN_OFF: "recovery",
    COMMISSION_REFUND_PAID: "recovery", COMMISSION_REFUND_UNDONE: "recovery",
    COMMISSION_ALLOWANCE_REVIEWED: "allowances",
  },
  "stay-points": {
    RESORT_BILL_ENTERED: "resort-bills", POS_BILLS_UPLOADED: "resort-bills", RESORT_BILL_APPROVED: "resort-bills", RESORT_BILL_REFUNDED: "resort-bills", RESORT_BILL_DECLINED: "resort-bills",
    MEMBER_RECEIPT_SENT: "member-receipts", MEMBER_RECEIPT_SAVED: "member-receipts", MEMBER_RECEIPT_DECLINED: "member-receipts",
    COMPASSIONATE_WAIVER_REQUESTED: "waivers", COMPASSIONATE_WAIVER_GRANTED: "waivers", COMPASSIONATE_WAIVER_REFUSED: "waivers",
    LATE_PAYMENT_HOLD_APPLIED: "late-payments", LATE_PAYMENT_RECHECKED: "late-payments", LATE_PAYMENT_LOSS_CONFIRMED: "late-payments",
    DATE_FIX_REQUESTED: "late-payments", DATE_FIX_APPROVED: "late-payments", DATE_FIX_REJECTED: "late-payments",
  },
};

/** Booking events are kept with Stay Points in the audit history but open the Bookings area. */
function to(tab: AdminAreaTabValue<"bookings">, actions: readonly string[]): Record<string, NotificationDestination> {
  return Object.fromEntries(actions.map((action) => [action, { area: "bookings", tab }]));
}

/** Events that open another area entirely (the customer export moved to Reports). */
const ACTION_DESTINATIONS: Partial<Record<AuditModule, Readonly<Record<string, NotificationDestination>>>> = {
  customers: { CUSTOMERS_EXPORTED: { area: "reports", tab: "customers" } },
  "stay-points": {
    ...to("stays", ["STAY_REQUESTED", "STAY_CONFIRMED", "STAY_PAYMENT_NEEDED", "STAY_PAYMENT_APPROVED", "STAY_MONEY_SETTLED", "STAY_DECLINED", "STAY_CANCELLED", "STAY_CANCELLED_LATE", "STAY_CHECKED_IN", "STAY_COMPLETED", "STAY_NO_SHOW"]),
    ...to("tables", ["TABLE_REQUESTED", "TABLE_CONFIRMED", "TABLE_DECLINED", "TABLE_CANCELLED", "TABLE_COMPLETED", "TABLE_MISSED"]),
    ...to("waiting", ["ROOM_WAIT_JOINED", "ROOM_WAIT_OFFERED", "ROOM_WAIT_ENDED"]),
    ...to("setup", ["BOOKING_PLACE_CHANGED", "BOOKING_ROOM_CHANGED", "BOOKING_HOLIDAY_ADDED", "BOOKING_HOLIDAY_REMOVED"]),
  },
};

export function notificationDestination({ module, action }: Pick<AuditEventView, "module" | "action">): NotificationDestination {
  const destination = ACTION_DESTINATIONS[module]?.[action];
  if (destination) return destination;
  // Stored audit rows are data, not a type guarantee. An unknown module from an older
  // row must not crash the shell, so fall back to the Organization area.
  const area = (MODULE_PRIMARY_NAV as Readonly<Record<string, AdminAreaKey>>)[module] ?? "organization";
  const tab = ACTION_TABS[module]?.[action] ?? (MODULE_PRIMARY_TAB as Readonly<Record<string, string>>)[module] ?? "staff";
  // Setup tabs (points table, holidays, lists, IGP projects) live in Settings.
  const inArea = (key: AdminAreaKey) => (ADMIN_AREA_TABS[key] as readonly { value: string }[]).some(({ value }) => value === tab);
  return !inArea(area) && inArea("vip-products") ? { area: "vip-products", tab } : { area, tab };
}

/** Type guard: the nav key is an area with tabs. */
export function isAreaNavKey(navKey: AdminNavKey): navKey is AdminAreaKey {
  return Object.hasOwn(ADMIN_AREA_TABS, navKey);
}

/** Reverse map: every audit module whose badge renders on the given nav key. */
export function modulesForNavKey(navKey: AdminNavKey): AuditModule[] {
  return (Object.entries(MODULE_PRIMARY_NAV) as Array<[AuditModule, AdminNavKey]>)
    .filter(([, key]) => key === navKey)
    .map(([module]) => module);
}
