import "server-only";
import { getAuth } from "firebase-admin/auth";
import { ApiError } from "@/server/api/errors";
import { dbRead } from "@/server/db";
import { getAdminApp } from "@/server/firebase-admin";
import { MUST_CHANGE_PASSWORD_CLAIM } from "@/server/auth/firebase-login";
import { timed } from "@/server/api/timing";
import { manilaToday } from "@/modules/accreditation/dates";
import type { AccountStatus, DevIdentity, DevRole } from "@/modules/identity/types";

/** `mustChangePassword`: the person still has the starting password an administrator typed (claim on the Firebase user). */
export type Actor = {
  identity: DevIdentity;
  userId: string;
  portal: string;
  accountStatus: string;
  mustChangePassword?: boolean;
  email?: string;
  /** The seller's current accreditation, read with the account so an ended seller's login closes on its own. */
  currentAccreditation?: { adminStatus: string; endDate: string | null; ambiguous?: boolean } | null;
};

const KNOWN_ROLES = new Set<string>(["super_admin", "admin", "finance", "hr", "clerk", "gsd", "svd", "ssm", "sm", "ost"]);
const SALES_ROLES = new Set<string>(["gsd", "svd", "ssm", "sm", "ost"]);

type DepartmentRoleRow = { id: string; status: string; moduleIds: string[] | null; department: { id: string; code: string; status: string } | null };
type StaffRow = { id: string; status: string; department: { id: string } | null; departmentRole: DepartmentRoleRow | null };
type RoleRow = { role: string; status: string };
type SystemRoleAccessRow = { role: string; grants: unknown };
type AccreditationRow = { adminStatus: string; endDate: string | null; effectiveDate: string | null; ambiguous?: boolean };
type UserRow = {
  id: string;
  email: string;
  displayName: string;
  status: string;
  portal: string;
  member: { id: string; branchId: string } | null;
  staff: StaffRow | null;
  roleAssignments_on_user: RoleRow[];
};

/** Department-role module grants count only while the staff member, role and department are all active. */
function departmentModuleIds(staff: StaffRow | null): string[] {
  const role = staff?.departmentRole;
  const active = staff?.status === "active" && role?.status === "active" && role.department?.status === "active";
  return active ? (role.moduleIds ?? []) : [];
}

/** Current accreditation by latest effective date; a tie is marked ambiguous and fails the login closed. */
export function latestAccreditation(rows: AccreditationRow[]): AccreditationRow | null {
  if (rows.length === 0) return null;
  const latestDate = rows.reduce((latest, row) => ((row.effectiveDate ?? "") > latest ? row.effectiveDate ?? "" : latest), "");
  const latest = rows.filter((row) => (row.effectiveDate ?? "") === latestDate);
  return { ...latest[0], ambiguous: latest.length > 1 };
}

async function currentAccreditationForMember(memberId: string): Promise<AccreditationRow | null> {
  const result = await dbRead<{ accreditations: AccreditationRow[] }>(
    `query($memberId: UUID!) {
      accreditations(where: { member: { id: { eq: $memberId } } }) { adminStatus endDate effectiveDate }
    }`,
    { memberId },
  );
  return latestAccreditation(result.accreditations);
}

/** A login with an active office role or active department-role modules survives the seller's end date. */
function hasOtherActiveAccess(identity: DevIdentity): boolean {
  if (identity.roleAssignments?.some((assignment) => assignment.status === "active" && !SALES_ROLES.has(assignment.role))) return true;
  return Boolean(identity.staffId) && Boolean(identity.departmentRoleModuleIds?.length);
}

/** True when the seller's current accreditation has ended and the login has no other active role to keep it open. */
export function sellerLoginEnded(actor: Actor): boolean {
  const current = actor.currentAccreditation;
  if (!current) return false;
  const ended = current.adminStatus === "revoked"
    ? !current.endDate || manilaToday() > current.endDate
    : Boolean(current.endDate && manilaToday() > current.endDate);
  return ended && !hasOtherActiveAccess(actor.identity);
}

function savedRoleAccess(rows: SystemRoleAccessRow[]): Partial<Record<DevRole, readonly string[]>> {
  const access: Partial<Record<DevRole, readonly string[]>> = {};
  for (const row of rows) {
    if (!KNOWN_ROLES.has(row.role)) continue;
    const grants = Array.isArray(row.grants) ? row.grants.filter((value): value is string => typeof value === "string") : [];
    access[row.role as DevRole] = grants;
  }
  return access;
}

/**
 * Saved role grids are a preference, not a reason to block sign-in. Read them separately
 * so a missing table, a stale connector or a transient database error falls back to the
 * code defaults while the person can still enter the app.
 */
async function savedRoleAccessRows(): Promise<SystemRoleAccessRow[]> {
  try {
    const result = await dbRead<{ systemRoleAccesses: SystemRoleAccessRow[] }>(
      `query { systemRoleAccesses { role grants } }`,
    );
    return result.systemRoleAccesses ?? [];
  } catch (error) {
    console.warn("[auth] saved role access could not be read; using code defaults:", error instanceof Error ? error.message : "unknown error");
    return [];
  }
}

function toIdentity(user: UserRow, roleRows: RoleRow[], roleAccessRows: SystemRoleAccessRow[]): DevIdentity {
  const assignments = roleRows
    .filter((row) => KNOWN_ROLES.has(row.role))
    .map((row) => ({ role: row.role as DevRole, status: row.status === "active" ? ("active" as const) : ("inactive" as const) }));
  const status: AccountStatus = user.status === "active" ? "active" : user.status === "suspended" ? "suspended" : "inactive";
  const department = user.staff?.departmentRole?.department;
  const departmentRoleModuleIds = departmentModuleIds(user.staff);
  return {
    id: user.id,
    displayName: user.displayName,
    roles: assignments.map((assignment) => assignment.role),
    roleAssignments: assignments,
    memberId: user.member?.id ?? null,
    branchId: user.member?.branchId ?? null,
    status,
    staffId: user.staff?.id ?? null,
    departmentRoleModuleIds,
    activeDepartmentRoleCode: department && departmentRoleModuleIds.length > 0 && department.id === user.staff?.department?.id ? department.code : null,
    roleAccess: savedRoleAccess(roleAccessRows),
  };
}

/** Loads the account linked to a verified Firebase user, with its current status and roles. Null when none is linked. */
export async function loadActorByUid(uid: string): Promise<Actor | null> {
  const users = await dbRead<{ userAccounts: UserRow[] }>(
    `query($uid: String!, $roles: [String!]!) {
      userAccounts(where: { firebaseUid: { eq: $uid } }, limit: 1) {
        id email displayName status portal
        member { id branchId }
        staff { id status department { id } departmentRole { id status moduleIds department { id code status } } }
        roleAssignments_on_user(where: { role: { in: $roles } }, orderBy: [{ role: ASC }]) { role status }
      }
    }`,
    { uid, roles: [...KNOWN_ROLES] },
  );
  const user = users.userAccounts[0];
  if (!user) return null;
  const roleAccessRows = await savedRoleAccessRows();
  return {
    identity: toIdentity(user, user.roleAssignments_on_user, roleAccessRows),
    userId: user.id,
    portal: user.portal,
    accountStatus: user.status,
    mustChangePassword: false,
    email: user.email,
    currentAccreditation: user.member ? await currentAccreditationForMember(user.member.id) : null,
  };
}

/**
 * Turns a session cookie into the current actor. Expired, revoked or forged cookies
 * give null. The account is read fresh on every call, so a role or status change
 * takes effect on the very next request.
 */
export async function resolveActorFromSessionCookie(cookie: string | undefined): Promise<Actor | null> {
  if (!cookie) return null;
  try {
    // "session" is the Firebase cookie check, including the revocation lookup.
    const decoded = await timed("session", () => getAuth(getAdminApp()).verifySessionCookie(cookie, true));
    const actor = await loadActorByUid(decoded.uid);
    return actor ? { ...actor, mustChangePassword: decoded[MUST_CHANGE_PASSWORD_CLAIM] === true } : null;
  } catch (error) {
    if (error instanceof Error && "code" in error && String((error as { code: unknown }).code).startsWith("auth/")) return null;
    throw error;
  }
}

/**
 * For protected endpoints: 401 without a valid session, 403 when the account is not Active, and 403
 * while the person still has to change the starting password. Only the session read and the
 * password-change route pass `allowPasswordChange`.
 */
export async function requireActor(cookie: string | undefined, options: { allowPasswordChange?: boolean } = {}): Promise<Actor> {
  const actor = await resolveActorFromSessionCookie(cookie);
  if (!actor) throw new ApiError(401, "unauthenticated", "Sign in to continue.");
  if (actor.identity.status !== "active") throw new ApiError(403, "account_not_active", "This account is not active. Contact your administrator.");
  if (actor.currentAccreditation?.ambiguous) {
    throw new ApiError(403, "accreditation_review_required", "This seller has more than one current accreditation record. Contact the office.");
  }
  // A sales-only login closes by itself the day after the seller's end date. A
  // mixed login keeps its office access (owner decision, 2026-12-08).
  if (sellerLoginEnded(actor)) {
    throw new ApiError(403, "accreditation_ended", "This seller accreditation has ended. Contact the office.");
  }
  if (actor.mustChangePassword && !options.allowPasswordChange) throw new ApiError(403, "password_change_required", "Change your starting password to continue.");
  return actor;
}
