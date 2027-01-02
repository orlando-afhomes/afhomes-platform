import type { AccountStatus } from "@/modules/accounts/types";
import type { CustomRoleAccess, DevIdentity, DevRole } from "@/modules/identity/types";
import { activeRoles } from "@/modules/identity/active-roles";

export type AdminModuleId =
  | "dashboard"
  // Parent navigation scope only; never granted to any role (deny by default).
  // The standalone Organization page was replaced by Departments/Roles/Staff.
  | "organization"
  | "departments"
  | "roles"
  | "staff"
  | "accounts"
  | "sales-network"
  | "sales-network-members"
  | "sales-network-genealogy"
  | "accreditation-registrations"
  | "accreditation-records"
  | "accreditation-renewals"
  | "accreditation"
  | "customers"
  | "vip-products"
  | "experiences"
  | "sales"
  // Parent navigation scopes only; never granted to any role (deny by default).
  | "sales-group"
  | "finance-group"
  | "membership-group"
  | "insights-group"
  | "finance"
  | "commissions"
  | "membership"
  | "stay-points"
  | "redemption"
  | "reports"
  | "audit-logs";

// Approved operation-level permissions. Presentation/contract boundaries only;
// backend authorization remains authoritative.
export type AdminOperation =
  | "organization.departments.manage"
  | "organization.staff.manage"
  | "organization.roles.manage"
  /** Propose or apply module, action and special-permission changes to other roles. */
  | "organization.roles.access.manage"
  /** Propose or apply Own/Team/All and downline record-scope changes to other roles. */
  | "organization.roles.scope.manage"
  /** Request account role assignments or removals; a Super Administrator approves non-Super requests. */
  | "organization.roles.assign.request"
  /** Maintain the admin-managed lists: program categories, government ID types, banks and outlets (Administrator, Super Administrator). */
  | "settings.lists.manage"
  /** Change the public /verify search limit: tries per device and reset time (Super Administrator only; owner decision 2026-12-02). */
  | "settings.security.manage"
  | "admin.protected"
  | "vip-products.manage"
  /** Approve and activate a complete Draft VIP product (Super Administrator only). */
  | "vip-products.approve"
  /** Create, edit, archive and restore public website Experiences content (Administrator, Super Administrator). */
  | "experiences.manage"
  | "contracts.approve"
  | "vip-documents.print"
  | "finance.verify"
  | "finance.refund"
  | "finance.reconcile"
  | "finance.reports.view"
  /** Compare platform source totals with the workbook, sign off or explain differences (docs 11 and 12; Administrator, Super Administrator, Finance). */
  | "reconciliation.manage"
  /** Approve a staff history-entry batch before its records are saved (Administrator, Super Administrator; never the person who entered it). Owner decision 2026-12-13. */
  | "history.approve"
  /** Type and submit old sellers and old VIP sales (Clerk, Administrator, Super Administrator). Saving them needs another person with history.approve. */
  | "history.enter"
  | "commission.approve"
  | "commission.payout"
  | "commission.payout.prepare"
  /** Pay an already-released commission at once, outside the month-end list (owner decision 2026-12-08; Finance, Administrator, Super Administrator, and any department role granted it). */
  | "commission.payout.early"
  | "commission.rates.manage"
  | "commission.clawback.collect"
  | "commission.clawback.writeOff"
  | "commission.viewOwn"
  | "commission.viewTeam"
  /** Complete, edit and submit customer registrations (Clerk, Administrator, Super Administrator). */
  | "customers.manage"
  /** Start and edit one's OWN customer draft only; never submit it (sellers, doc 04 section 5). */
  | "customers.draft"
  /** Approve, send back or reject a submitted customer registration (Administrator, Super Administrator; doc 04 section 5). */
  | "customers.approve"
  /** Customer export (personal data in bulk): Admin and Super Administrator only. */
  | "customers.export"
  /** Staff Customer Search of active VIP cards (Super Administrator, Administrator, Clerk, Finance; UI21). Never public (R11). */
  | "customers.lookup"
  | "contracts.prepare"
  | "payments.submit"
  | "igp.enter"
  | "igp.manage"
  | "membership.activate"
  /** Give a member the one-time app code after checking their ID (Finance, Administrator, Super Administrator; member portal, 2026-12-27). The server also checks the role itself. */
  | "membership.app-code"
  | "stay-points.enter"
  | "stay-points.approve"
  | "stay-points.refund"
  | "stay-points.waiver"
  /** Ask for, and approve, a corrected receipt date or due date (doc 07, 2026-12-27). */
  | "vip.datefix.request"
  | "vip.datefix.approve"
  /** Recheck or confirm the loss of gifts held for late payment (doc 09, 2026-12-27). */
  | "vip.latepay.review"
  /** Report a lost card and see its QR; approve the replacement; export the POS card list (2026-12-27). */
  | "vip.card.request"
  | "vip.card.approve"
  | "vip.pos.export"
  /** Upload a POS file of bills (doc 09, 2026-12-27). */
  | "vip.pos.upload"
  /** Hotel, entrance, counter, cases, messages and reports (2026-12-27). */
  | "vip.stay.manage"
  | "vip.email.send"
  | "vip.entrance.record"
  | "vip.entrance.supervise"
  | "vip.counter.approve"
  | "vip.counter.collect"
  | "vip.counter.supervise"
  | "vip.accounting"
  | "vip.case.record"
  | "vip.case.decide"
  | "vip.reports.view"
  | "vip.settings.manage"
  /** Ask for, and approve, extra card years, points corrections and contact changes (doc 01, 2026-12-27). */
  | "vip.change.request"
  | "vip.change.approve"
  /** Create, edit and end Promo Points promos (Administrator, Super Administrator; owner ruling 2026-11-13). */
  | "promos.manage"
  /** Record and void Promo Points use (Clerk, Administrator, Super Administrator). */
  | "promo-points.use"
  /** Record, cancel, complete and mark no-show on points bookings (office staff, Administrator, Super Administrator; doc 10 section 9.2). */
  | "redemption.book"
  /** Maintain the points-per-night table, holiday calendar, venues and cut-offs (Administrator, Super Administrator; doc 10 section 16). */
  | "redemption.configure"
  | "audit.read"
  /** Security and Compliance history (owner-approved activity plan). Explicitly granted to an Administrator; never exposes Super Administrator actions. */
  | "audit.oversight"
  /** Super Administrator only: permanent delete (owner decisions, 2026-12-09; Testing-mode gate removed 2026-12-13). */
  | "data.purge"
  | "sales.viewOwn"
  | "sales.viewTeam"
  | "sales.viewAll"
  | "customers.viewOwn"
  | "customers.viewDownline"
  | "customers.viewAll"
  | "commission.viewAll"
  | "sales-network.create"
  | "sales-network.manage"
  | "sales-network.transfer"
  | "sales-network.status"
  /** See all members and perform top-level seller removal, vacant-seat and activation actions. */
  | "sales-network.oversight"
  /** Approve, correct and renew seller accreditation records. */
  | "accreditation.approve";

/** The four boxes of the approved role access model (owner decision, 2026-12-09). */
export type ModuleAction = "view" | "create" | "edit" | "delete";
export const MODULE_ACTIONS: readonly ModuleAction[] = ["view", "create", "edit", "delete"];

/** A stored box grant, for example `crud:customers:edit`. */
export type ModuleActionGrant = `crud:${AdminModuleId}:${ModuleAction}`;
export const CRUD_GRANT_PREFIX = "crud:";

export function crudGrant(moduleId: AdminModuleId, action: ModuleAction): ModuleActionGrant {
  return `${CRUD_GRANT_PREFIX}${moduleId}:${action}` as ModuleActionGrant;
}

/** Reads a `crud:<module>:<action>` id, or null when it is not a valid box grant. */
export function parseCrudGrant(grantId: string): { moduleId: AdminModuleId; action: ModuleAction } | null {
  if (!grantId.startsWith(CRUD_GRANT_PREFIX)) return null;
  const [moduleId, action, extra] = grantId.slice(CRUD_GRANT_PREFIX.length).split(":");
  if (extra !== undefined || !ALL_MODULE_IDS.has(moduleId as AdminModuleId)) return null;
  if (!MODULE_ACTIONS.includes(action as ModuleAction)) return null;
  return { moduleId: moduleId as AdminModuleId, action: action as ModuleAction };
}

/**
 * Modules whose Create, Edit and Delete boxes are never offered: audit history stays
 * read-only for ordinary roles (doc 12 section 6). The Super Administrator's permanent
 * delete is a separate operation (`data.purge`), not a box.
 */
export const READ_ONLY_MODULES: ReadonlySet<AdminModuleId> = new Set(["audit-logs"]);

/**
 * Screens that only read: the role grid disables Create, Edit and Delete for them
 * (owner instruction 2026-12-10). The same set validates delegated grants on the server.
 */
export const VIEW_ONLY_MODULES: ReadonlySet<AdminModuleId> = new Set([...READ_ONLY_MODULES, "dashboard", "reports"]);

/** Editable record-scope flags; they sit outside the CRUD grid. */
export const RECORD_SCOPE_OPERATIONS: ReadonlySet<AdminOperation> = new Set([
  "sales.viewOwn",
  "sales.viewTeam",
  "sales.viewAll",
  "commission.viewOwn",
  "commission.viewTeam",
  "commission.viewAll",
  "customers.viewOwn",
  "customers.viewDownline",
  "customers.viewAll",
]);

/** Special permissions only a Super Administrator may assign or remove. */
export const ACCESS_MANAGEMENT_OPERATIONS: ReadonlySet<AdminOperation> = new Set([
  "organization.roles.access.manage",
  "organization.roles.scope.manage",
  "organization.roles.assign.request",
]);

/** The record-scope choices offered to role editors. */
export const RECORD_SCOPE_GROUPS: ReadonlyArray<{ label: string; operations: ReadonlyArray<SpecialPermissionEntry> }> = [
  {
    label: "Sales and contracts",
    operations: [
      { operation: "sales.viewOwn", label: "Own sales", description: "See sales and contracts linked to the person's own seller account." },
      { operation: "sales.viewTeam", label: "Team sales", description: "See sales, contracts and downline within the person's recorded sales team." },
      { operation: "sales.viewAll", label: "All sales", description: "See every sale, contract and payment." },
    ],
  },
  {
    label: "Customers",
    operations: [
      { operation: "customers.viewOwn", label: "Own customers", description: "See customers owned by the person's own seller account." },
      { operation: "customers.viewDownline", label: "Downline customers", description: "See customers owned by the person's downline." },
      { operation: "customers.viewAll", label: "All customers", description: "See every customer." },
    ],
  },
  {
    label: "Commissions",
    operations: [
      { operation: "commission.viewOwn", label: "Own commissions", description: "See commissions payable to the person's own seller account." },
      { operation: "commission.viewTeam", label: "Team commissions", description: "See commissions for the person's downline without payout evidence." },
      { operation: "commission.viewAll", label: "All commissions", description: "See every commission record." },
    ],
  },
];

/**
 * The Create, Edit and Delete boxes each operation implies on day one. View is added
 * by the caller. An operation not listed here is a named approval or a record-scope flag.
 */
const OPERATION_ACTION_GRANTS: Partial<Record<AdminOperation, readonly { module: AdminModuleId; actions: readonly Exclude<ModuleAction, "view">[] }[]>> = {
  "organization.departments.manage": [{ module: "departments", actions: ["create", "edit", "delete"] }],
  "organization.staff.manage": [{ module: "staff", actions: ["create", "edit", "delete"] }],
  "organization.roles.manage": [{ module: "roles", actions: ["create", "edit", "delete"] }],
  "vip-products.manage": [{ module: "vip-products", actions: ["create", "edit", "delete"] }],
  "experiences.manage": [{ module: "experiences", actions: ["create", "edit", "delete"] }],
  "commission.payout.prepare": [{ module: "commissions", actions: ["create"] }],
  "commission.rates.manage": [{ module: "commissions", actions: ["edit"] }],
  "commission.payout": [{ module: "commissions", actions: ["delete"] }],
  "membership.activate": [{ module: "membership", actions: ["edit"] }],
  "customers.manage": [{ module: "customers", actions: ["create", "edit"] }],
  "customers.draft": [{ module: "customers", actions: ["create", "edit", "delete"] }],
  "contracts.prepare": [{ module: "sales", actions: ["create", "edit", "delete"] }],
  "payments.submit": [{ module: "finance", actions: ["create", "edit"] }],
  "finance.refund": [{ module: "finance", actions: ["delete"] }],
  "igp.enter": [{ module: "sales", actions: ["create", "edit"] }],
  "stay-points.enter": [{ module: "stay-points", actions: ["create"] }],
  "stay-points.refund": [{ module: "stay-points", actions: ["delete"] }],
  "sales-network.create": [{ module: "sales-network", actions: ["create"] }, { module: "sales-network-members", actions: ["create"] }],
  "sales-network.manage": [{ module: "sales-network", actions: ["edit"] }, { module: "sales-network-members", actions: ["edit"] }],
  "sales-network.transfer": [{ module: "sales-network", actions: ["edit"] }, { module: "sales-network-members", actions: ["edit"] }],
  "sales-network.status": [{ module: "sales-network", actions: ["delete"] }, { module: "sales-network-members", actions: ["delete"] }],
};

/**
 * Ordinary CRUD operations whose endpoint already checks the matching module
 * action. The grid's box is the real gate; the legacy operation stays in day-one
 * defaults but must not be a second grant the role editor cannot tick. Approvals,
 * the draft-vs-submit split, the Clerk's cross-module receipt/payout entry and the
 * payout gate stay operation-only.
 */
const BOX_SATISFIED_OPERATIONS: ReadonlySet<AdminOperation> = new Set([
  "organization.departments.manage",
  "organization.staff.manage",
  "organization.roles.manage",
  "vip-products.manage",
  "experiences.manage",
  "commission.rates.manage",
  "contracts.prepare",
  "igp.enter",
  "stay-points.enter",
  "sales-network.create",
  "sales-network.manage",
  "sales-network.transfer",
  "sales-network.status",
]);

/**
 * Modules whose current server gate is the module itself, so today's access implies
 * boxes beyond View. The map records the same defaults (section 4). Every other
 * Create/Edit/Delete box comes from the operation mapping above.
 */
const MODULE_DEFAULT_ACTIONS: Partial<Record<AdminModuleId, readonly Exclude<ModuleAction, "view">[]>> = {
  accounts: ["create", "edit", "delete"],
  "accreditation-registrations": ["edit"],
};

/**
 * Roles whose cross-module operations still have no page (role-actions.md section 4.8,
 * open question 1). Their day-one boxes come only from modules they already hold; the
 * operation itself still authorizes the action, as before, until the owner decides.
 */
const NO_CROSS_MODULE_BOXES: ReadonlySet<DevRole> = new Set(["clerk", "gsd"]);

/**
 * The proposed rule-required approvals (role-actions.md section 1.3). A save that would
 * leave one with no active holder is refused unless the editor confirms the warning.
 */
export const RULE_REQUIRED_OPERATIONS: readonly AdminOperation[] = [
  "contracts.approve",
  "finance.verify",
  "finance.refund",
  "customers.approve",
  "membership.activate",
  "commission.approve",
  "commission.payout",
  "commission.clawback.collect",
];

/** Super Administrator-only permissions that no other role may be given. */
export const SUPER_ADMIN_ONLY_OPERATIONS: ReadonlySet<AdminOperation> = new Set(["admin.protected", "data.purge"]);

export type SpecialPermissionEntry = { operation: AdminOperation; label: string; description: string };
export type SpecialPermissionGroup = { label: string; operations: ReadonlyArray<SpecialPermissionEntry> };

export const SPECIAL_PERMISSION_GROUPS: ReadonlyArray<SpecialPermissionGroup> = [
  {
    label: "Contracts and sales",
    operations: [
      { operation: "organization.roles.access.manage", label: "Manage role access", description: "Propose changes to other roles' modules, actions and special permissions. A Super Administrator applies them immediately or approves a proposal." },
      { operation: "organization.roles.scope.manage", label: "Manage role record scope", description: "Propose Own, Team, All and downline record-scope changes to other roles. A Super Administrator approves proposals." },
      { operation: "organization.roles.assign.request", label: "Request role assignments", description: "Request assigning or removing System and Custom roles on accounts. Super Administrator changes apply immediately; other requests wait for approval." },
      { operation: "sales-network.oversight", label: "Sales Network oversight", description: "See all network members and use top-level seller removal, vacant-seat and activation actions." },
      { operation: "accreditation.approve", label: "Accreditation approval", description: "Approve seller applications and correct or renew accreditation records." },
      { operation: "contracts.approve", label: "Contract approvals", description: "Finalize contracts, approve sales, Non-Standard terms, corrections and month close." },
      { operation: "vip-documents.print", label: "Print VIP Documents", description: "Preview, print and download VIP documents when the contract also meets the signing and verified-payment rules." },
      { operation: "finance.verify", label: "Verify receipts", description: "Verify, reject or return receipts and resolve unmatched receipts." },
      { operation: "finance.refund", label: "Refunds and reversals", description: "Reverse or refund verified money and decide contract cancellations." },
      { operation: "customers.approve", label: "Customer approvals", description: "Approve, send back, reject or correct customer registrations." },
      { operation: "customers.export", label: "Customer export", description: "Export the full customer list and personal data." },
      { operation: "customers.lookup", label: "Customer search", description: "Staff search of active VIP cards." },
      { operation: "igp.manage", label: "IGP management", description: "Approve or cancel IGP sales, thresholds, grant rules and JAD accreditation." },
      { operation: "vip-products.approve", label: "Product approval", description: "Approve and activate a Draft product, or change approved economic terms. Super Administrator only." },
    ],
  },
  {
    label: "Finance and commissions",
    operations: [
      { operation: "finance.reconcile", label: "Finance reconciliation shortcut", description: "Show the reconciliation shortcut on the Finance dashboard." },
      { operation: "finance.reports.view", label: "Collections report", description: "View the Finance-only Payments Received report." },
      { operation: "reconciliation.manage", label: "Monthly Check", description: "Compare source totals, sign off or explain differences and switch the month." },
      { operation: "history.enter", label: "Old records entry", description: "Type and submit sellers and VIP sales from before this system. Another Administrator approves them before they are saved." },
      { operation: "history.approve", label: "History approval", description: "Approve a staff history-entry batch before its records are saved. Administrator and Super Administrator only; never the person who entered it." },
      { operation: "commission.approve", label: "Commission approval", description: "Approve, cancel, edit a recorded rate or hold commissions, and save allowance reviews." },
      { operation: "commission.payout", label: "Commission payouts", description: "Record, confirm, bulk and void commission payouts." },
      { operation: "commission.payout.early", label: "Payout Early", description: "Pay an already-released commission outside the month-end list." },
      { operation: "commission.clawback.collect", label: "Collect clawbacks", description: "Record recovery against a clawback." },
      { operation: "commission.clawback.writeOff", label: "Write off clawbacks", description: "Close an unrecoverable clawback balance." },
    ],
  },
  {
    label: "Membership and stay points",
    operations: [
      { operation: "membership.activate", label: "Membership activation", description: "Activate memberships and record the Card Claim Date." },
      { operation: "membership.app-code", label: "Member app code", description: "Give a VIP member the one-time code that opens their app. Works only for Finance, Administrator and Super Administrator." },
      { operation: "stay-points.approve", label: "Resort bill approval", description: "Approve a resort bill and release a due tranche." },
      { operation: "stay-points.refund", label: "Resort bill refund", description: "Refund or void a resort bill; the original entry stays." },
      { operation: "stay-points.waiver", label: "Compassionate waiver", description: "Waive a rule for a special case." },
      { operation: "vip.datefix.request", label: "Date fix request", description: "Ask to correct a receipt date or a due date." },
      { operation: "vip.datefix.approve", label: "Date fix approval", description: "Approve or reject another person's date fix." },
      { operation: "vip.latepay.review", label: "Late payment review", description: "Recheck or confirm the loss of gifts held for late payment." },
      { operation: "vip.card.request", label: "Card QR and lost card", description: "Show a card's QR and report a lost, stolen or damaged card." },
      { operation: "vip.card.approve", label: "Card replacement approval", description: "Approve or reject another person's card replacement." },
      { operation: "vip.pos.export", label: "POS card list export", description: "Download the list of active cards for the POS." },
      { operation: "vip.stay.manage", label: "Hotel stays", description: "Book, check in and check out stays paid with Stay Points." },
      { operation: "vip.email.send", label: "Member emails and points QR", description: "Issue Points QR codes and send member messages." },
      { operation: "vip.entrance.record", label: "Entrance desk", description: "Record visits and refused entry." },
      { operation: "vip.entrance.supervise", label: "Entrance supervisor", description: "Void visits and close the day." },
      { operation: "vip.counter.approve", label: "Counter approval (VIP Officer)", description: "Approve a VIP discount at a counter." },
      { operation: "vip.counter.collect", label: "Counter payment (cashier)", description: "Collect payment for an approved slip." },
      { operation: "vip.counter.supervise", label: "Counter supervisor", description: "Void slips and manage paper pads." },
      { operation: "vip.accounting", label: "Daily counter check", description: "Check POS lines and sign the daily check." },
      { operation: "vip.case.record", label: "Misuse cases", description: "Open a case and record the answer." },
      { operation: "vip.case.decide", label: "Misuse decisions", description: "Decide a misuse case." },
      { operation: "vip.reports.view", label: "VIP reports", description: "Points and entrance reports and complaints." },
      { operation: "vip.settings.manage", label: "VIP settings", description: "Room prices, holidays, fees, counters and limits." },
      { operation: "vip.pos.upload", label: "POS bill upload", description: "Upload a POS file of bills; each bill still needs approval." },
      { operation: "vip.change.request", label: "VIP change request", description: "Ask for extra card years, a points correction or a contact change." },
      { operation: "vip.change.approve", label: "VIP change approval", description: "Approve or reject another person's VIP change request." },
    ],
  },
  {
    label: "Settings and audit",
    operations: [
      { operation: "settings.lists.manage", label: "Reference lists", description: "Maintain program categories, ID types, banks, outlets and other lists." },
      { operation: "settings.security.manage", label: "Public Verify limit", description: "Change the public verification search limit. Super Administrator only." },
      { operation: "audit.read", label: "Read audit history", description: "View the privacy-projected audit log." },
      { operation: "audit.oversight", label: "Security and Compliance", description: "View security and session events in the separate oversight history. Never shows Super Administrator actions to another role." },
      { operation: "redemption.book", label: "Bookings", description: "Answer and record room stays, restaurant tables and the waiting list." },
      { operation: "redemption.configure", label: "Booking setup", description: "Open or close a place and change its rooms, prices, table times and holidays." },
      { operation: "promos.manage", label: "Promo setup", description: "Create, edit and end Promo Points promos. Retired with the mock layer." },
      { operation: "promo-points.use", label: "Promo Points use", description: "Record and void Promo Points use. Retired with the mock layer." },
    ],
  },
];

const BASE_MODULES: readonly AdminModuleId[] = ["dashboard"];

// Business modules (interim grants pending the D-series decisions). Record-level scope and
// operation grants below decide what each role can actually do inside a module.
const BUSINESS_ADMIN_MODULES: readonly AdminModuleId[] = ["customers", "sales", "commissions", "membership", "stay-points", "redemption", "reports", "audit-logs"];
const SELLER_BUSINESS_MODULES: readonly AdminModuleId[] = ["customers", "sales", "commissions", "membership", "stay-points", "reports"];
const OST_BUSINESS_MODULES: readonly AdminModuleId[] = ["customers", "sales", "commissions", "membership", "stay-points", "reports"];

// Approved scoped module baseline. Organization management is split into
// Departments, Roles, and Staff submodules. Unresolved modules remain denied.
// Departments organize staff only; access comes from System and Custom roles.
const ROLE_MODULE_GRANTS: Record<DevRole, readonly AdminModuleId[]> = {
  super_admin: [...BASE_MODULES, "departments", "roles", "staff", "accounts", "vip-products", "experiences", "sales-network", "sales-network-members", "sales-network-genealogy", "accreditation-registrations", "accreditation-records", "accreditation-renewals", ...BUSINESS_ADMIN_MODULES],
  admin: [...BASE_MODULES, "departments", "roles", "staff", "accounts", "vip-products", "experiences", "sales-network", "sales-network-members", "sales-network-genealogy", "accreditation-registrations", "accreditation-records", "accreditation-renewals", ...BUSINESS_ADMIN_MODULES],
  hr: [...BASE_MODULES, "departments", "staff"],
  // Prototype-only General Service Department counter identity: scan, bookings and Promo Points use, no broad access.
  gsd: [...BASE_MODULES, "stay-points", "redemption"],
  // Interim baseline (doc 01 §3.2: module set per role stays open): the Clerk enters customers, contracts, receipts
  // and new sellers. Seller entry needs the Sales Network area and its member list; approval stays with Admin.
  clerk: [...BASE_MODULES, "customers", "sales", "sales-network", "sales-network-members", "accreditation-registrations", "stay-points"],
  finance: [...BASE_MODULES, "finance", "commissions", "membership", "stay-points", "redemption", "reports"],
  svd: [...BASE_MODULES, "sales-network", "sales-network-members", "sales-network-genealogy", ...SELLER_BUSINESS_MODULES],
  ssm: [...BASE_MODULES, "sales-network", "sales-network-members", "sales-network-genealogy", ...SELLER_BUSINESS_MODULES],
  sm: [...BASE_MODULES, "sales-network", "sales-network-members", "sales-network-genealogy", ...SELLER_BUSINESS_MODULES],
  ost: [...BASE_MODULES, "sales-network", "sales-network-members", "sales-network-genealogy", ...OST_BUSINESS_MODULES],
};

/** Every assignable system role, in display order. The prototype GSD counter role is dev-only. */
export const SYSTEM_ROLES: readonly DevRole[] = (Object.keys(ROLE_MODULE_GRANTS) as DevRole[]).filter((role) => role !== "gsd");

/** Module grants of a system role (static mock baseline). */
export function getRoleModuleGrants(role: DevRole): readonly AdminModuleId[] {
  return ROLE_MODULE_GRANTS[role] ?? [];
}

// Modules a Custom role may grant: every real module. Parent navigation scopes and
// the legacy "accreditation" id are never granted. A module only opens its page;
// sensitive actions still need their operation permission, and protected Super
// Administrator equivalence does not exist here.
export const DELEGABLE_MODULES: readonly AdminModuleId[] = [
  "dashboard",
  "departments",
  "roles",
  "staff",
  "accounts",
  "sales-network",
  "sales-network-members",
  "sales-network-genealogy",
  "accreditation-registrations",
  "accreditation-records",
  "accreditation-renewals",
  "customers",
  "vip-products",
  "experiences",
  "sales",
  "finance",
  "commissions",
  "membership",
  "stay-points",
  "redemption",
  "reports",
  "audit-logs",
] as const;

export const VIP_DOCUMENT_PRINT_OPERATION = "vip-documents.print";
const VIP_DOCUMENT_PRINT_GRANT = `op:${VIP_DOCUMENT_PRINT_OPERATION}`;

/** Operations that may be included in role access grids, stored with the prefix `op:`. */
export const DELEGABLE_OPERATIONS = [
  {
    id: "op:commission.payout.early",
    operation: "commission.payout.early",
    label: "Payout Early",
    description: "Pay a commission that is already released at any time, without waiting for the month-end payout list.",
  },
  {
    id: VIP_DOCUMENT_PRINT_GRANT,
    operation: VIP_DOCUMENT_PRINT_OPERATION,
    label: "Print VIP Documents",
    description: "Print VIP documents. Super Administrators already have access. For other users, this permission works only for active IMS/SMD staff.",
  },
  {
    id: "op:vip.datefix.request",
    operation: "vip.datefix.request",
    label: "Date Fix Request",
    description: "Ask to correct a receipt date or a due date.",
  },
  {
    id: "op:vip.datefix.approve",
    operation: "vip.datefix.approve",
    label: "Date Fix Approval",
    description: "Approve or reject another person's date fix.",
  },
  {
    id: "op:vip.latepay.review",
    operation: "vip.latepay.review",
    label: "Late Payment Review",
    description: "Recheck or confirm the loss of gifts held for late payment.",
  },
  {
    id: "op:vip.card.request",
    operation: "vip.card.request",
    label: "Card QR and Lost Card",
    description: "Show a card's QR and report a lost, stolen or damaged card.",
  },
  {
    id: "op:vip.card.approve",
    operation: "vip.card.approve",
    label: "Card Replacement Approval",
    description: "Approve or reject another person's card replacement.",
  },
  {
    id: "op:vip.pos.export",
    operation: "vip.pos.export",
    label: "POS Card List Export",
    description: "Download the list of active cards for the POS.",
  },
  {
    id: "op:vip.stay.manage",
    operation: "vip.stay.manage",
    label: "Hotel stays",
    description: "Book, check in and check out stays paid with Stay Points.",
  },
  {
    id: "op:vip.email.send",
    operation: "vip.email.send",
    label: "Member emails and points QR",
    description: "Issue Points QR codes and send member messages.",
  },
  {
    id: "op:vip.entrance.record",
    operation: "vip.entrance.record",
    label: "Entrance desk",
    description: "Record visits and refused entry.",
  },
  {
    id: "op:vip.entrance.supervise",
    operation: "vip.entrance.supervise",
    label: "Entrance supervisor",
    description: "Void visits and close the day.",
  },
  {
    id: "op:vip.counter.approve",
    operation: "vip.counter.approve",
    label: "Counter approval (VIP Officer)",
    description: "Approve a VIP discount at a counter.",
  },
  {
    id: "op:vip.counter.collect",
    operation: "vip.counter.collect",
    label: "Counter payment (cashier)",
    description: "Collect payment for an approved slip.",
  },
  {
    id: "op:vip.counter.supervise",
    operation: "vip.counter.supervise",
    label: "Counter supervisor",
    description: "Void slips and manage paper pads.",
  },
  {
    id: "op:vip.accounting",
    operation: "vip.accounting",
    label: "Daily counter check",
    description: "Check POS lines and sign the daily check.",
  },
  {
    id: "op:vip.case.record",
    operation: "vip.case.record",
    label: "Misuse cases",
    description: "Open a case and record the answer.",
  },
  {
    id: "op:vip.case.decide",
    operation: "vip.case.decide",
    label: "Misuse decisions",
    description: "Decide a misuse case.",
  },
  {
    id: "op:vip.reports.view",
    operation: "vip.reports.view",
    label: "VIP reports",
    description: "Points and entrance reports and complaints.",
  },
  {
    id: "op:vip.settings.manage",
    operation: "vip.settings.manage",
    label: "VIP settings",
    description: "Room prices, holidays, fees, counters and limits.",
  },
  {
    id: "op:vip.pos.upload",
    operation: "vip.pos.upload",
    label: "POS Bill Upload",
    description: "Upload a POS file of bills; each bill still needs approval.",
  },
  {
    id: "op:vip.change.request",
    operation: "vip.change.request",
    label: "VIP Change Request",
    description: "Ask for extra card years, a points correction or a contact change.",
  },
  {
    id: "op:vip.change.approve",
    operation: "vip.change.approve",
    label: "VIP Change Approval",
    description: "Approve or reject another person's VIP change request.",
  },
] as const satisfies ReadonlyArray<{ id: string; operation: AdminOperation; label: string; description: string }>;

export function getDelegableOperations(grantIds: readonly string[]): AdminOperation[] {
  return DELEGABLE_OPERATIONS.filter((entry) => grantIds.includes(entry.id)).map((entry) => entry.operation);
}

/** Display groups for the module checklist, in order. */
export const MODULE_GROUPS = ["Organization", "Sales Network", "Customers and Sales", "Finance", "Member Programs", "Reports and Audit"] as const;
export type ModuleGroup = (typeof MODULE_GROUPS)[number];

export const MODULE_CATALOG: ReadonlyArray<{ id: AdminModuleId; label: string; group: ModuleGroup }> = [
  { id: "dashboard", label: "Dashboard", group: "Organization" },
  { id: "departments", label: "Departments", group: "Organization" },
  { id: "roles", label: "Roles & Permissions", group: "Organization" },
  { id: "staff", label: "Staff & Access", group: "Organization" },
  { id: "accounts", label: "Staff Access", group: "Organization" },
  { id: "sales-network", label: "Sales Network", group: "Sales Network" },
  { id: "sales-network-members", label: "Sales Network Members", group: "Sales Network" },
  { id: "sales-network-genealogy", label: "Sales Network Genealogy", group: "Sales Network" },
  { id: "accreditation-registrations", label: "Accreditation Registrations", group: "Sales Network" },
  { id: "accreditation-records", label: "Accreditation Records", group: "Sales Network" },
  { id: "accreditation-renewals", label: "Accreditation Renewals", group: "Sales Network" },
  { id: "customers", label: "Customers", group: "Customers and Sales" },
  { id: "sales", label: "Sales", group: "Customers and Sales" },
  { id: "vip-products", label: "VIP Products and Contracts", group: "Customers and Sales" },
  { id: "experiences", label: "Experiences", group: "Customers and Sales" },
  { id: "finance", label: "Finance", group: "Finance" },
  { id: "commissions", label: "Commissions", group: "Finance" },
  { id: "membership", label: "Membership", group: "Member Programs" },
  { id: "stay-points", label: "Stay Points", group: "Member Programs" },
  { id: "redemption", label: "Bookings", group: "Member Programs" },
  { id: "reports", label: "Reports", group: "Reports and Audit" },
  { id: "audit-logs", label: "Audit Logs", group: "Reports and Audit" },
];

// Runtime mirror of the AdminModuleId union for validating persisted grants.
export const ALL_MODULE_IDS: ReadonlySet<AdminModuleId> = new Set([
  "dashboard",
  "organization",
  "departments",
  "roles",
  "staff",
  "accounts",
  "sales-network",
  "sales-network-members",
  "sales-network-genealogy",
  "accreditation-registrations",
  "accreditation-records",
  "accreditation-renewals",
  "accreditation",
  "customers",
  "vip-products",
  "experiences",
  "sales",
  "finance",
  "commissions",
  "membership",
  "stay-points",
  "redemption",
  "reports",
  "audit-logs",
]);

const ROLE_OPERATION_GRANTS: Record<DevRole, readonly AdminOperation[]> = {
  // Owner decisions OD-1 (2026-11-09) and full-control rule (2026-11-10):
  // Super Admin is authorized Finance personnel and holds the union of every
  // role's operations; docs 07 section 5.2 and 08 section 11.2 record this.
  super_admin: [
    "organization.departments.manage",
    "organization.staff.manage",
    "organization.roles.manage",
    "organization.roles.access.manage",
    "organization.roles.scope.manage",
    "organization.roles.assign.request",
    "sales.viewOwn",
    "sales.viewTeam",
    "sales.viewAll",
    "customers.viewOwn",
    "customers.viewDownline",
    "customers.viewAll",
    "commission.viewOwn",
    "commission.viewTeam",
    "commission.viewAll",
    "settings.lists.manage",
    "settings.security.manage",
    "promos.manage",
    "promo-points.use",
    "admin.protected",
    "vip-products.manage",
    "vip-products.approve",
    "experiences.manage",
    "contracts.approve",
    "finance.verify",
    "finance.refund",
    "finance.reconcile",
    "finance.reports.view",
    "reconciliation.manage",
    "history.approve",
    "history.enter",
    "commission.approve",
    "commission.payout",
    "commission.payout.prepare",
    "commission.payout.early",
    "commission.rates.manage",
    "commission.clawback.collect",
    "commission.clawback.writeOff",
    "sales-network.create",
    "sales-network.manage",
    "sales-network.transfer",
    "sales-network.status",
    "sales-network.oversight",
    "accreditation.approve",
    "customers.manage",
    "customers.draft",
    "customers.approve",
    "customers.export",
    "customers.lookup",
    "contracts.prepare",
    "payments.submit",
    "igp.enter",
    "igp.manage",
    "membership.activate",
    "membership.app-code",
    "vip.card.request",
    "vip.card.approve",
    "vip.pos.export",
    "vip.change.request",
    "vip.change.approve",
    "vip.datefix.request",
    "vip.datefix.approve",
    "vip.latepay.review",
    "vip.stay.manage",
    "vip.email.send",
    "vip.entrance.record",
    "vip.entrance.supervise",
    "vip.counter.approve",
    "vip.counter.collect",
    "vip.counter.supervise",
    "vip.accounting",
    "vip.case.record",
    "vip.case.decide",
    "vip.reports.view",
    "vip.settings.manage",
    "vip.pos.upload",
    "stay-points.enter",
    "stay-points.approve",
    "stay-points.refund",
    "stay-points.waiver",
    "redemption.book",
    "redemption.configure",
    "audit.read",
    "audit.oversight",
    "data.purge",
  ],
  admin: [
    "organization.departments.manage",
    "organization.staff.manage",
    "organization.roles.manage",
    "organization.roles.assign.request",
    "sales.viewAll",
    "customers.viewAll",
    "commission.viewAll",
    "settings.lists.manage",
    "promos.manage",
    "promo-points.use",
    "vip-products.manage",
    "experiences.manage",
    "contracts.approve",
    // Owner ruling R6 (2026-11-12): the Administrator approves receipts alongside Finance and the Super Administrator.
    "finance.verify",
    // Doc 07 section 5.3: Finance, the Administrator or the Super Administrator may reverse or refund.
    "finance.refund",
    "commission.approve",
    "commission.payout",
    "commission.payout.prepare",
    "commission.payout.early",
    "commission.rates.manage",
    "commission.clawback.collect",
    "commission.clawback.writeOff",
    // Owner decision 2026-11-26: the collections report is read by the Administrator and Finance
    // (the Super Administrator holds every operation). Doc 11 section 7: the Admin may view all management reporting.
    "finance.reports.view",
    "reconciliation.manage",
    "history.approve",
    "history.enter",
    "sales-network.create",
    "sales-network.manage",
    "sales-network.transfer",
    "sales-network.status",
    "sales-network.oversight",
    "accreditation.approve",
    "customers.manage",
    "customers.draft",
    "customers.approve",
    "customers.export",
    "customers.lookup",
    "contracts.prepare",
    "payments.submit",
    "igp.enter",
    "igp.manage",
    "membership.activate",
    "membership.app-code",
    "vip.card.request",
    "vip.card.approve",
    "vip.pos.export",
    "vip.change.request",
    "vip.change.approve",
    "vip.datefix.request",
    "vip.datefix.approve",
    "vip.latepay.review",
    "vip.stay.manage",
    "vip.email.send",
    "vip.entrance.record",
    "vip.entrance.supervise",
    "vip.counter.approve",
    "vip.counter.collect",
    "vip.counter.supervise",
    "vip.accounting",
    "vip.case.record",
    "vip.case.decide",
    "vip.reports.view",
    "vip.settings.manage",
    "vip.pos.upload",
    "stay-points.enter",
    "stay-points.approve",
    "stay-points.refund",
    "stay-points.waiver",
    "redemption.book",
    "redemption.configure",
    "audit.read",
  ],
  hr: ["organization.departments.manage", "organization.staff.manage"],
  // Prototype counter actions are scoped to a scanned cardholder in the repositories.
  gsd: ["customers.lookup", "stay-points.enter", "promo-points.use", "redemption.book"],
  // Doc 01 §3.7/§3.8: the Clerk enters and completes; never approves (no finance.verify, contracts.approve, membership.activate).
  clerk: ["vip.datefix.request", "customers.manage", "customers.draft", "customers.lookup", "sales.viewAll", "customers.viewAll", "contracts.prepare", "payments.submit", "stay-points.enter", "vip.pos.upload", "vip.stay.manage", "vip.entrance.record", "commission.payout.prepare", "igp.enter", "promo-points.use", "sales-network.create", "history.enter"],
  finance: [
    "sales.viewAll",
    "commission.viewAll",
    "customers.lookup",
    "finance.verify",
    "finance.refund",
    "finance.reconcile",
    "finance.reports.view",
    "reconciliation.manage",
    "commission.approve",
    "commission.payout",
    "commission.payout.prepare",
    "commission.payout.early",
    "commission.clawback.collect",
    // Owner ruling 2026-11-09: Finance activates memberships alongside Admin and Super Administrator.
    "membership.activate",
    "membership.app-code",
    "vip.card.request",
    "vip.change.request",
    "vip.datefix.request",
    "vip.datefix.approve",
    "vip.stay.manage",
    "vip.email.send",
    "vip.case.record",
    "vip.reports.view",
    "vip.accounting",
    "vip.pos.upload",
    "stay-points.enter",
    "stay-points.approve",
    "stay-points.refund",
  ],
  svd: ["sales.viewTeam", "customers.viewOwn", "customers.viewDownline", "commission.viewOwn", "commission.viewTeam", "customers.draft", "sales-network.manage", "sales-network.transfer", "sales-network.status"],
  ssm: ["sales.viewTeam", "customers.viewOwn", "customers.viewDownline", "commission.viewOwn", "commission.viewTeam", "customers.draft", "sales-network.manage", "sales-network.transfer", "sales-network.status"],
  sm: ["sales.viewTeam", "customers.viewOwn", "customers.viewDownline", "commission.viewOwn", "commission.viewTeam", "customers.draft", "sales-network.manage", "sales-network.transfer", "sales-network.status"],
  ost: ["sales.viewOwn", "customers.viewOwn", "customers.draft", "commission.viewOwn"],
};

/** Operations available to built-in roles, all held by the locked Super Administrator. */
export const BUILT_IN_OPERATIONS: ReadonlySet<AdminOperation> = new Set(Object.values(ROLE_OPERATION_GRANTS).flat());

export const ALL_OPERATIONS: ReadonlySet<AdminOperation> = new Set([
  ...BUILT_IN_OPERATIONS,
  ...DELEGABLE_OPERATIONS.map(({ operation }) => operation),
]);

export function getEffectiveRoles(identity: DevIdentity) {
  return activeRoles(identity);
}

/**
 * Owner rule (2026-11-10): a Super Administrator has full control with no
 * blockers. Whenever super_admin is among the identity's active roles, the
 * identity holds every real module and operation. Separation-of-duties rules
 * enforced inside the repositories (own-submission verification ban,
 * requester-cannot-decide, self-modification and last-Super-Admin protections)
 * are unaffected: they restrict actions, not access.
 */
function isSuperAdminIdentity(identity: DevIdentity): boolean {
  return identity.status === "active" && getEffectiveRoles(identity).includes("super_admin");
}

/** Built-in roles that contribute to a non-super identity. */
function sourceRoles(identity: DevIdentity): readonly DevRole[] {
  return getEffectiveRoles(identity);
}

function actionMappings(operation: AdminOperation): readonly { module: AdminModuleId; actions: readonly ModuleAction[] }[] {
  const mapped = OPERATION_ACTION_GRANTS[operation];
  return mapped ? mapped.map((entry) => ({ module: entry.module, actions: ["view", ...entry.actions] })) : [];
}

/**
 * Day-one boxes for a built-in role: today's module grants become View, and every
 * operation grant becomes an `op:` entry plus the Create, Edit or Delete boxes it
 * performs. View is implied by every action box.
 */
export function getDefaultRoleGrantIds(role: DevRole): readonly string[] {
  const grants = new Set<string>();
  for (const moduleId of ROLE_MODULE_GRANTS[role] ?? []) {
    grants.add(crudGrant(moduleId, "view"));
    for (const action of MODULE_DEFAULT_ACTIONS[moduleId] ?? []) grants.add(crudGrant(moduleId, action));
  }
  for (const operation of ROLE_OPERATION_GRANTS[role] ?? []) {
    grants.add(`op:${operation}`);
    for (const mapping of actionMappings(operation)) {
      if (NO_CROSS_MODULE_BOXES.has(role) && !(ROLE_MODULE_GRANTS[role] ?? []).includes(mapping.module)) continue;
      for (const action of mapping.actions) grants.add(crudGrant(mapping.module, action));
    }
  }
  return [...grants];
}

/** Reads only valid stored grants; an old plain module id is read as its View box. */
export function normalizeAccessGrants(grantIds: readonly string[]): string[] {
  const grants = new Set<string>();
  for (const grantId of grantIds) {
    if (grantId.startsWith("op:")) {
      const operation = grantId.slice(3) as AdminOperation;
      if (ALL_OPERATIONS.has(operation)) grants.add(grantId);
      continue;
    }
    const crud = parseCrudGrant(grantId);
    if (crud) {
      if (VIEW_ONLY_MODULES.has(crud.moduleId) && crud.action !== "view") continue;
      grants.add(grantId);
      continue;
    }
    if (ALL_MODULE_IDS.has(grantId as AdminModuleId)) grants.add(crudGrant(grantId as AdminModuleId, "view"));
  }
  return [...grants];
}

/** The effective grants of one built-in role: its saved grid, or the day-one default. */
export function getRoleGrantIds(identity: DevIdentity, role: DevRole): readonly string[] {
  const saved = identity.roleAccess?.[role];
  const grants = new Set<string>(normalizeAccessGrants(saved ?? getDefaultRoleGrantIds(role)));
  // The locked Super Administrator permissions are never conferred by another role,
  // even if a stored row were edited outside the app.
  if (role !== "super_admin") {
    for (const grantId of [...grants]) {
      if (grantId.startsWith("op:") && SUPER_ADMIN_ONLY_OPERATIONS.has(grantId.slice(3) as AdminOperation)) grants.delete(grantId);
    }
  }
  return [...grants];
}

/** Every effective grant id of the identity (boxes and operations), after record scope is restored. */
export function getGrantedGrantIds(identity: DevIdentity): Set<string> {
  if (identity.status !== "active") return new Set();
  const grants = new Set<string>();
  if (isSuperAdminIdentity(identity)) {
    for (const moduleId of DELEGABLE_MODULES) {
      for (const action of MODULE_ACTIONS) grants.add(crudGrant(moduleId, action));
    }
    for (const operation of ALL_OPERATIONS) grants.add(`op:${operation}`);
  } else {
    if (identity.roleAccessUnavailable) return grants;
    for (const role of sourceRoles(identity)) {
      for (const grantId of getRoleGrantIds(identity, role)) grants.add(grantId);
    }
  }
  // Departments organize staff only; access comes from System and directly assigned Custom roles.
  for (const custom of (identity.customRoles ?? []).filter((role) => role.status === "active")) {
    for (const grantId of normalizeAccessGrants(custom.grants)) {
      if (grantId.startsWith("op:") && SUPER_ADMIN_ONLY_OPERATIONS.has(grantId.slice(3) as AdminOperation)) continue;
      grants.add(grantId);
    }
  }
  return grants;
}

/** Reads the id from a `custom:<32hex>` RoleAssignment value, or null for a built-in role key. */
export function customRoleIdOf(role: string): string | null {
  const match = /^custom:([0-9a-f]{32})$/i.exec(role);
  return match ? match[1].toLowerCase() : null;
}

/** Custom roles assigned directly to an account. */
export function getAssignedCustomRoles(identity: DevIdentity): CustomRoleAccess[] {
  return (identity.customRoles ?? []).filter((role) => role.status === "active");
}

export function getGrantedModuleIds(identity: DevIdentity): Set<AdminModuleId> {
  if (identity.status !== "active") return new Set();
  if (isSuperAdminIdentity(identity)) return new Set(DELEGABLE_MODULES);
  const granted = new Set<AdminModuleId>();
  const grantIds = getGrantedGrantIds(identity);
  for (const grantId of grantIds) {
    const crud = parseCrudGrant(grantId);
    if (crud) granted.add(crud.moduleId);
  }
  for (const operation of ACCESS_MANAGEMENT_OPERATIONS) {
    if (grantIds.has(`op:${operation}`)) granted.add("roles");
  }
  return granted;
}

/** View box. Kept as the module check so existing callers read the new model. */
export function isModuleGranted(identity: DevIdentity, moduleId: AdminModuleId) {
  return hasModuleAction(identity, moduleId, "view");
}

/** Any Create, Edit or Delete box implies View; the Super Administrator passes every check. */
export function hasModuleAction(identity: DevIdentity, moduleId: AdminModuleId, action: ModuleAction): boolean {
  if (identity.status !== "active") return false;
  if (VIEW_ONLY_MODULES.has(moduleId) && action !== "view") return false;
  if (isSuperAdminIdentity(identity)) return DELEGABLE_MODULES.includes(moduleId);
  const grants = getGrantedGrantIds(identity);
  if (moduleId === "roles" && action === "view") {
    for (const operation of ACCESS_MANAGEMENT_OPERATIONS) {
      if (grants.has(`op:${operation}`)) return true;
    }
  }
  if (grants.has(crudGrant(moduleId, action))) return true;
  if (action === "view") {
    return MODULE_ACTIONS.some((candidate) => candidate !== "view" && grants.has(crudGrant(moduleId, candidate)));
  }
  return false;
}

export function getGrantedOperations(identity: DevIdentity): Set<AdminOperation> {
  if (identity.status !== "active") return new Set();
  const grants = getGrantedGrantIds(identity);
  const granted = new Set<AdminOperation>();
  for (const grantId of grants) {
    if (grantId.startsWith("op:")) granted.add(grantId.slice(3) as AdminOperation);
  }
  // An ordinary CRUD operation is satisfied by its module action box. The endpoint's
  // own requireModuleAction still decides the exact action; approvals and the
  // intentionally operation-only paths above are not derived.
  for (const operation of BOX_SATISFIED_OPERATIONS) {
    if (granted.has(operation)) continue;
    const mappings = OPERATION_ACTION_GRANTS[operation] ?? [];
    if (mappings.some((mapping) => mapping.actions.some((action) => grants.has(crudGrant(mapping.module, action))))) {
      granted.add(operation);
    }
  }
  return granted;
}

export function hasOperationPermission(identity: DevIdentity, operation: AdminOperation) {
  return getGrantedOperations(identity).has(operation);
}

/**
 * Read-only display of what a linked account can reach: System role modules plus
 * active Custom role grants. It mirrors the server session rule
 * (src/server/auth/actor.ts) for a record other than the actor's own, and never
 * authorizes anything. No linked account, or one that is not Active, means no access.
 */
export function resolveEmployeeEffectiveModules(input: {
  accountStatus: AccountStatus | null;
  systemRoles: readonly DevRole[];
  customRoles?: ReadonlyArray<{ status: string; grants: readonly string[] }>;
}): AdminModuleId[] {
  if (input.accountStatus !== "active") return [];
  const granted = new Set<AdminModuleId>();
  const source: readonly DevRole[] = input.systemRoles.includes("super_admin") ? SYSTEM_ROLES : input.systemRoles;
  for (const role of source) {
    for (const moduleId of ROLE_MODULE_GRANTS[role] ?? []) granted.add(moduleId);
  }
  for (const role of input.customRoles ?? []) {
    if (role.status !== "active") continue;
    for (const grantId of normalizeAccessGrants(role.grants)) {
      if (grantId.startsWith("op:")) continue;
      const crud = parseCrudGrant(grantId);
      if (crud) granted.add(crud.moduleId);
    }
  }
  return [...granted];
}
