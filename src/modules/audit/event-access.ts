import type { AdminModuleId } from "@/modules/identity/permissions";

/**
 * Actor classification stored on an audit row. `unattributed` covers legacy
 * rows and any writer that could not prove who acted; it is never guessed.
 * `public` and `system` mark verified non-human origins (a public application,
 * an automated job). `customer` is a VIP member using the member app; the record
 * is the membership, never a staff account.
 */
export type AuditActorClass = "super_admin" | "admin" | "operator" | "customer" | "public" | "system" | "unattributed";

export function auditActorClass(roles: readonly string[] | null): AuditActorClass {
  if (roles?.includes("super_admin")) return "super_admin";
  if (roles?.includes("admin")) return "admin";
  return roles?.length ? "operator" : "unattributed";
}

/** Security and session events. They never appear in Activity or the bell. */
export const SECURITY_ACTIONS = [
  "ACCOUNT_PASSWORD_RESET", "LOGIN_FAILED", "LOGIN_SUCCESS", "LOGOUT", "PASSWORD_CHANGED",
  "PASSWORD_RESET_REQUESTED", "ACCESS_DENIED", "SESSION_PASSWORD_CHANGED", "SESSION_SIGN_IN",
  "SESSION_SIGN_IN_DENIED", "SESSION_SIGN_OUT", "PERMANENT_DELETE_SETTING_CHANGED",
  "MEMBER_APP_OPENED", "MEMBER_APP_SIGN_IN", "MEMBER_APP_LOCKED",
] as const;

/**
 * Actions that are not business activity for anyone. Permanent deletes stay in
 * the Delete notes instead (doc 12). A closed-month event remains eligible.
 * A member changing their own picture or claiming their points is history, not work for staff.
 */
export const NON_ACTIVITY_ACTIONS = [...SECURITY_ACTIONS, "DATA_CLEANUP_PURGED", "MEMBER_APP_PHOTO_CHANGED", "MEMBER_POINTS_CLAIMED", "MEMBER_AUTO_CLAIM_CHANGED"] as const;

const SECURITY = new Set<string>(SECURITY_ACTIONS);
const NON_ACTIVITY = new Set<string>(NON_ACTIVITY_ACTIONS);

/** Some writers store dotted lower-case names (`session.sign_in`); match them to the upper-case list. */
function normalizeAction(action: string): string {
  return action.toUpperCase().replace(/[.\-\s]+/g, "_");
}

export function isSecurityAction(action: string): boolean {
  return SECURITY.has(normalizeAction(action));
}

export function isActivityAction(action: string): boolean {
  return !NON_ACTIVITY.has(normalizeAction(action));
}

/** The admin modules whose View box covers one audit module. Unknown modules fail closed. */
const MODULE_ACCESS: Readonly<Record<string, readonly AdminModuleId[]>> = {
  organization: ["staff", "departments", "roles", "accounts"],
  "sales-network": ["sales-network", "sales-network-members", "sales-network-genealogy"],
  accreditation: ["accreditation-registrations", "accreditation-records", "accreditation-renewals", "sales-network"],
  customers: ["customers"],
  "vip-products": ["vip-products"],
  experiences: ["experiences"],
  contracts: ["sales", "vip-products"],
  finance: ["finance"],
  sales: ["sales"],
  commissions: ["commissions"],
  membership: ["membership"],
  "stay-points": ["stay-points"],
};

export function auditModuleAccess(module: string): readonly AdminModuleId[] {
  return MODULE_ACCESS[module] ?? [];
}

/**
 * Staff-only areas. A dual staff-and-seller account acting in one of these is
 * performing staff work, so its action never follows the sales tree. Work in the
 * seller business areas is proven seller capacity.
 */
const STAFF_ONLY_MODULES = new Set(["organization", "finance", "accreditation", "vip-products", "experiences"]);

export function isSellerActivityModule(module: string): boolean {
  return module in MODULE_ACCESS && !STAFF_ONLY_MODULES.has(module);
}

export type AuditSurface = "activity" | "audit" | "security";

export type AuditViewer = {
  id: string;
  roles: readonly string[];
  /** The viewer's own sales-network member id, when the account is linked to one. */
  memberId?: string | null;
  /** The modules the viewer may View (existing area permission). */
  modules: ReadonlySet<AdminModuleId>;
  /** Explicit Security and Compliance permission (never enough to see a Super Administrator). */
  oversight: boolean;
};

export type AuditSubject = {
  actorId: string | null;
  actorClass: string | null | undefined;
  /** The acting account's member id, resolved from the account link. */
  actorMemberId?: string | null;
  module: string;
  action: string;
  /** True only when continuous supervision of the acting seller was proven at the event time. */
  supervised?: boolean;
};

const SUPER_ADMIN = "super_admin";
const ADMIN = "admin";
const SALES_LEADERS = new Set(["svd", "ssm", "sm"]);

export function isSuperAdminViewer(viewer: Pick<AuditViewer, "roles">): boolean {
  return viewer.roles.includes(SUPER_ADMIN);
}

function isAdminViewer(viewer: Pick<AuditViewer, "roles">): boolean {
  return viewer.roles.includes(ADMIN);
}

function isSalesLeaderViewer(viewer: Pick<AuditViewer, "roles">): boolean {
  return viewer.roles.some((role) => SALES_LEADERS.has(role));
}

function canViewModule(viewer: AuditViewer, module: string): boolean {
  if (isSuperAdminViewer(viewer)) return true;
  const required = auditModuleAccess(module);
  return required.some((moduleId) => viewer.modules.has(moduleId));
}

/**
 * The single visibility policy for the bell, its counts, the red dots, Activity
 * and the audit history. Scoping happens here, on the server, before any row or
 * total is returned. Anything not proven visible fails closed.
 */
export function canSeeAuditEvent(viewer: AuditViewer, event: AuditSubject, surface: AuditSurface): boolean {
  const security = isSecurityAction(event.action);
  const superAdmin = isSuperAdminViewer(viewer);
  const oversight = superAdmin || viewer.oversight;

  if (surface === "activity") {
    if (!isActivityAction(event.action)) return false;
  } else if (surface === "security") {
    if (!security || !oversight) return false;
  } else if (security) {
    // Security events live only in the separate Security and Compliance view.
    return false;
  }

  if (!canViewModule(viewer, event.module)) return false;

  const isSelf = Boolean(viewer.id) && event.actorId === viewer.id;
  switch (event.actorClass) {
    case "super_admin":
      return superAdmin;
    case "admin":
      return superAdmin || isSelf;
    case "customer":
    case "public":
    case "system":
      return superAdmin || isAdminViewer(viewer);
    case "operator":
      if (superAdmin || isAdminViewer(viewer) || isSelf) return true;
      return Boolean(event.supervised) && isSalesLeaderViewer(viewer);
    default:
      // An older row with no classification is Super Administrator–only history.
      return superAdmin;
  }
}

/** Eligible activity can be unread, including the viewer's own action (owner decision, 2026-12-13). */
export function isUnreadActivity(_viewer: Pick<AuditViewer, "id">, event: AuditSubject): boolean {
  return isActivityAction(event.action);
}
