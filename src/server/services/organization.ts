import "server-only";
import { getAuth } from "firebase-admin/auth";
import { ApiError } from "@/server/api/errors";
import { AUDIT_ACTIONS } from "@/modules/audit/types";
import { selfApprovalNote } from "@/modules/audit/self-approval";
import { ACCOUNT_STATUS_TRANSITIONS, type Account, type AccountActionPolicy, type AccountPolicies, type AccountStatus, type LinkedAccountSummary } from "@/modules/accounts/types";
import type { AccountRoleChangeResult } from "@/modules/accounts/role-approval";
import { canRequestRoleChanges, changeAccountRole, loadSystemSnapshot, remainingSuperAdmin, roleApprovalInsertFields, SUPER_ADMIN_MARKERS, superAdminLock } from "@/server/services/role-approval";
import { customRoleIdOf, getGrantedModuleIds, hasModuleAction, hasOperationPermission, normalizeAccessGrants, SYSTEM_ROLES } from "@/modules/identity/permissions";
import { canManageRoleAccess } from "@/server/services/role-access";
import type { DevRole } from "@/modules/identity/types";
import { type Department, type StaffActionPolicy, type StaffMember } from "@/modules/organization/types";
import type { StaffProfileInput, StaffSelfProfile } from "@/data/contracts/staff-repository";
import { validateGovIdNumber } from "@/shared/forms/validation/identification";
import type { Actor } from "@/server/auth/actor";
import { createFirebaseLogin, firebaseErrorCode, hasStartingPassword, withSignInEmail } from "@/server/auth/firebase-login";
import { requireModuleAction, requireOperation, requireModule } from "@/server/auth/authorize";
import { getAdminApp } from "@/server/firebase-admin";
import {
  LAST_SUPER_ADMIN_ERROR,
  LINKED_ACCOUNT_ERROR,
  OWN_ACCOUNT_ERROR,
  PROTECTED_ACCOUNT_ERROR,
  PROTECTED_STAFF_ERROR,
  SELF_MODIFICATION_ERROR,
  assertCanAssignSystemRole,
  assertCanDelegateAccess,
  canAssignSystemRole,
  hasActiveRole,
  isSuperAdmin,
} from "@/server/auth/guards";
import {
  isActiveSuperAdmin,
  loadAccount,
  loadAccounts,
  loadDepartment,
  findIdsByEmail,
  loadDepartments,
  loadStaff,
  loadStaffForAccount,
  loadStaffMember,
  portalForRoles,
  deletedEmail,
  DELETED_STATUS,
} from "@/server/repositories/organization";
import { dbRead, listAll } from "@/server/db";
import { attachStaffAvatar, deleteStaffAvatar, downloadStaffAvatar, loadStaffProfile, mergeStaffProfile } from "@/server/storage";
import { conflict, invalid, newId, notFound, transact } from "@/server/services/common";
import { manilaToday } from "@/shared/lib/dates";

const STAFF_ACCOUNT_STATUSES: readonly AccountStatus[] = ["active", "suspended", "deactivated"];
const PROFILE_FIELDS = [
  "firstName", "prefix", "middleName", "lastName", "suffix", "mobileNumber", "street", "province", "city", "barangay",
  "postalCode", "telephone", "facebook", "tin", "gender", "civilStatus", "dateOfBirth", "governmentIdType", "governmentIdNumber",
] as const;

// ---------------------------------------------------------------- helpers
type OrgModule = "departments" | "roles" | "staff" | "accounts";
const moduleGranted = (actor: Actor, moduleId: OrgModule) => getGrantedModuleIds(actor.identity).has(moduleId);

function codeFor(name: string): string {
  const slug = name
    .toUpperCase()
    .normalize("NFKD")
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20);
  return slug || "DEPT";
}

function uniqueCode(base: string, taken: readonly string[]): string {
  const used = new Set(taken.map((code) => code.toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${base.slice(0, 16)}-${suffix}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

type InitialRoleRequest = { role: string; version: number; grants: readonly string[] };

/** Validates initial account/system or custom roles against the actor's delegation authority. */
async function validateInitialRoles(actor: Actor, inputs: readonly string[]): Promise<InitialRoleRequest[]> {
  const unique = [...new Set(inputs.map((value) => value.trim()).filter(Boolean))];
  const roles: InitialRoleRequest[] = [];
  for (const raw of unique) {
    const customId = customRoleIdOf(raw);
    if (customId) {
      const canonical = `custom:${customId}`;
      const result = await dbRead<{ customRole: { id: string; grants: unknown; status: string; version: number } | null }>(
        "query($id: UUID!) { customRole(id: $id) { id grants status version } }",
        { id: customId },
      );
      const customRole = result.customRole;
      if (!customRole) throw invalid("Choose a valid system or custom role.");
      if (customRole.status !== "active") throw conflict("role_inactive", "This custom role is deactivated and cannot be assigned.");
      const grants = Array.isArray(customRole.grants) ? customRole.grants.filter((item): item is string => typeof item === "string") : [];
      assertCanDelegateAccess(actor, normalizeAccessGrants(grants));
      roles.push({ role: canonical, version: customRole.version, grants: normalizeAccessGrants(grants).sort() });
      continue;
    }
    if (!(SYSTEM_ROLES as readonly string[]).includes(raw)) throw invalid("Choose a valid system or custom role.");
    const snapshot = await loadSystemSnapshot(raw as DevRole, actor);
    assertCanAssignSystemRole(actor, raw as DevRole, snapshot.grants);
    roles.push({ role: raw, ...snapshot });
  }
  return roles;
}

/** Initial role assignments for a new account: Super Admin writes them directly; other actors queue workflow approvals. */
function initialRoleTransactionFields(actor: Actor, accountId: string, roles: readonly InitialRoleRequest[], staffId?: string) {
  const direct = isSuperAdmin(actor);
  const definitions: string[] = [];
  const fields: string[] = [];
  const variables: Record<string, unknown> = {};
  if (direct && roles.length > 0) {
    definitions.push("$roles: [RoleAssignment_Data!]!");
    fields.push("roles: roleAssignment_insertMany(data: $roles)");
    variables.roles = roles.map(({ role }) => ({ userId: accountId, role, status: "active" }));
  }
  if (!direct) {
    roles.forEach(({ role, version, grants }, index) => {
      const alias = `approval${index}`;
      const pending = roleApprovalInsertFields(alias, {
        userId: accountId,
        role,
        action: "assign",
        baseAssignment: null,
        baseRoleVersion: version,
        baseRoleGrants: grants,
        workflow: staffId ? { kind: "staff-create", staffId } : { kind: "account-create" },
        requestedById: actor.userId,
        source: "workflow",
      });
      definitions.push(pending.variableDefinitions);
      fields.push(pending.fields);
      Object.assign(variables, pending.variables);
    });
  }
  return { definitions, fields, variables, direct };
}

/** Profile fields a staff record keeps in the jsonb column. Blank optional values become null. */
function profileData(input: StaffProfileInput): Record<string, string | null> {
  const profile: Record<string, string | null> = {};
  for (const field of PROFILE_FIELDS) {
    const value = input[field];
    if (value === undefined) continue;
    profile[field] = value === null ? null : text(value) || null;
  }
  return profile;
}

/** Rejects an ID number that does not match its selected type before the profile is saved. */
function validateGovernmentIdProfile(profile: Record<string, string | null>): void {
  if (!profile.governmentIdNumber) return;
  const error = validateGovIdNumber(profile.governmentIdNumber, profile.governmentIdType ?? undefined);
  if (error) throw invalid(error, { governmentIdNumber: error });
}

/** Existing profile fields of a staff record, ready to merge with an edit. */
function storedProfile(staff: StaffMember): Record<string, string | null> {
  const profile: Record<string, string | null> = {};
  for (const field of PROFILE_FIELDS) {
    const value = staff[field];
    if (value !== undefined) profile[field] = value;
  }
  return profile;
}

function normalizeStatus(value: string | undefined): "active" | "deactivated" {
  return value === "deactivated" ? "deactivated" : "active";
}

/** Active Super Administrators, for the last-one protection. */
function assertKeepsActiveSuperAdmin(accounts: Account[], accountId: string, next: { roleIds: readonly string[]; status: string }): void {
  const current = accounts.find((account) => account.id === accountId);
  if (!current || !isActiveSuperAdmin(current)) return;
  const nextIsActiveSuperAdmin = next.status === "active" && next.roleIds.includes("super_admin");
  if (nextIsActiveSuperAdmin) return;
  if (!accounts.some((account) => account.id !== accountId && isActiveSuperAdmin(account))) throw conflict("last_super_admin", LAST_SUPER_ADMIN_ERROR);
}

const canEditAccounts = (actor: Actor) => hasModuleAction(actor.identity, "accounts", "edit");
const canEditStaff = (actor: Actor) => hasModuleAction(actor.identity, "staff", "edit") && hasOperationPermission(actor.identity, "organization.staff.manage");

const NON_HR_ACTIVATION_ROLES = ["super_admin", "admin", "svd", "ssm", "sm", "ost"];
const OFFICE_SYSTEM_ROLES = ["super_admin", "admin", "hr", "finance", "clerk"];
const activeRoleFilter = (roles: readonly string[], absent = false) => `roleAssignments_on_user: { exist: { role: { in: ${JSON.stringify(roles)} }, status: { eq: "active" } }${absent ? ", count: { eq: 0 }" : ""} }`;
const approvedAccreditation = 'adminStatus: { eq: "active" }';

const hrActivationFilter = `staff: { status: { ne: "deleted" } }, memberId: { isNull: true }, portal: { eq: "staff" }, ${activeRoleFilter(NON_HR_ACTIVATION_ROLES, true)}`;
const hasOfficeApproval = (actor: Actor) => hasActiveRole(actor, "hr") && !hasActiveRole(actor, "admin") && !isSuperAdmin(actor);

type ActivationTarget = {
  id: string;
  portal: string;
  staff: { status: string } | null;
  member: { accreditations_on_member: { id: string }[] } | null;
};

async function activationTargets(actor: Actor, account?: Account): Promise<ReadonlyMap<string, ActivationTarget>> {
  const hr = hasOfficeApproval(actor);
  if (!hr && (!(hasActiveRole(actor, "admin") || isSuperAdmin(actor)) || (account && account.status !== "pending"))) return new Map();
  const rows = await listAll<ActivationTarget>("userAccounts", `id portal staff { status } member { accreditations_on_member(where: { ${approvedAccreditation} }, limit: 1) { id } }`, {
    where: `{ status: { in: ${hr ? '["pending", "suspended", "deactivated"]' : '["pending"]'} }${account ? ", id: { eq: $id }" : ""} }`,
    ...(account ? { variableDefinitions: "$id: UUID!", variables: { id: account.id } } : {}),
  });
  return new Map(rows.map((row) => [row.id, row]));
}

/**
 * Why this account cannot be removed, or null when it can. Archive and retention are internal company
 * rules outside the system (owner ruling 2026-12-06); these guards only keep the system itself workable.
 * `viaStaff`: the account is removed together with its employee record, so the staff link is no obstacle.
 */
function accountDeleteBlock(actor: Actor, account: Account, accounts: Account[], linkedToStaff: boolean, viaStaff = false): string | null {
  if (!canEditAccounts(actor)) return "Only an Administrator or Super Administrator can delete accounts.";
  if (account.id === actor.userId) return OWN_ACCOUNT_ERROR;
  if (isActiveSuperAdmin(account) && !isSuperAdmin(actor)) return PROTECTED_ACCOUNT_ERROR;
  if (removesLastSuperAdmin(accounts, account.id, { roleIds: [], status: DELETED_STATUS })) return LAST_SUPER_ADMIN_ERROR;
  if (linkedToStaff && !viaStaff) return "This account belongs to an employee. Remove the employee record to remove it.";
  return null;
}

/** Writes for removing one account: row hidden, email freed, roles ended. The caller adds them to its own transaction. */
function accountRemovalFields(alias: string, accountId: string, account: Account) {
  return {
    variableDefinitions: [`$${alias}Id: UUID!`, `$${alias}Email: String!`, `$${alias}Event: AccountStatusEvent_Data!`],
    fields: [
      superAdminLock,
      `${alias}: userAccount_updateMany(where: { id: { eq: $${alias}Id }, status: { eq: "${account.status}" } }, data: { status: "${DELETED_STATUS}", email: $${alias}Email }) @check(expr: "this == 1", message: "STALE_ROW")`,
      `${alias}Roles: roleAssignment_updateMany(where: { userId: { eq: $${alias}Id }, status: { ne: "inactive" } }, data: { status: "inactive", version_update: { inc: 1 } })`,
      `${alias}Event: accountStatusEvent_insert(data: $${alias}Event)`,
      `query @redact { ${remainingSuperAdmin} }`,
    ],
    variables: (actorId: string) => ({
      [`${alias}Id`]: accountId,
      [`${alias}Email`]: deletedEmail(accountId),
      [`${alias}Event`]: { accountId, actorId, previousStatus: account.status, newStatus: DELETED_STATUS },
    }),
  };
}

/** Ends the person's sign-in after the database commit. Best effort: the account is already unusable without its row. */
async function endFirebaseLogin(accountId: string): Promise<void> {
  try {
    const row = await dbRead<{ userAccount: { firebaseUid: string | null } | null }>(`query($id: UUID!) { userAccount(id: $id) { firebaseUid } }`, { id: accountId });
    const uid = row.userAccount?.firebaseUid;
    if (!uid) return;
    const auth = getAuth(getAdminApp());
    await auth.revokeRefreshTokens(uid).catch(() => undefined);
    await auth.deleteUser(uid).catch(() => undefined);
  } catch {
    // The account row is already marked deleted; sign-in is refused for it.
  }
}

/** Activation is a manual approval, not a grant implied by Edit. */
function activationBlock(actor: Actor, account: Account, targets: ReadonlyMap<string, ActivationTarget>): ApiError | null {
  const target = targets.get(account.id);
  if (isSuperAdmin(actor) || (hasActiveRole(actor, "admin") && !account.roleIds.includes("super_admin"))) {
    // Only initial activation depends on accreditation; expiration is not a sign-in gate.
    if (account.status === "pending" && (!target || (target.member && target.member.accreditations_on_member.length === 0
      && !account.roleIds.some((role) => OFFICE_SYSTEM_ROLES.includes(role))))) {
      return conflict("accreditation_required", "Approve the seller's accreditation before activating this account.");
    }
    return null;
  }
  if (hasOfficeApproval(actor) && target?.staff && target.staff.status !== DELETED_STATUS && target.portal === "staff" && !target.member
    && !account.roleIds.some((role) => NON_HR_ACTIVATION_ROLES.includes(role))) return null;
  return new ApiError(403, "forbidden", "Only an Administrator or Super Administrator can approve activation, except HR for office staff accounts.");
}

/** Recheck target restrictions at the write, in case its links or roles changed during approval. */
function accountStatusWrite(actor: Actor, account: Account, status: AccountStatus, staffId?: string): string {
  const filters = ["id: { eq: $id }", "status: { eq: $previous }"];
  if (staffId) filters.push("staffId: { eq: $staffId }");
  if (status === "active") {
    if (hasOfficeApproval(actor)) filters.push(hrActivationFilter);
    else {
      if (staffId || !isSuperAdmin(actor)) filters.push(activeRoleFilter(["super_admin"], true));
      if (account.status === "pending") filters.push(`_or: [{ memberId: { isNull: true } }, { ${activeRoleFilter(OFFICE_SYSTEM_ROLES)} }, { member: { accreditations_on_member: { exist: { ${approvedAccreditation} } } } }]`);
    }
  }
  const where = filters.length === 1 ? filters[0] : `_and: [${filters.map((filter) => `{ ${filter} }`).join(", ")}]`;
  return `account: userAccount_updateMany(where: { ${where} }, data: { status: $status }) @check(expr: "this == 1", message: "STALE_ROW")`;
}

/** Protected Super Administrator records stay with Super Administrators. */
function assertAccountEditable(actor: Actor, account: Account): void {
  if (isActiveSuperAdmin(account) && !isSuperAdmin(actor)) throw new ApiError(403, "forbidden", PROTECTED_ACCOUNT_ERROR);
}

async function uniqueEmail(email: string, exceptStaffId: string | null, exceptAccountId: string | null): Promise<void> {
  const { staffIds, accountIds } = await findIdsByEmail(email);
  if (staffIds.some((id) => id !== exceptStaffId)) throw conflict("staff_email_exists", "An employee with this email already exists.");
  if (accountIds.some((id) => id !== exceptAccountId)) throw conflict("account_email_exists", "An account with this email already exists.");
}

/**
 * Saves a changed account email together with the sign-in email. Whoever sets that email decides who can sign in, so only the person,
 * a Super Administrator, or an Administrator for anyone who is not an Administrator may change it. HR may correct the email of office
 * staff only until the person sets their own password.
 */
export async function saveWithSignInEmail<T>(actor: Actor, account: Account, email: string, save: () => Promise<T>): Promise<T> {
  const { userAccount } = await dbRead<{ userAccount: { firebaseUid: string | null; member: { id: string } | null } | null }>(
    "query($id: UUID!) { userAccount(id: $id) { firebaseUid member { id } } }",
    { id: account.id },
  );
  if (!userAccount?.firebaseUid) return save();
  const managed = account.roleIds.includes("super_admin") || account.roleIds.includes("admin");
  const allowed = actor.userId === account.id || isSuperAdmin(actor)
    || (hasActiveRole(actor, "admin") && canEditAccounts(actor) && !managed)
    || (hasOfficeApproval(actor) && !userAccount.member && !account.roleIds.some((role) => NON_HR_ACTIVATION_ROLES.includes(role))
      && (await hasStartingPassword(userAccount.firebaseUid)));
  if (!allowed) {
    const who = managed ? "a Super Administrator" : "an Administrator or Super Administrator";
    const message = `Only ${who} can change the email this person signs in with. Put the old email back to save your other changes.`;
    throw new ApiError(403, "sign_in_email_protected", message, { email: message });
  }
  return withSignInEmail(userAccount.firebaseUid, email, save);
}

async function createFirebaseUser(email: string, displayName: string, password?: string): Promise<string | undefined> {
  try {
    return await createFirebaseLogin(email, displayName, password);
  } catch (error) {
    const code = error instanceof Error && "code" in error ? String((error as { code: unknown }).code) : "";
    if (code === "auth/email-already-exists") throw conflict("account_email_exists", "An account with this email already exists.");
    throw error;
  }
}

// ---------------------------------------------------------------- reads
export async function listDepartments(actor: Actor): Promise<Department[]> {
  if (!moduleGranted(actor, "departments") && !canManageRoleAccess(actor)) return [];
  return loadDepartments();
}

export async function getDepartment(actor: Actor, id: string): Promise<Department> {
  if (!moduleGranted(actor, "departments") && !canManageRoleAccess(actor)) requireModule(actor, "departments");
  const department = await loadDepartment(id);
  if (!department) throw notFound("Department");
  return department;
}

export async function listStaff(actor: Actor): Promise<StaffMember[]> {
  if (!moduleGranted(actor, "staff") && !canManageRoleAccess(actor)) requireModule(actor, "staff");
  return loadStaff();
}

export async function getStaff(actor: Actor, id: string): Promise<StaffMember> {
  requireModule(actor, "staff");
  const staff = await loadStaffMember(id);
  if (!staff) throw notFound("Staff member");
  return staff;
}

/** Uploads one staff avatar to private storage; the caller has checked Staff authority. */
export async function uploadStaffAvatar(actor: Actor, id: string, bytes: Buffer, originalName: string | null): Promise<{ avatarUrl: string }> {
  requireOperation(actor, "organization.staff.manage");
  requireModuleAction(actor, "staff", "edit");
  const staff = await loadStaffMember(id);
  if (!staff) throw notFound("Staff member");
  return attachStaffAvatar(actor, id, await loadStaffProfile(id), bytes, originalName);
}

/** A person may read their own avatar; other staff need the Staff module. */
export async function downloadStaffAvatarImage(actor: Actor, id: string, fileId: string) {
  if (actor.identity.staffId !== id) requireModule(actor, "staff");
  return downloadStaffAvatar(id, await loadStaffProfile(id), fileId);
}

function linkedSummary(actor: Actor, staff: StaffMember, account: Account, targets: ReadonlyMap<string, ActivationTarget>): LinkedAccountSummary {
  const protectedAccount = account.roleIds.includes("super_admin");
  const self = actor.identity.staffId === staff.id || actor.userId === account.id;
  const allowed =
    canEditStaff(actor) && !protectedAccount && !self
      ? ACCOUNT_STATUS_TRANSITIONS[account.status].filter((status) => STAFF_ACCOUNT_STATUSES.includes(status) && (status !== "active" || !activationBlock(actor, account, targets)))
      : [];
  return { id: account.id, email: account.email, status: account.status, isProtected: protectedAccount, allowedStatuses: [...allowed] };
}

export async function getStaffSelf(actor: Actor): Promise<StaffSelfProfile | null> {
  if (actor.identity.status !== "active" || !actor.identity.staffId) return null;
  const staff = await loadStaffMember(actor.identity.staffId);
  if (!staff) return null;
  const account = staff.accountId ? await loadAccount(staff.accountId) : null;
  return { staff, linkedAccount: account ? linkedSummary(actor, staff, account, new Map()) : null };
}

export async function listStaffPolicies(actor: Actor): Promise<Record<string, StaffActionPolicy>> {
  if (!moduleGranted(actor, "staff")) return {};
  const [staff, accounts, targets] = await Promise.all([loadStaff(), loadAccounts(), activationTargets(actor)]);
  const accountsById = new Map(accounts.map((account) => [account.id, account]));
  const policies: Record<string, StaffActionPolicy> = {};
  for (const member of staff) {
    const account = member.accountId ? (accountsById.get(member.accountId) ?? null) : null;
    const self = actor.identity.staffId === member.id;
    const lockedProtected = Boolean(account?.roleIds.includes("super_admin")) && !isSuperAdmin(actor);
    let assignmentRestriction: string | null = null;
    if (self) assignmentRestriction = "You cannot change your own department.";
    else if (lockedProtected) assignmentRestriction = "Only a Super Administrator can change this record's department.";
    const identityRestriction =
      account && account.roleIds.includes("super_admin") && !self && !isSuperAdmin(actor)
        ? "Only a Super Administrator can change this record's name or email."
        : null;
    const deleteRestriction = staffDeleteBlock(actor, member, account, accounts);
    policies[member.id] = { canDelete: deleteRestriction === null, deleteRestriction, assignmentRestriction, identityRestriction, linkedAccount: account ? linkedSummary(actor, member, account, targets) : null };
  }
  return policies;
}

export async function listAccounts(actor: Actor): Promise<Account[]> {
  if (!moduleGranted(actor, "accounts")) return [];
  return loadAccounts();
}

export async function getAccount(actor: Actor, id: string): Promise<Account> {
  requireModule(actor, "accounts");
  const account = await loadAccount(id);
  if (!account) throw notFound("Account");
  return account;
}

function removesLastSuperAdmin(accounts: Account[], accountId: string, next: { roleIds: readonly string[]; status: string }): boolean {
  try {
    assertKeepsActiveSuperAdmin(accounts, accountId, next);
    return false;
  } catch {
    return true;
  }
}

function accountPolicy(actor: Actor, account: Account, accounts: Account[], staff: StaffMember[], targets: ReadonlyMap<string, ActivationTarget>): AccountActionPolicy {
  const linkedToStaff = staff.some((member) => member.accountId === account.id);
  const deleteRestriction = accountDeleteBlock(actor, account, accounts, linkedToStaff);
  const deletion = { canDelete: deleteRestriction === null, deleteRestriction };
  const none = { canManageRoles: false, canResetPassword: false, assignableRoles: [], revocableRoles: [], allowedStatuses: [], linkedToStaff, ...deletion };
  if (isActiveSuperAdmin(account) && !isSuperAdmin(actor)) return { ...none, canEdit: false, restriction: PROTECTED_ACCOUNT_ERROR };
  if (account.id === actor.userId) return { ...none, canEdit: true, restriction: OWN_ACCOUNT_ERROR };
  const systemRole = (role: string): role is DevRole => (SYSTEM_ROLES as readonly string[]).includes(role);
  const assignable = (role: string) => systemRole(role) && canAssignSystemRole(actor, role);
  return {
    canEdit: true,
    canManageRoles: canRequestRoleChanges(actor),
    canResetPassword: canEditAccounts(actor),
    assignableRoles: SYSTEM_ROLES.filter((role) => !account.roleIds.includes(role) && assignable(role)),
    revocableRoles: account.roleIds.filter((role) => assignable(role) && !removesLastSuperAdmin(accounts, account.id, { roleIds: account.roleIds.filter((item) => item !== role), status: account.status })),
    allowedStatuses: ACCOUNT_STATUS_TRANSITIONS[account.status].filter(
      (status) => canEditAccounts(actor) && (status !== "active" || !activationBlock(actor, account, targets)) && !removesLastSuperAdmin(accounts, account.id, { roleIds: account.roleIds, status }),
    ),
    restriction: null,
    linkedToStaff,
    ...deletion,
  };
}

export async function getAccountPolicies(actor: Actor): Promise<AccountPolicies> {
  if (!moduleGranted(actor, "accounts")) return { creatableRoles: [], accounts: {} };
  const [accounts, staff, targets] = await Promise.all([loadAccounts(), loadStaff(), activationTargets(actor)]);
  const policies: Record<string, AccountActionPolicy> = {};
  for (const account of accounts) policies[account.id] = accountPolicy(actor, account, accounts, staff, targets);
  const creatableRoles = SYSTEM_ROLES.filter((role) => canAssignSystemRole(actor, role));
  return { creatableRoles, accounts: policies };
}

// ---------------------------------------------------------------- departments
export async function createDepartment(actor: Actor, input: { name: string; code?: string; description?: string; headStaffId?: string | null; status?: "active" | "deactivated" }): Promise<Department> {
  // Departments is a CRUD module: its Create/Edit/Delete boxes are the only gate.
  requireModuleAction(actor, "departments", "create");
  if (input.headStaffId) throw invalid("Department Head assignment is not supported yet.");
  const name = text(input.name);
  if (!name) throw invalid("Department name is required.", { name: "Department name is required." });
  const departments = await loadDepartments();
  if (departments.some((department) => department.name.toLowerCase() === name.toLowerCase())) throw conflict("department_exists", "A department with this name already exists.");
  const requestedCode = text(input.code).toUpperCase();
  if (requestedCode && departments.some((department) => department.code.toLowerCase() === requestedCode.toLowerCase())) throw conflict("department_code_exists", "A department with this code already exists.");
  const department: Department = {
    id: newId(),
    name,
    code: requestedCode || uniqueCode(codeFor(name), departments.map((item) => item.code)),
    description: text(input.description),
    headStaffId: null,
    status: normalizeStatus(input.status),
  };
  await transact(actor, {
    variableDefinitions: "$d: Department_Data!",
    fields: "department: department_insert(data: $d)",
    variables: { d: { id: department.id, name: department.name, code: department.code, description: department.description, status: department.status } },
    audit: [{ action: AUDIT_ACTIONS.DEPARTMENT_CREATED, entityType: "department", entityId: department.id, details: { module: "organization", newValue: name } }],
  });
  return department;
}

export async function updateDepartment(actor: Actor, id: string, input: { name?: string; code?: string; description?: string; headStaffId?: string | null; status?: "active" | "deactivated" }): Promise<Department> {
  // Deactivation is the safe Delete action; every other change is Edit.
  requireModuleAction(actor, "departments", input.status === "deactivated" ? "delete" : "edit");
  const department = await loadDepartment(id);
  if (!department) throw notFound("Department");
  if (input.headStaffId !== undefined) throw invalid("Department Head assignment is not supported yet.");
  const departments = await loadDepartments();
  const next = { name: department.name, code: department.code, description: department.description, status: department.status };
  if (input.name !== undefined) {
    const name = text(input.name);
    if (!name) throw invalid("Department name is required.", { name: "Department name is required." });
    if (departments.some((item) => item.id !== id && item.name.toLowerCase() === name.toLowerCase())) throw conflict("department_exists", "A department with this name already exists.");
    next.name = name;
  }
  if (input.code !== undefined) {
    const code = text(input.code).toUpperCase();
    if (!code) throw invalid("Department code is required.");
    if (departments.some((item) => item.id !== id && item.code.toLowerCase() === code.toLowerCase())) throw conflict("department_code_exists", "A department with this code already exists.");
    next.code = code;
  }
  if (input.description !== undefined) next.description = text(input.description);
  if (input.status !== undefined) next.status = normalizeStatus(input.status);
  const changes: Array<[string, string, string]> = [];
  if (next.name !== department.name) changes.push(["name", department.name, next.name]);
  if (next.code !== department.code) changes.push(["code", department.code, next.code]);
  if (next.description !== department.description) changes.push(["description", "changed", "changed"]);
  const statusChanged = next.status !== department.status;
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $d: Department_Data!",
    fields: "department: department_update(id: $id, data: $d)",
    variables: { id, d: next },
    audit: [
      ...(changes.length > 0
        ? [{ action: AUDIT_ACTIONS.DEPARTMENT_UPDATED, entityType: "department", entityId: id, details: { module: "organization", previousValue: changes.map(([field, before]) => `${field}:${before}`).join(";"), newValue: changes.map(([field, , after]) => `${field}:${after}`).join(";") } }]
        : []),
      ...(statusChanged
        ? [{ action: AUDIT_ACTIONS.DEPARTMENT_STATUS_CHANGED, entityType: "department", entityId: id, details: { module: "organization", previousValue: department.status, newValue: next.status } }]
        : []),
    ],
  });
  return { ...department, ...next };
}

/** Phase 4 Delete box: archive/deactivate, never erase (doc 01 section 8). */
export async function deleteDepartment(actor: Actor, id: string): Promise<void> {
  requireModuleAction(actor, "departments", "delete");
  await updateDepartment(actor, id, { status: "deactivated" });
}

// ---------------------------------------------------------------- staff
async function assertAssignableDepartment(departmentId: string): Promise<Department> {
  const department = await loadDepartment(departmentId);
  if (!department) throw invalid("Invalid department reference.");
  if (department.status !== "active") throw invalid("Staff cannot be assigned to a deactivated department.");
  return department;
}

export async function createStaff(
  actor: Actor,
  input: {
    displayName: string; position: string; departmentId?: string | null; email: string;
    avatarUrl?: string | null; accountId?: string | null; provisionPendingAccount?: boolean; initialPassword?: string; systemRoleIds?: string[];
  } & StaffProfileInput,
): Promise<StaffMember> {
  requireOperation(actor, "organization.staff.manage");
  requireModuleAction(actor, "staff", "create");
  const displayName = text(input.displayName);
  if (!displayName) throw invalid("Display name is required.", { displayName: "Display name is required." });
  const email = text(input.email);
  if (!email) throw invalid("Email is required.", { email: "Email is required." });
  const position = text(input.position);
  if (!position) throw invalid("Position is required.");
  const departmentId = input.departmentId ?? null;
  if (departmentId) await assertAssignableDepartment(departmentId);
  const requestedRoles = input.systemRoleIds ?? [];
  if (requestedRoles.length > 0) {
    if (!input.provisionPendingAccount) throw invalid("Roles can only be granted to a newly provisioned account.");
    requireModule(actor, "accounts");
    if (requestedRoles.includes("super_admin") && !isSuperAdmin(actor)) throw invalid("Cannot create a protected Super Administrator account.");
  }
  const initialRoles = requestedRoles.length > 0 ? await validateInitialRoles(actor, requestedRoles) : [];
  if (input.provisionPendingAccount && input.accountId) throw invalid("A staff record cannot link an existing account and provision a new one.");
  // Observe a rejection immediately; a login that finishes after a later failure is deleted below.
  const firebaseLogin = input.provisionPendingAccount ? Promise.allSettled([createFirebaseUser(email, displayName, input.initialPassword)]) : undefined;
  try {
  const existingAccount = input.accountId ? await loadAccount(input.accountId) : null;
  if (input.accountId && !existingAccount) throw invalid("The linked account does not exist.");
  if (existingAccount && isActiveSuperAdmin(existingAccount) && !isSuperAdmin(actor)) throw new ApiError(403, "forbidden", PROTECTED_STAFF_ERROR);
  if (existingAccount) {
    const alreadyLinked = await loadStaffForAccount(existingAccount.id);
    if (alreadyLinked) throw conflict("account_linked", "This account is already linked to a staff record.");
    await uniqueEmail(email, null, existingAccount.id);
  } else {
    await uniqueEmail(email, null, null);
  }

  const staffId = newId();
  const profile = { ...profileData(input), avatarUrl: input.avatarUrl ?? null };
  validateGovernmentIdProfile(profile);
  const staffData = { id: staffId, displayName, position, departmentId: departmentId ?? undefined, status: "active", email, profile };
  const login = (await firebaseLogin)?.[0];
  if (login?.status === "rejected") throw login.reason;
  const firebaseUid = login?.value;
  const accountId = input.provisionPendingAccount ? newId() : (input.accountId ?? null);
  const roleFields = accountId ? initialRoleTransactionFields(actor, accountId, initialRoles, staffId) : null;
  const audit = { action: AUDIT_ACTIONS.STAFF_CREATED, entityType: "staff", entityId: staffId, details: { module: "organization", newValue: initialRoles.length > 0 ? `active; ${roleFields?.direct ? "roles" : "pending role approvals"} [${initialRoles.map(({ role }) => role).sort().join(",")}]` : "active", ...(accountId ? { accountId } : {}) } };
  {
    if (input.provisionPendingAccount && accountId && roleFields) {
      const initialDefinitions = ["$staff: StaffMember_Data!", "$account: UserAccount_Data!", ...roleFields.definitions];
      const initialFields = ["staff: staffMember_insert(data: $staff)", "account: userAccount_insert(data: $account)", ...roleFields.fields];
      const initialVariables: Record<string, unknown> = {
        staff: staffData,
        account: { id: accountId, email, displayName, status: "pending", portal: portalForRoles(initialRoles.map(({ role }) => role)), staffId, firebaseUid, createdById: actor.userId },
        ...roleFields.variables,
      };
      await transact(actor, {
        variableDefinitions: initialDefinitions.join(", "),
        fields: initialFields.join("\n"),
        variables: initialVariables,
        audit: [audit],
      });
    } else if (accountId) {
      await transact(actor, {
        variableDefinitions: "$staff: StaffMember_Data!, $accountId: UUID!, $account: UserAccount_Data!",
        fields: ["staff: staffMember_insert(data: $staff)", "account: userAccount_update(id: $accountId, data: $account)"].join("\n"),
        variables: { staff: staffData, accountId, account: { staffId } },
        audit: [audit],
      });
    } else {
      await transact(actor, { variableDefinitions: "$staff: StaffMember_Data!", fields: "staff: staffMember_insert(data: $staff)", variables: { staff: staffData }, audit: [audit] });
    }
  }
  return { id: staffId, displayName, position, departmentId, status: "active", email, createdAt: manilaToday(), accountId, ...profile } as StaffMember;
  } catch (error) {
    const created = (await firebaseLogin)?.[0];
    if (created?.status === "fulfilled" && created.value) await getAuth(getAdminApp()).deleteUser(created.value).catch(() => undefined);
    throw error;
  }
}

export async function updateStaff(
  actor: Actor,
  id: string,
  input: {
    displayName?: string; position?: string; departmentId?: string | null; status?: StaffMember["status"];
    avatarUrl?: string | null; accountId?: string | null; email?: string;
  } & StaffProfileInput,
): Promise<StaffMember> {
  requireOperation(actor, "organization.staff.manage");
  requireModuleAction(actor, "staff", "edit");
  const staff = await loadStaffMember(id);
  if (!staff) throw notFound("Staff member");
  if (input.status !== undefined) throw invalid("Employment status changes are not supported.");
  const next = { displayName: staff.displayName, position: staff.position, email: staff.email, departmentId: staff.departmentId, avatarUrl: staff.avatarUrl, accountId: staff.accountId };
  if (input.displayName !== undefined) {
    const displayName = text(input.displayName);
    if (!displayName) throw invalid("Display name is required.");
    next.displayName = displayName;
  }
  if (input.position !== undefined) next.position = text(input.position);
  if (input.email !== undefined) {
    const email = text(input.email);
    if (!email) throw invalid("Email is required.");
    next.email = email;
  }
  if (input.departmentId !== undefined) {
    if (input.departmentId && input.departmentId !== staff.departmentId) await assertAssignableDepartment(input.departmentId);
    next.departmentId = input.departmentId;
  }
  if (input.avatarUrl !== undefined) {
    // The upload route owns the URL; an ordinary save may only clear it. The newest value is read again below.
    next.avatarUrl = input.avatarUrl;
  }
  if (input.accountId !== undefined) next.accountId = input.accountId;

  const departmentChanged = next.departmentId !== staff.departmentId;
  const accountChanged = next.accountId !== staff.accountId;
  const identityChanged = next.displayName !== staff.displayName || next.email.toLowerCase() !== staff.email.toLowerCase();
  const linked = accountChanged ? null : staff.accountId ? await loadAccount(staff.accountId) : null;
  if (departmentChanged || accountChanged) {
    if (actor.identity.staffId === staff.id && !isSuperAdmin(actor)) throw new ApiError(403, "forbidden", SELF_MODIFICATION_ERROR);
    if (linked && linked.roleIds.includes("super_admin") && !isSuperAdmin(actor)) throw new ApiError(403, "forbidden", PROTECTED_STAFF_ERROR);
  }
  if (accountChanged && next.accountId) {
    const target = await loadAccount(next.accountId);
    if (!target) throw invalid("The linked account does not exist.");
    if (isActiveSuperAdmin(target) && !isSuperAdmin(actor)) throw new ApiError(403, "forbidden", PROTECTED_STAFF_ERROR);
  }
  if (linked && identityChanged) {
    if (linked.roleIds.includes("super_admin") && actor.identity.staffId !== staff.id && !isSuperAdmin(actor)) throw new ApiError(403, "forbidden", PROTECTED_STAFF_ERROR);
  }
  if (next.email.toLowerCase() !== staff.email.toLowerCase()) await uniqueEmail(next.email, staff.id, linked?.id ?? null);

  const changes: Array<[string, string | null, string | null]> = [];
  if (next.displayName !== staff.displayName) changes.push(["displayName", staff.displayName, next.displayName]);
  if (next.email.toLowerCase() !== staff.email.toLowerCase()) changes.push(["email", staff.email, next.email]);
  if (next.departmentId !== staff.departmentId) changes.push(["department", staff.departmentId, next.departmentId]);
  if (next.accountId !== staff.accountId) changes.push(["account", staff.accountId, next.accountId]);
  const describe = (value: string | null) => value ?? "none";
  // Read the profile again just before the write: an avatar upload may have committed while the checks ran.
  const latest = await loadStaffProfile(id);
  const latestAvatarUrl = typeof latest?.avatarUrl === "string" ? latest.avatarUrl : null;
  // The newest profile is authoritative for the avatar; only a missing profile row falls back to the request.
  next.avatarUrl = input.avatarUrl === null ? null : latest ? latestAvatarUrl : (input.avatarUrl ?? next.avatarUrl);
  const nextProfile = mergeStaffProfile(latest ?? storedProfile(staff), profileData(input), next.avatarUrl ?? null);
  // A legacy ID number stays saveable while it is unchanged; the current format is enforced when the ID is edited.
  const previousIdType = (latest?.governmentIdType as string | undefined) ?? null;
  const previousIdNumber = (latest?.governmentIdNumber as string | undefined) ?? null;
  const nextIdType = (nextProfile.governmentIdType as string | undefined) ?? null;
  const nextIdNumber = (nextProfile.governmentIdNumber as string | undefined) ?? null;
  if (nextIdType !== previousIdType || nextIdNumber !== previousIdNumber) validateGovernmentIdProfile(nextProfile as Record<string, string | null>);
  const syncAccount = Boolean(linked && identityChanged);
  const emailChanged = next.email.toLowerCase() !== staff.email.toLowerCase();
  const save = () => transact(actor, {
    variableDefinitions: ["$id: UUID!", "$staff: StaffMember_Data!", ...(syncAccount ? ["$syncId: UUID!", "$sync: UserAccount_Data!"] : [])].join(", "),
    fields: ["staff: staffMember_update(id: $id, data: $staff)", ...(syncAccount ? ["account: userAccount_update(id: $syncId, data: $sync)"] : [])].join("\n"),
    variables: {
      id,
      staff: { displayName: next.displayName, position: next.position, email: next.email, departmentId: next.departmentId, profile: nextProfile },
      ...(syncAccount ? { syncId: linked!.id, sync: { displayName: next.displayName, ...(emailChanged ? { email: next.email } : {}) } } : {}),
    },
    audit:
      changes.length > 0
        ? [{ action: AUDIT_ACTIONS.STAFF_UPDATED, entityType: "staff", entityId: id, details: { module: "organization", previousValue: changes.map(([field, before]) => `${field}:${describe(before)}`).join(";"), newValue: changes.map(([field, , after]) => `${field}:${describe(after)}`).join(";") } }]
        : [],
  });
  await (linked && emailChanged ? saveWithSignInEmail(actor, linked, next.email, save) : save());
  if (input.avatarUrl === null) await deleteStaffAvatar(latest);
  return { ...staff, ...next, ...profileData(input) } as StaffMember;
}

export async function updateLinkedAccountStatus(actor: Actor, staffId: string, status: AccountStatus): Promise<LinkedAccountSummary> {
  requireOperation(actor, "organization.staff.manage");
  requireModuleAction(actor, "staff", "edit");
  const staff = await loadStaffMember(staffId);
  if (!staff) throw notFound("Staff member");
  if (!staff.accountId) throw conflict("no_linked_account", "This staff record has no linked account.");
  const account = await loadAccount(staff.accountId);
  if (!account) throw notFound("Account");
  if (!STAFF_ACCOUNT_STATUSES.includes(status)) throw invalid("This account status cannot be set from Staff & Access.");
  if (account.roleIds.includes("super_admin")) throw new ApiError(403, "forbidden", PROTECTED_ACCOUNT_ERROR);
  if ((actor.identity.staffId === staff.id || actor.userId === account.id) && !isSuperAdmin(actor)) throw new ApiError(403, "forbidden", SELF_MODIFICATION_ERROR);
  if (!ACCOUNT_STATUS_TRANSITIONS[account.status].includes(status)) throw conflict("invalid_transition", `Invalid status transition from ${account.status} to ${status}.`);
  const targets = status === "active" ? await activationTargets(actor, account) : new Map<string, ActivationTarget>();
  const block = status === "active" ? activationBlock(actor, account, targets) : null;
  if (block) throw block;
  const accounts = await loadAccounts();
  assertKeepsActiveSuperAdmin(accounts, account.id, { roleIds: account.roleIds, status });
  const selfNote = account.status === "pending" && status === "active" ? selfApprovalNote(account.createdBy, actor.userId, "requested this account") : undefined;
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $status: String!, $previous: String!, $event: AccountStatusEvent_Data!, $staffId: UUID!",
    fields: [superAdminLock, accountStatusWrite(actor, account, status, staffId), "event: accountStatusEvent_insert(data: $event)", ...(status !== "active" ? [`query @redact { ${remainingSuperAdmin} }`] : [])].join("\n"),
    markers: SUPER_ADMIN_MARKERS,
    variables: { id: account.id, staffId, status, previous: account.status, event: { accountId: account.id, actorId: actor.userId, previousStatus: account.status, newStatus: status, reason: selfNote } },
    audit: [{ action: AUDIT_ACTIONS.ACCOUNT_STATUS_CHANGED, entityType: "account", entityId: account.id, details: { module: "organization", previousValue: account.status, newValue: status, ...(selfNote ? { reason: selfNote } : {}) } }],
  });
  return linkedSummary(actor, staff, { ...account, status }, targets);
}

/** Why this employee record cannot be removed, or null when it can. A linked account goes with it and follows the account guards. */
function staffDeleteBlock(actor: Actor, staff: StaffMember, account: Account | null, accounts: Account[]): string | null {
  if (actor.identity.staffId === staff.id) return "You cannot remove your own staff record.";
  if (!account) return null;
  return accountDeleteBlock(actor, account, accounts, true, true);
}

/** Removes an employee (and the linked account) from the system. Past records keep the name; the login ends. */
export async function deleteStaff(actor: Actor, id: string): Promise<void> {
  requireOperation(actor, "organization.staff.manage");
  requireModuleAction(actor, "staff", "delete");
  const staff = await loadStaffMember(id);
  if (!staff) throw notFound("Staff member");
  const accounts = await loadAccounts();
  const account = staff.accountId ? (accounts.find((item) => item.id === staff.accountId) ?? null) : null;
  const block = staffDeleteBlock(actor, staff, account, accounts);
  if (block) throw new ApiError(409, "deletion_blocked", block);
  const removal = account ? accountRemovalFields("account", account.id, account) : null;
  await transact(actor, {
    // headStaffId is plain text (no foreign key), so the head filter takes a String, not a UUID.
    variableDefinitions: ["$id: UUID!", "$idText: String!", "$email: String!", ...(removal?.variableDefinitions ?? [])].join(", "),
    fields: [
      `staff: staffMember_update(id: $id, data: { status: "${DELETED_STATUS}", email: $email })`,
      "heads: department_updateMany(where: { headStaffId: { eq: $idText } }, data: { headStaffId: null })",
      ...(removal?.fields ?? []),
    ].join("\n"),
    variables: { id, idText: id, email: deletedEmail(id), ...(removal?.variables(actor.userId) ?? {}) },
    markers: SUPER_ADMIN_MARKERS,
    audit: [{ action: AUDIT_ACTIONS.STAFF_DELETED, entityType: "staff", entityId: id, details: { module: "organization", previousValue: staff.email, newValue: DELETED_STATUS, ...(account ? { accountId: account.id } : {}) } }],
  });
  if (account) await endFirebaseLogin(account.id);
}

/**
 * Plan for removing the sign-in account of a seller who is being removed. Throws when the account guards
 * (own account, protected Super Administrator, last Super Administrator) refuse. Null when the account is already gone.
 * The caller puts `definitions`, `fields` and `variables` into its own transaction and calls `finish` after it commits.
 */
export async function planLinkedAccountRemoval(actor: Actor, accountId: string): Promise<{ definitions: string[]; fields: string[]; variables: Record<string, unknown>; audit: { action: string; entityType: "account"; entityId: string; details: Record<string, unknown> }; finish: () => Promise<void> } | null> {
  const account = await loadAccount(accountId);
  if (!account) return null;
  const accounts = await loadAccounts();
  const block = accountDeleteBlock(actor, account, accounts, true, true);
  if (block) throw new ApiError(409, "deletion_blocked", block);
  const removal = accountRemovalFields("account", accountId, account);
  return {
    definitions: removal.variableDefinitions,
    fields: removal.fields,
    variables: removal.variables(actor.userId),
    audit: { action: AUDIT_ACTIONS.ACCOUNT_DELETED, entityType: "account", entityId: accountId, details: { module: "organization", previousValue: account.email, newValue: DELETED_STATUS } },
    finish: () => endFirebaseLogin(accountId),
  };
}

/** Removes an account that belongs to no employee. */
export async function deleteAccount(actor: Actor, id: string): Promise<void> {
  requireModule(actor, "accounts");
  requireModuleAction(actor, "accounts", "delete");
  const account = await loadAccount(id);
  if (!account) throw notFound("Account");
  const [accounts, staff] = await Promise.all([loadAccounts(), loadStaff()]);
  const block = accountDeleteBlock(actor, account, accounts, staff.some((member) => member.accountId === id));
  if (block) throw new ApiError(409, "deletion_blocked", block);
  const removal = accountRemovalFields("account", id, account);
  await transact(actor, {
    variableDefinitions: removal.variableDefinitions.join(", "),
    fields: removal.fields.join("\n"),
    variables: removal.variables(actor.userId),
    markers: SUPER_ADMIN_MARKERS,
    audit: [{ action: AUDIT_ACTIONS.ACCOUNT_DELETED, entityType: "account", entityId: id, details: { module: "organization", previousValue: account.email, newValue: DELETED_STATUS } }],
  });
  await endFirebaseLogin(id);
}

// ---------------------------------------------------------------- accounts
export async function createAccount(actor: Actor, input: { displayName: string; email: string; roleIds: string[]; departmentId?: string | null; initialPassword?: string }): Promise<Account> {
  requireModule(actor, "accounts");
  requireModuleAction(actor, "accounts", "create");
  if (input.departmentId) throw invalid("Assign a department through Staff & Access when the account is linked to an employee.");
  const displayName = text(input.displayName);
  const email = text(input.email);
  if (!displayName) throw invalid("Display name is required.", { displayName: "Display name is required." });
  if (!email) throw invalid("Email is required.", { email: "Email is required." });
  if (input.roleIds.includes("super_admin") && !isSuperAdmin(actor)) throw new ApiError(403, "forbidden", "Cannot create a protected Super Administrator account.");
  const initialRoles = await validateInitialRoles(actor, input.roleIds);
  const roleIds = initialRoles.map(({ role }) => role);
  await uniqueEmail(email, null, null);
  const accountId = newId();
  const firebaseUid = await createFirebaseUser(email, displayName, input.initialPassword);
  const roleFields = initialRoleTransactionFields(actor, accountId, initialRoles);
  try {
    const initialDefinitions = ["$account: UserAccount_Data!", ...roleFields.definitions];
    const initialFields = ["account: userAccount_insert(data: $account)", ...roleFields.fields];
    const initialVariables: Record<string, unknown> = {
      account: { id: accountId, email, displayName, status: "pending", portal: portalForRoles(roleIds), firebaseUid, createdById: actor.userId },
      ...roleFields.variables,
    };
    await transact(actor, {
      variableDefinitions: initialDefinitions.join(", "),
      fields: initialFields.join("\n"),
      variables: initialVariables,
      audit: [{ action: AUDIT_ACTIONS.ACCOUNT_CREATED, entityType: "account", entityId: accountId, details: { module: "organization", newValue: roleIds.length > 0 ? `${roleFields.direct ? "roles" : "pending role approvals"} [${[...roleIds].sort().join(",")}]` : "pending" } }],
    });
  } catch (error) {
    if (firebaseUid) await getAuth(getAdminApp()).deleteUser(firebaseUid).catch(() => undefined);
    throw error;
  }
  return { id: accountId, displayName, email, roleIds: roleFields.direct ? roleIds : [], status: "pending", departmentId: null, createdAt: manilaToday(), createdBy: actor.userId };
}

export async function updateAccount(actor: Actor, id: string, input: { displayName?: string; email?: string; departmentId?: string | null }): Promise<Account> {
  requireModule(actor, "accounts");
  requireModuleAction(actor, "accounts", "edit");
  const account = await loadAccount(id);
  if (!account) throw notFound("Account");
  assertAccountEditable(actor, account);
  const staff = await loadStaffForAccount(id);
  const next = { displayName: account.displayName, email: account.email };
  if (input.displayName !== undefined) {
    const displayName = text(input.displayName);
    if (!displayName) throw invalid("Display name is required.");
    if (staff && displayName !== account.displayName) throw invalid(LINKED_ACCOUNT_ERROR);
    next.displayName = displayName;
  }
  if (input.email !== undefined) {
    const email = text(input.email);
    if (!email) throw invalid("Email is required.");
    if (staff && email.toLowerCase() !== account.email.toLowerCase()) throw invalid(LINKED_ACCOUNT_ERROR);
    if (email.toLowerCase() !== account.email.toLowerCase()) await uniqueEmail(email, staff?.id ?? null, account.id);
    next.email = email;
  }
  if (input.departmentId !== undefined && input.departmentId !== account.departmentId) throw invalid("The department is managed through the linked staff record in Staff & Access.");
  const changes: Array<[string, string, string]> = [];
  if (next.displayName !== account.displayName) changes.push(["displayName", account.displayName, next.displayName]);
  if (next.email.toLowerCase() !== account.email.toLowerCase()) changes.push(["email", account.email, next.email]);
  const save = () => transact(actor, {
    variableDefinitions: "$id: UUID!, $data: UserAccount_Data!",
    fields: "account: userAccount_update(id: $id, data: $data)",
    variables: { id, data: next },
    audit: changes.length > 0 ? [{ action: AUDIT_ACTIONS.ACCOUNT_UPDATED, entityType: "account", entityId: id, details: { module: "organization", previousValue: changes.map(([field, before]) => `${field}:${before}`).join(";"), newValue: changes.map(([field, , after]) => `${field}:${after}`).join(";") } }] : [],
  });
  await (next.email.toLowerCase() !== account.email.toLowerCase() ? saveWithSignInEmail(actor, account, next.email, save) : save());
  return { ...account, ...next };
}

/**
 * A member link grants a sales role on the account, which is an Accounts access change. It therefore needs
 * the same authority as a role change from the Accounts screen, not the Sales Network record permission.
 * Returns the account the caller is allowed to change.
 */
export async function assertCanChangeSalesAccountRole(actor: Actor, accountId: string, roles: readonly DevRole[]): Promise<Account> {
  requireModule(actor, "accounts");
  requireModuleAction(actor, "accounts", "edit");
  const account = await loadAccount(accountId);
  if (!account) throw invalid("The linked account does not exist.");
  assertAccountEditable(actor, account);
  if (actor.userId === account.id && !isSuperAdmin(actor)) throw new ApiError(403, "forbidden", OWN_ACCOUNT_ERROR);
  for (const role of roles) assertCanAssignSystemRole(actor, role);
  return account;
}

/** Manual assignment through the account screen. Super Admin applies; other holders store a pending approval request. */
export async function assignAccountRole(actor: Actor, id: string, role: string): Promise<AccountRoleChangeResult> {
  return changeAccountRole(actor, id, role, "assign");
}

/** Manual removal through the account screen. Super Admin applies; other holders store a pending approval request. */
export async function revokeAccountRole(actor: Actor, id: string, role: string): Promise<AccountRoleChangeResult> {
  return changeAccountRole(actor, id, role, "remove");
}

export async function updateAccountStatus(actor: Actor, id: string, status: AccountStatus): Promise<Account> {
  requireModule(actor, "accounts");
  requireModuleAction(actor, "accounts", "edit");
  const account = await loadAccount(id);
  if (!account) throw notFound("Account");
  assertAccountEditable(actor, account);
  if (actor.userId === account.id && !isSuperAdmin(actor)) throw new ApiError(403, "forbidden", OWN_ACCOUNT_ERROR);
  if (!ACCOUNT_STATUS_TRANSITIONS[account.status].includes(status)) throw conflict("invalid_transition", `Invalid status transition from ${account.status} to ${status}.`);
  if (status === "active") {
    const block = activationBlock(actor, account, await activationTargets(actor, account));
    if (block) throw block;
  }
  const accounts = await loadAccounts();
  assertKeepsActiveSuperAdmin(accounts, id, { roleIds: account.roleIds, status });
  const selfNote = account.status === "pending" && status === "active" ? selfApprovalNote(account.createdBy, actor.userId, "requested this account") : undefined;
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $status: String!, $previous: String!, $event: AccountStatusEvent_Data!",
    fields: [superAdminLock, accountStatusWrite(actor, account, status), "event: accountStatusEvent_insert(data: $event)", ...(status !== "active" ? [`query @redact { ${remainingSuperAdmin} }`] : [])].join("\n"),
    markers: SUPER_ADMIN_MARKERS,
    variables: { id, status, previous: account.status, event: { accountId: id, actorId: actor.userId, previousStatus: account.status, newStatus: status, reason: selfNote } },
    audit: [{ action: AUDIT_ACTIONS.ACCOUNT_STATUS_CHANGED, entityType: "account", entityId: id, details: { module: "organization", previousValue: account.status, newValue: status, ...(selfNote ? { reason: selfNote } : {}) } }],
  });
  return { ...account, status };
}

/** Why no sign-in matches the account's email: an email changed before both were kept in step, or no sign-in at all. */
async function missingSignIn(accountId: string): Promise<ApiError> {
  const row = await dbRead<{ userAccount: { firebaseUid: string | null } | null }>("query($id: UUID!) { userAccount(id: $id) { firebaseUid } }", { id: accountId });
  const uid = row.userAccount?.firebaseUid;
  const user = uid ? await getAuth(getAdminApp()).getUser(uid).catch(() => null) : null;
  return conflict("sign_in_not_found", user?.email
    ? `This person still signs in with ${user.email}. Save that email on their record first, then change it to the new one and request the reset again.`
    : "This account has no sign-in, so there is no password to reset. Ask a Super Administrator to remove it and create a new account.");
}

/** Requests a Firebase password-reset email. A signed-in user may reset their own; managing another account needs Accounts authority. Never generates, returns or stores a password. */
export async function requestPasswordReset(actor: Actor, id: string): Promise<{ email: string; resetLink?: string }> {
  const self = actor.userId === id;
  if (!self) {
    // Check authority before loading another account, so the response cannot reveal whether an ID exists.
    requireModule(actor, "accounts");
    if (!canEditAccounts(actor)) throw new ApiError(403, "forbidden", "Only an Administrator or Super Administrator can reset a password.");
  }
  const account = await loadAccount(id);
  if (!account) throw notFound("Account");
  if (!self) assertAccountEditable(actor, account);
  const link = await getAuth(getAdminApp()).generatePasswordResetLink(account.email).catch(async (error: unknown) => {
    if (!["auth/user-not-found", "auth/email-not-found"].includes(firebaseErrorCode(error))) throw error;
    throw await missingSignIn(id);
  });
  await transact(actor, {
    variableDefinitions: "",
    fields: "",
    variables: {},
    audit: [{ action: AUDIT_ACTIONS.ACCOUNT_PASSWORD_RESET, entityType: "account", entityId: id, details: { module: "organization", channel: "email", ...(self ? { self: true } : {}) } }],
  });
  // The Auth emulator has no mail delivery; local QA uses the generated link. Never returned outside local emulator work.
  return { email: account.email, ...(process.env.FIREBASE_AUTH_EMULATOR_HOST ? { resetLink: link } : {}) };
}
