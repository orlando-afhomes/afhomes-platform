import "server-only";
import { ApiError } from "@/server/api/errors";
import { AUDIT_ACTIONS } from "@/modules/audit/types";
import { latestAccreditation, sellerLoginEnded, toIdentity, type Actor, type UserRow } from "@/server/auth/actor";
import {
  assertCanAssignSystemRole,
  assertCanDelegateAccess,
  isSuperAdmin,
  LAST_SUPER_ADMIN_ERROR,
  OWN_ACCOUNT_ERROR,
  PROTECTED_ACCOUNT_ERROR,
} from "@/server/auth/guards";
import {
  customRoleIdOf,
  getRoleGrantIds,
  hasOperationPermission,
  hasModuleAction,
  normalizeAccessGrants,
  SYSTEM_ROLES,
} from "@/modules/identity/permissions";
import type { DevRole } from "@/modules/identity/types";
import { canDecideRegistrations } from "@/modules/accreditation/registration";
import { getVisibleMemberIds } from "@/modules/identity/record-scope";
import { loadMembers } from "@/server/repositories/sales-network";
import type {
  AccountRoleChangeResult,
  CustomRoleChoice,
  RoleApprovalBoard,
  RoleApprovalSource,
  RoleApprovalStatus,
  RoleApprovalView,
  RoleChangeAction,
} from "@/modules/accounts/role-approval";
import { ROLE_ASSIGN_REQUEST_OPERATION, customRoleAssignment } from "@/modules/accounts/role-approval";
import type { Account } from "@/modules/accounts/types";
import { dbRead, listAll, uniqueViolation } from "@/server/db";
import { isActiveSuperAdmin, loadAccount, loadAccounts } from "@/server/repositories/organization";
import { conflict, invalid, newId, notFound, nowIso, transact } from "@/server/services/common";

const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Administrator",
  admin: "Administrator",
  finance: "Finance",
  hr: "HR",
  clerk: "Clerk",
  gsd: "GSD (development only)",
  svd: "SVD",
  ssm: "SSM",
  sm: "SM",
  ost: "OST",
};

const APPROVAL_FIELDS = "id userId role action status source baseStatus baseAssignmentVersion baseRoleVersion baseRoleGrants workflow requestedById requestedAt decidedById decidedAt";
const CUSTOM_ROLE_FIELDS = "id name grants status version";

type ApprovalRow = {
  id: string;
  userId: string;
  role: string;
  action: string;
  status: string;
  source: string | null;
  baseStatus: string | null;
  baseAssignmentVersion: number | null;
  baseRoleVersion: number | null;
  baseRoleGrants: unknown;
  workflow: unknown;
  requestedById: string;
  requestedAt: string;
  decidedById: string | null;
  decidedAt: string | null;
};

type CustomRoleRow = {
  id: string;
  name: string;
  grants: unknown;
  status: string;
  version: number;
};

type AssignmentRow = { role: string; status: string; version: number };

export type TransactionFields = {
  variableDefinitions: string;
  fields: string;
  variables: Record<string, unknown>;
};

const staleRole = () => conflict("stale_role_assignment", "The role or assignment changed. Reject any pending request and ask for a fresh one.");
export const SUPER_ADMIN_MARKERS = {
  LAST_SUPER_ADMIN: conflict("last_super_admin", LAST_SUPER_ADMIN_ERROR),
  STALE_ROLE_ASSIGNMENT: staleRole(),
  APPROVER_INELIGIBLE: conflict("approver_ineligible", "The acting Super Administrator is no longer active."),
  REQUESTER_INELIGIBLE: conflict("requester_ineligible", "The requester no longer has authority. Reject this request and ask for a fresh one."),
};

export const superAdminLock = 'superAdminLock: superAdminGuard_upsert(data: { key: "active", touchedAt_expr: "request.time" })';
export const remainingSuperAdmin = 'remainingSuperAdmin: roleAssignments(where: { role: { eq: "super_admin" }, status: { eq: "active" }, user: { status: { eq: "active" } } }, limit: 1) @check(expr: "this.size() == 1", message: "LAST_SUPER_ADMIN") { userId }';

/** Insert only when absent, otherwise update only the row and state we observed. */
export function roleAssignmentFields(
  alias: string,
  input: { userId: string; role: string; status: "active" | "inactive"; baseAssignment: AssignmentRow | null },
): TransactionFields {
  const { baseAssignment } = input;
  if (baseAssignment === null) return {
    variableDefinitions: `$${alias}: RoleAssignment_Data!`,
    fields: `${alias}: roleAssignment_insert(data: $${alias})`,
    variables: { [alias]: { userId: input.userId, role: input.role, status: input.status } },
  };
  return {
    variableDefinitions: `$${alias}User: UUID!, $${alias}Role: String!, $${alias}Base: String!, $${alias}Version: Int!`,
    fields: `${alias}: roleAssignment_updateMany(where: { userId: { eq: $${alias}User }, role: { eq: $${alias}Role }, status: { eq: $${alias}Base }, version: { eq: $${alias}Version } }, data: { status: "${input.status}", version_update: { inc: 1 } }) @check(expr: "this == 1", message: "STALE_ROLE_ASSIGNMENT")`,
    variables: { [`${alias}User`]: input.userId, [`${alias}Role`]: baseAssignment.role, [`${alias}Base`]: baseAssignment.status, [`${alias}Version`]: baseAssignment.version },
  };
}

/** Transaction fields that insert one pending UserRoleApproval row; callers may merge them into their own transaction. */
export function roleApprovalInsertFields(
  alias: string,
  input: {
    id?: string;
    userId: string;
    role: string;
    action: RoleChangeAction;
    status?: RoleApprovalStatus;
    source?: RoleApprovalSource;
    baseAssignment: AssignmentRow | null;
    baseRoleVersion: number;
    baseRoleGrants: readonly string[];
    workflow?: Workflow;
    requestedById: string;
  },
): TransactionFields & { id: string } {
  const id = input.id ?? newId();
  return {
    id,
    variableDefinitions: `$${alias}: UserRoleApproval_Data!`,
    fields: `${alias}: userRoleApproval_insert(data: $${alias})`,
    variables: {
      [alias]: {
        id,
        userId: input.userId,
        role: input.role,
        action: input.action,
        status: input.status ?? "pending",
        source: input.source ?? "manual",
        baseStatus: input.baseAssignment?.status ?? null,
        baseAssignmentVersion: input.baseAssignment?.version ?? 0,
        baseRoleVersion: input.baseRoleVersion,
        baseRoleGrants: input.baseRoleGrants,
        workflow: input.workflow,
        requestedById: input.requestedById,
      },
    },
  };
}

type Workflow =
  | { kind: "account-create" }
  | { kind: "staff-create"; staffId: string }
  | { kind: "member-create" | "member-transfer"; memberId: string; designation: string; previousRole?: string }
  | { kind: "seller-entry" | "registration"; memberId: string; designation: string; previousRole?: string; accreditationId: string };

/** Writes the workflow's role change in the same transaction as its originating record. */
export async function workflowRoleChangeFields(
  actor: Actor,
  alias: string,
  input: { userId: string; role: string; action: RoleChangeAction; baseAssignment: AssignmentRow | null; workflow: Workflow; waitForAccreditation?: boolean },
): Promise<(TransactionFields & { pending: boolean; approvalId?: string }) | null> {
  const { action, baseAssignment, workflow } = input;
  const baseStatus = baseAssignment?.status ?? null;
  const role = normalizeRoleInput(input.role);
  if (action === "assign" ? baseStatus === "active" : baseStatus !== "active") return null;
  if (isSuperAdmin(actor) && !input.waitForAccreditation) {
    return { ...roleAssignmentFields(alias, { ...input, role, status: action === "assign" ? "active" : "inactive" }), pending: false };
  }
  const snapshot = await loadSystemSnapshot(role as DevRole, actor);
  if (workflow.kind === "member-create" || workflow.kind === "member-transfer") {
    assertCanAssignSystemRole(actor, role as DevRole, snapshot.grants);
  }
  const fields = roleApprovalInsertFields(alias, {
    ...input, role, source: "workflow", baseRoleVersion: snapshot.version, baseRoleGrants: snapshot.grants, requestedById: actor.userId,
  });
  return { ...fields, pending: true, approvalId: fields.id };
}

/** True when the active identity holds organization.roles.assign.request. */
export function holdsRoleAssignRequest(actor: Actor): boolean {
  return hasOperationPermission(actor.identity, ROLE_ASSIGN_REQUEST_OPERATION);
}

/** Active Super Administrators act directly; other requestors need organization.roles.assign.request. */
export function canRequestRoleChanges(actor: Actor): boolean {
  return isSuperAdmin(actor) || holdsRoleAssignRequest(actor);
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function normalizeCustomGrants(row: CustomRoleRow): string[] {
  return normalizeAccessGrants(stringList(row.grants));
}

function customRoleLabel(role: string, customRoles: readonly CustomRoleRow[]): string {
  const id = customRoleIdOf(role);
  if (!id) return ROLE_LABELS[role] ?? role;
  return customRoles.find((item) => item.id === id)?.name ?? "Custom role";
}

function canManageCustomRole(actor: Actor, row: CustomRoleRow): boolean {
  if (!canRequestRoleChanges(actor)) return false;
  try {
    assertCanDelegateAccess(actor, normalizeCustomGrants(row));
    return true;
  } catch {
    return false;
  }
}

async function loadCustomRoles(): Promise<CustomRoleRow[]> {
  const rows = await listAll<CustomRoleRow>("customRoles", CUSTOM_ROLE_FIELDS, { orderBy: "[{ name: ASC }]" });
  return rows.map((row) => ({ ...row, status: row.status === "active" ? "active" : "deactivated" }));
}

async function loadCustomRole(id: string): Promise<CustomRoleRow | null> {
  const result = await dbRead<{ customRole: CustomRoleRow | null }>(
    `query($id: UUID!) { customRole(id: $id) { ${CUSTOM_ROLE_FIELDS} } }`,
    { id },
  );
  if (!result.customRole) return null;
  return { ...result.customRole, status: result.customRole.status === "active" ? "active" : "deactivated" };
}

function normalizeRoleInput(roleInput: string): string {
  const role = roleInput.trim();
  const custom = customRoleAssignment(role);
  if (custom) return custom;
  if ((SYSTEM_ROLES as readonly string[]).includes(role)) return role;
  throw invalid("Choose a valid system or custom role.");
}

export async function loadAssignment(userId: string, role: string): Promise<AssignmentRow | null> {
  const { roleAssignments } = await dbRead<{ roleAssignments: AssignmentRow[] }>(
    "query($userId: UUID!, $role: String!) { roleAssignments(where: { userId: { eq: $userId }, role: { eq: $role } }, limit: 1) { role status version } }",
    { userId, role },
  );
  if (roleAssignments[0] || !customRoleIdOf(role)) return roleAssignments[0] ?? null;
  const rows = await listAll<AssignmentRow>("roleAssignments", "role status version", {
    where: "{ userId: { eq: $userId } }", orderBy: "[{ role: ASC }]", variableDefinitions: "$userId: UUID!", variables: { userId },
  });
  return rows.find((row) => customRoleAssignment(row.role) === role) ?? null;
}

async function loadAllApprovalRows(): Promise<ApprovalRow[]> {
  return listAll<ApprovalRow>("userRoleApprovals", APPROVAL_FIELDS, { orderBy: "[{ requestedAt: DESC }]" });
}

async function loadApprovalRow(id: string): Promise<ApprovalRow | null> {
  const result = await dbRead<{ userRoleApproval: ApprovalRow | null }>(
    `query($id: UUID!) { userRoleApproval(id: $id) { ${APPROVAL_FIELDS} } }`,
    { id },
  );
  return result.userRoleApproval ?? null;
}

async function approvalViews(rows: ApprovalRow[]): Promise<RoleApprovalView[]> {
  if (rows.length === 0) return [];
  const accountIds = [...new Set(rows.flatMap((row) => [row.userId, row.requestedById]))];
  const [accounts, customRoles] = await Promise.all([
    dbRead<{ userAccounts: Array<{ id: string; displayName: string }> }>(
      "query($ids: [UUID!]!) { userAccounts(where: { id: { in: $ids } }) { id displayName } }",
      { ids: accountIds },
    ),
    loadCustomRoles(),
  ]);
  const accountsById = new Map(accounts.userAccounts.map((account) => [account.id, account]));
  return rows.map((row) => {
    const target = accountsById.get(row.userId);
    const requester = accountsById.get(row.requestedById);
    return {
      id: row.id,
      userId: row.userId,
      userName: target?.displayName ?? "Account",
      role: row.role,
      roleName: customRoleLabel(row.role, customRoles),
      action: row.action === "remove" ? "remove" : "assign",
      status: row.status === "approved" || row.status === "rejected" ? row.status : "pending",
      source: row.source === "workflow" ? "workflow" : "manual",
      baseStatus: row.baseStatus ?? null,
      baseRoleVersion: row.baseRoleVersion ?? null,
      requestedById: row.requestedById,
      requestedByName: requester?.displayName ?? "Staff account",
      requestedAt: row.requestedAt,
      decidedById: row.decidedById ?? null,
      decidedAt: row.decidedAt ?? null,
    };
  });
}

async function approvalView(id: string): Promise<RoleApprovalView> {
  const row = await loadApprovalRow(id);
  if (!row) throw notFound("Role approval");
  return (await approvalViews([row]))[0];
}

/** Pending and decided manual role requests plus the custom roles and capabilities the account UI needs. */
export async function getRoleApprovalBoard(actor: Actor): Promise<RoleApprovalBoard> {
  const superAdmin = isSuperAdmin(actor);
  const canRequest = canRequestRoleChanges(actor);
  const canViewAccounts = hasModuleAction(actor.identity, "accounts", "view");
  if (!superAdmin && !holdsRoleAssignRequest(actor) && !canViewAccounts) {
    throw new ApiError(403, "forbidden", "You do not have permission to view role-change requests.");
  }
  const [rows, customRoleRows] = await Promise.all([loadAllApprovalRows(), loadCustomRoles()]);
  const approvals = await approvalViews(rows);
  const customRoles: CustomRoleChoice[] = customRoleRows.map((row) => ({
    id: row.id,
    role: `custom:${row.id}`,
    name: row.name,
    status: row.status === "active" ? "active" : "deactivated",
    manageable: canManageCustomRole(actor, row),
  }));
  return { approvals, customRoles, canRequest, isSuperAdmin: superAdmin };
}

function assertKeepsActiveSuperAdmin(accounts: Account[], accountId: string, nextRoleIds: readonly string[]): void {
  const current = accounts.find((account) => account.id === accountId);
  if (!current || !isActiveSuperAdmin(current)) return;
  if (nextRoleIds.includes("super_admin")) return;
  if (!accounts.some((account) => account.id !== accountId && isActiveSuperAdmin(account))) {
    throw conflict("last_super_admin", LAST_SUPER_ADMIN_ERROR);
  }
}

function assertTargetEditable(actor: Actor, account: Account): void {
  if (account.roleIds.includes("super_admin") && !isSuperAdmin(actor)) throw new ApiError(403, "forbidden", PROTECTED_ACCOUNT_ERROR);
  if (actor.userId === account.id && !isSuperAdmin(actor)) throw new ApiError(403, "forbidden", OWN_ACCOUNT_ERROR);
}

type RoleSnapshot = { version: number; grants: readonly string[] };

export async function loadSystemSnapshot(role: DevRole, actor: Actor): Promise<RoleSnapshot> {
  if (role === "super_admin") return { version: 0, grants: [] };
  const result = await dbRead<{ systemRoleAccesses: Array<{ grants: unknown; version: number }> }>(
    "query($role: String!) { systemRoleAccesses(where: { role: { eq: $role } }, limit: 1) { grants version } }",
    { role },
  );
  const row = result.systemRoleAccesses[0];
  const identity = { ...actor.identity, roleAccess: row ? { [role]: stringList(row.grants) } : {} };
  return { version: row?.version ?? 0, grants: getRoleGrantIds(identity, role).slice().sort() };
}

type ResolvedRole = { role: string; snapshot: RoleSnapshot };

function roleDefinitionGuard(alias: string, role: string, version: number): TransactionFields {
  const id = customRoleIdOf(role);
  if (role === "super_admin") return { variableDefinitions: "", fields: "", variables: {} };
  if (id || version > 0) {
    return {
      variableDefinitions: `$${alias}Role: ${id ? "UUID" : "String"}!, $${alias}Version: Int!`,
      fields: `${alias}: ${id ? "customRole" : "systemRoleAccess"}_updateMany(where: { ${id ? "id" : "role"}: { eq: $${alias}Role }, version: { eq: $${alias}Version } }, data: { version: $${alias}Version }) @check(expr: "this == 1", message: "STALE_ROLE_ASSIGNMENT")`,
      variables: { [`${alias}Role`]: id ?? role, [`${alias}Version`]: version },
    };
  }
  return {
    variableDefinitions: `$${alias}Role: String!`,
    fields: `${alias}: systemRoleAccesses(where: { role: { eq: $${alias}Role } }, limit: 1) @check(expr: "this.size() == 0", message: "STALE_ROLE_ASSIGNMENT") { id }`,
    variables: { [`${alias}Role`]: role },
  };
}

function targetStatusCheck(account: Account, requester?: Actor, workflow?: Workflow): TransactionFields {
  const protection = requester && !isSuperAdmin(requester) ? ', roleAssignments_on_user: { exist: { role: { eq: "super_admin" }, status: { eq: "active" } }, count: { eq: 0 } }' : "";
  const member = workflow && "memberId" in workflow ? workflow : undefined;
  const staff = workflow && "staffId" in workflow ? workflow : undefined;
  const link = member ? ', member: { id: { eq: $workflowMember }, designation: { eq: $workflowDesignation }, status: { ne: "deleted" } }' : staff ? ', staffId: { eq: $workflowStaff }' : "";
  const creator = workflow && requester && !member ? ', createdById: { eq: $workflowCreator }' : "";
  return {
    variableDefinitions: "$targetId: UUID!, $targetStatus: String!" + (member ? ", $workflowMember: UUID!, $workflowDesignation: String!" : staff ? ", $workflowStaff: UUID!" : "") + (creator ? ", $workflowCreator: UUID!" : ""),
    fields: `targetStatus: userAccount_updateMany(where: { id: { eq: $targetId }, status: { eq: $targetStatus }${protection}${link}${creator} }, data: { status: $targetStatus }) @check(expr: "this == 1", message: "STALE_ROLE_ASSIGNMENT")`,
    variables: { targetId: account.id, targetStatus: account.status, ...(member ? { workflowMember: member.memberId, workflowDesignation: member.designation } : staff ? { workflowStaff: staff.staffId } : {}), ...(creator ? { workflowCreator: requester?.userId } : {}) },
  };
}

export function activeApproverCheck(actor: Actor): TransactionFields {
  return {
    variableDefinitions: "$approverId: UUID!",
    fields: [superAdminLock,
      'activeApprover: userAccount_updateMany(where: { id: { eq: $approverId }, status: { eq: "active" }, roleAssignments_on_user: { exist: { role: { eq: "super_admin" }, status: { eq: "active" } } } }, data: { status: "active" }) @check(expr: "this == 1", message: "APPROVER_INELIGIBLE")',
    ].join("\n"),
    variables: { approverId: actor.userId },
  };
}

function guardedAssignment(approver: TransactionFields, assignment: TransactionFields, role: string, version: number, checks: TransactionFields[], keepsSuper: boolean, writes: TransactionFields[]): TransactionFields {
  const definition = roleDefinitionGuard("roleDefinition", role, version);
  const otherSuper = remainingSuperAdmin.replace('where: {', 'where: { userId: { ne: $targetId },');
  const queryChecks = [...checks.map((check) => check.fields), ...(version === 0 ? [definition.fields] : []), ...(keepsSuper ? [otherSuper] : [])].filter(Boolean);
  return {
    variableDefinitions: [approver, assignment, definition, ...checks, ...writes].map((part) => part.variableDefinitions).filter(Boolean).join(", "),
    fields: [approver.fields, queryChecks.length > 0 && `query @redact { ${queryChecks.join("\n")} }`, version !== 0 && definition.fields, ...writes.map((write) => write.fields), assignment.fields].filter(Boolean).join("\n"),
    variables: Object.assign({}, ...[approver, assignment, definition, ...checks, ...writes].map((part) => part.variables)),
  };
}

async function resolveRoleForChange(
  actor: Actor,
  roleInput: string,
  action: RoleChangeAction,
): Promise<ResolvedRole> {
  const role = normalizeRoleInput(roleInput);
  const customId = customRoleIdOf(role);
  if (customId) {
    const customRole = await loadCustomRole(customId);
    if (!customRole) throw invalid("Choose a valid system or custom role.");
    if (action === "assign" && customRole.status !== "active") {
      throw conflict("role_inactive", "This custom role is deactivated and cannot be assigned.");
    }
    assertCanDelegateAccess(actor, normalizeCustomGrants(customRole));
    return { role, snapshot: { version: customRole.version, grants: normalizeCustomGrants(customRole).sort() } };
  }
  const snapshot = await loadSystemSnapshot(role as DevRole, actor);
  assertCanAssignSystemRole(actor, role as DevRole, snapshot.grants);
  return { role, snapshot };
}

async function pendingApprovalExists(userId: string, role: string): Promise<boolean> {
  const rows = await listAll<ApprovalRow>("userRoleApprovals", APPROVAL_FIELDS, {
    where: '{ userId: { eq: $userId }, status: { eq: "pending" } }',
    orderBy: "[{ requestedAt: DESC }]",
    variableDefinitions: "$userId: String!",
    variables: { userId },
  });
  return rows.some((row) => customRoleAssignment(row.role) === role || row.role === role);
}

/**
 * Manual account role assignment or removal.
 * An active Super Administrator applies it immediately. Any other holder of organization.roles.assign.request
 * stores a persistent pending UserRoleApproval row instead; the account keeps its current roles until approved.
 */
export async function changeAccountRole(
  actor: Actor,
  accountId: string,
  roleInput: string,
  action: RoleChangeAction,
): Promise<AccountRoleChangeResult> {
  const superAdmin = isSuperAdmin(actor);
  if (!superAdmin && !holdsRoleAssignRequest(actor)) {
    throw new ApiError(403, "forbidden", "You do not have permission to request account role changes.");
  }
  const account = await loadAccount(accountId);
  if (!account) throw notFound("Account");
  assertTargetEditable(actor, account);
  const { role, snapshot } = await resolveRoleForChange(actor, roleInput, action);
  const existing = await loadAssignment(accountId, role);
  const existingStatus = existing?.status ?? null;
  if (action === "assign") {
    if (existingStatus === "active" || account.roleIds.includes(role)) {
      throw conflict("role_assigned", "This role is already assigned.");
    }
  } else if (existingStatus !== "active" || !account.roleIds.includes(role)) {
    throw conflict("role_not_assigned", "This role is not assigned.");
  }
  if (action === "remove" && role === "super_admin") {
    const accounts = await loadAccounts();
    assertKeepsActiveSuperAdmin(accounts, accountId, account.roleIds.filter((item) => item !== role));
  }
  if (superAdmin) {
    const assignment = guardedAssignment(activeApproverCheck(actor), roleAssignmentFields("assignment", {
      userId: accountId,
      role,
      baseAssignment: existing,
      status: action === "assign" ? "active" : "inactive",
    }), role, snapshot.version, [], action === "remove" && role === "super_admin" && isActiveSuperAdmin(account), [targetStatusCheck(account)]);
    try {
      await transact(actor, {
        ...assignment,
        markers: SUPER_ADMIN_MARKERS,
        audit: [
          action === "assign"
            ? { action: AUDIT_ACTIONS.ACCOUNT_ROLE_ASSIGNED, entityType: "account", entityId: accountId, details: { module: "organization", newValue: role } }
            : { action: AUDIT_ACTIONS.ACCOUNT_ROLE_REVOKED, entityType: "account", entityId: accountId, details: { module: "organization", previousValue: role } },
        ],
      });
    } catch (error) {
      if (uniqueViolation(error)) throw staleRole();
      throw error;
    }
    const nextAccount: Account = {
      ...account,
      roleIds: action === "assign" ? [...account.roleIds, role] : account.roleIds.filter((item) => item !== role),
    };
    return { account: nextAccount, pendingApproval: false, approval: null };
  }

  if (await pendingApprovalExists(accountId, role)) {
    throw conflict("pending_request_exists", "A change to this role is already waiting for Super Administrator approval.");
  }
  const baseRoleVersion = snapshot.version;
  const approval = roleApprovalInsertFields("approval", {
    userId: accountId,
    role,
    action,
    source: "manual",
    baseAssignment: existing,
    baseRoleVersion,
    baseRoleGrants: snapshot.grants,
    requestedById: actor.userId,
  });
  await transact(actor, {
    variableDefinitions: approval.variableDefinitions,
    fields: approval.fields,
    variables: approval.variables,
    audit: [
      {
        action: AUDIT_ACTIONS.ACCOUNT_ROLE_CHANGE_REQUESTED,
        entityType: "account",
        entityId: accountId,
        details: {
          module: "organization",
          approvalId: approval.id,
          role,
          action,
          source: "manual",
          ...(baseRoleVersion !== null ? { baseRoleVersion } : {}),
        },
      },
    ],
  });
  return { account, pendingApproval: true, approval: await approvalView(approval.id) };
}

type AuthorityRole = { id: string; role: string; grants: unknown; version: number };
type AuthorityCustomRole = { id: string; grants: unknown; status: string; version: number };
type AuthorityAccount = UserRow & { firebaseUid: string | null; memberId: string | null };

/** Read the permission inputs used by the policy, and bind those same inputs to the decision transaction. */
export async function loadApprovalRequester(id: string): Promise<{ requester: Actor; authority: TransactionFields } | null> {
  const { userAccount, systemRoleAccesses } = await dbRead<{
    userAccount: AuthorityAccount | null;
    systemRoleAccesses: AuthorityRole[];
  }>(`query($id: UUID!) {
    userAccount(id: $id) {
      id firebaseUid email displayName status portal memberId
      member { id branchId }
      staff { id status department { id } }
      roleAssignments_on_user(where: { status: { eq: "active" } }) { role status }
    }
    systemRoleAccesses { id role grants version }
  }`, { id });
  if (!userAccount?.firebaseUid || userAccount.status !== "active") return null;
  const assignments = userAccount.roleAssignments_on_user;
  const roles = assignments.map(({ role }) => role);
  const customIds = [...new Set(roles.map(customRoleIdOf).filter((roleId): roleId is string => roleId !== null))];
  const [customRoles, accreditations] = await Promise.all([
    customIds.length ? listAll<AuthorityCustomRole>("customRoles", "id grants status version", {
      where: "{ id: { in: $ids } }", variableDefinitions: "$ids: [UUID!]!", variables: { ids: customIds },
    }) : [],
    userAccount.memberId ? listAll<Parameters<typeof latestAccreditation>[0][number]>("accreditations", "adminStatus endDate effectiveDate", {
      where: "{ memberId: { eq: $member } }", variableDefinitions: "$member: UUID!", variables: { member: userAccount.memberId },
    }) : [],
  ]);
  const requester: Actor = {
    userId: id, portal: userAccount.portal, accountStatus: userAccount.status,
    identity: toIdentity(userAccount, assignments, systemRoleAccesses, customRoles.map((role) => ({ ...role, grants: stringList(role.grants) }))),
    currentAccreditation: latestAccreditation(accreditations),
  };
  if (requester.currentAccreditation?.ambiguous || sellerLoginEnded(requester)) return null;

  const systemRoles = roles.filter((role) => role !== "super_admin" && SYSTEM_ROLES.includes(role as DevRole));
  const saved = systemRoleAccesses.filter((role) => systemRoles.includes(role.role));
  const matches = (count: number) => `@check(expr: "this.size() == ${count}", message: "REQUESTER_INELIGIBLE")`;
  const definitions = ["$requesterId: UUID!", "$requesterUid: String!", "$requesterRoles: [String!]!"];
  const variables: Record<string, unknown> = { requesterId: id, requesterUid: userAccount.firebaseUid, requesterRoles: roles };
  const bind = (name: string, type: string, value: unknown) => {
    definitions.push(`$${name}: ${type}!`);
    variables[name] = value;
    return `$${name}`;
  };
  const memberFilter = userAccount.memberId ? `eq: ${bind("requesterMember", "UUID", userAccount.memberId)}` : "isNull: true";
  const exactGrants = (name: string, grants: unknown) => grants == null ? "isNull: true" : `eq: ${bind(name, "Any", grants)}`;
  const systemFilters = saved.map((row, i) => `{ id: { eq: ${bind(`systemId${i}`, "UUID", row.id)} }, role: { eq: ${bind(`systemRole${i}`, "String", row.role)} }, version: { eq: ${bind(`systemVersion${i}`, "Int", row.version)} }, grants: { ${exactGrants(`systemGrants${i}`, row.grants)} } }`);
  const customFilters = customRoles.map((row, i) => `{ id: { eq: ${bind(`customId${i}`, "UUID", row.id)} }, status: { eq: ${bind(`customStatus${i}`, "String", row.status)} }, version: { eq: ${bind(`customVersion${i}`, "Int", row.version)} }, grants: { ${exactGrants(`customGrants${i}`, row.grants)} } }`);
  const systemRoleSet = systemRoles.length ? bind("requesterSystemRoles", "[String!]", systemRoles) : undefined;
  const customRoleSet = customIds.length ? bind("requesterCustomIds", "[UUID!]", customIds) : undefined;
  const authority: TransactionFields = {
    variableDefinitions: definitions.join(", "),
    fields: [
      `requester: userAccounts(where: { _and: [
        { id: { eq: $requesterId }, status: { eq: "active" }, firebaseUid: { eq: $requesterUid }, memberId: { ${memberFilter} } },
        { roleAssignments_on_user: { exist: { status: { eq: "active" }, role: { in: $requesterRoles } }, count: { eq: ${roles.length} } } },
        { roleAssignments_on_user: { exist: { status: { eq: "active" } }, count: { eq: ${roles.length} } } }
      ] }, limit: 1) ${matches(1)} { id }`,
      ...(systemRoleSet ? [
        `requesterSystem: systemRoleAccesses(where: { role: { in: ${systemRoleSet} } }, limit: ${systemRoles.length}) ${matches(saved.length)} { id }`,
        ...(saved.length ? [`expectedSystem: systemRoleAccesses(where: { _or: [${systemFilters.join(", ")}] }, limit: ${saved.length}) ${matches(saved.length)} { id }`] : []),
      ] : []),
      ...(customRoleSet ? [
        `requesterCustom: customRoles(where: { id: { in: ${customRoleSet} } }, limit: ${customIds.length}) ${matches(customRoles.length)} { id }`,
        ...(customRoles.length ? [`expectedCustom: customRoles(where: { _or: [${customFilters.join(", ")}] }, limit: ${customRoles.length}) ${matches(customRoles.length)} { id }`] : []),
      ] : []),
    ].join("\n"),
    variables,
  };
  return { requester, authority };
}

async function verifyWorkflow(row: ApprovalRow, requester: Actor, action: RoleChangeAction, role: string): Promise<boolean> {
  const workflow = row.workflow as Partial<Workflow> | null;
  if (!workflow || typeof workflow !== "object") return false;
  const identity = requester.identity;
  const has = (moduleId: Parameters<typeof hasModuleAction>[1], mode: Parameters<typeof hasModuleAction>[2]) => hasModuleAction(identity, moduleId, mode);
  if (workflow.kind === "account-create" || workflow.kind === "staff-create") {
    if (action !== "assign") return false;
    const { userAccount: target } = await dbRead<{ userAccount: { createdById: string | null; staffId: string | null } | null }>(
      "query($id: UUID!) { userAccount(id: $id) { createdById staffId } }", { id: row.userId },
    );
    if (target?.createdById !== requester.userId) return false;
    if (workflow.kind === "account-create") return has("accounts", "create");
    return Boolean("staffId" in workflow && workflow.staffId && target.staffId === workflow.staffId && has("accounts", "view") && has("staff", "create") && hasOperationPermission(identity, "organization.staff.manage"));
  }
  if (workflow.kind !== "member-create" && workflow.kind !== "member-transfer" && workflow.kind !== "seller-entry" && workflow.kind !== "registration") return false;
  if (!workflow.memberId || !workflow.designation || !["SVD", "SSM", "SM", "OST"].includes(workflow.designation)) return false;
  if (!["svd", "ssm", "sm", "ost"].includes(role)) return false;
  if (action === "assign" ? role !== workflow.designation.toLowerCase() : role !== workflow.previousRole || role === workflow.designation.toLowerCase()) return false;
  const { userAccount: target } = await dbRead<{ userAccount: { member: { id: string; designation: string; parentId: string | null; status: string } | null } | null }>(
    "query($id: UUID!) { userAccount(id: $id) { member { id designation parentId status } } }", { id: row.userId },
  );
  const member = target?.member;
  if (!member || member.status === "deleted" || member.id !== workflow.memberId || member.designation !== workflow.designation) return false;
  const networkChange = workflow.kind === "member-create" || workflow.kind === "member-transfer";
  if (networkChange) {
    if (!has("accounts", "edit") || !has("sales-network", "edit") || !has("sales-network-members", workflow.kind === "member-create" ? "create" : "edit")) return false;
    if (workflow.kind === "member-create" && (action !== "assign" || role === "ost")) return false;
  } else {
    if (!("accreditationId" in workflow) || !workflow.accreditationId) return false;
    const { accreditation } = await dbRead<{ accreditation: { memberId: string; adminStatus: string } | null }>(
      "query($id: UUID!) { accreditation(id: $id) { memberId adminStatus } }", { id: workflow.accreditationId },
    );
    if (accreditation?.memberId !== member.id) return false;
    if (accreditation.adminStatus !== "active") {
      throw conflict("accreditation_not_approved", "Approve the seller's accreditation before approving this role change.");
    }
    if (workflow.kind === "registration") {
      if (action !== "assign" || role !== "ost" || !canDecideRegistrations(identity)) return false;
      const { registrationApplications } = await dbRead<{ registrationApplications: Array<{ id: string }> }>(
        'query($member: UUID!, $account: UUID!) { registrationApplications(where: { memberId: { eq: $member }, accountId: { eq: $account }, status: { eq: "approved" } }, limit: 1) { id } }',
        { member: member.id, account: row.userId },
      );
      return registrationApplications.length === 1;
    }
    if (!has("sales-network", "view") || !has("sales-network-members", "create") || !hasOperationPermission(identity, "sales-network.create")) return false;
  }
  if (hasOperationPermission(identity, "sales-network.oversight")) return true;
  const visible = getVisibleMemberIds(identity, { members: await loadMembers() });
  return networkChange && workflow.kind === "member-transfer" ? visible.has(member.id) : !member.parentId || visible.has(member.parentId);
}

/** Approve or reject a pending role request. Only an active Super Administrator may decide. */
export async function decideRoleApproval(actor: Actor, id: string, decision: "approve" | "reject"): Promise<RoleApprovalView> {
  if (!isSuperAdmin(actor)) {
    throw new ApiError(403, "forbidden", "Only an active Super Administrator can decide role-change approvals.");
  }
  if (decision !== "approve" && decision !== "reject") {
    throw new ApiError(422, "validation_failed", "Choose approve or reject.");
  }
  const row = await loadApprovalRow(id);
  if (!row) throw notFound("Role approval");
  if (row.status !== "pending") throw conflict("already_decided", "This request was already decided.");
  const now = nowIso();
  const source: RoleApprovalSource = row.source === "workflow" ? "workflow" : "manual";
  const markers = {
    ...SUPER_ADMIN_MARKERS,
    ALREADY_DECIDED: conflict("already_decided", "This request was already decided."),
    ACCREDITATION_NOT_APPROVED: conflict("accreditation_not_approved", "Approve the seller's accreditation before approving this role change."),
  };
  const approver = activeApproverCheck(actor);

  if (decision === "reject") {
    await transact(actor, {
      variableDefinitions: `$id: UUID!, $decider: String!, $now: Timestamp!, ${approver.variableDefinitions}`,
      fields: [approver.fields,
        'approval: userRoleApproval_updateMany(where: { id: { eq: $id }, status: { eq: "pending" } }, data: { status: "rejected", decidedById: $decider, decidedAt: $now }) @check(expr: "this == 1", message: "ALREADY_DECIDED")'].join("\n"),
      variables: { id, decider: actor.userId, now, ...approver.variables },
      audit: [
        {
          action: AUDIT_ACTIONS.ACCOUNT_ROLE_CHANGE_REJECTED,
          entityType: "account",
          entityId: row.userId,
          details: { module: "organization", approvalId: id, role: row.role, action: row.action, source, requestedById: row.requestedById },
        },
      ],
      markers,
    });
    return approvalView(id);
  }

  const loadedRequester = await loadApprovalRequester(row.requestedById);
  if (!loadedRequester) throw markers.REQUESTER_INELIGIBLE;
  const { requester, authority } = loadedRequester;
  if (source === "manual" && !canRequestRoleChanges(requester)) {
    throw conflict("requester_ineligible", "The requester no longer has authority to request role changes. Reject this request and ask for a fresh request.");
  }
  const account = await loadAccount(row.userId);
  if (!account) throw conflict("invalid_request", "The account no longer exists. Reject this request.");
  try {
    assertTargetEditable(requester, account);
  } catch {
    throw conflict("requester_ineligible", "The requester no longer has authority over this account. Reject this request and ask for a fresh request.");
  }

  if (row.action !== "assign" && row.action !== "remove" || row.source !== source) {
    throw conflict("invalid_request", "The request is not valid. Reject it and ask for a fresh request.");
  }
  const action = row.action;
  const role = normalizeRoleInput(row.role);
  if (source === "workflow" && !await verifyWorkflow(row, requester, action, role)) throw markers.REQUESTER_INELIGIBLE;
  const customId = customRoleIdOf(role);
  let snapshot: RoleSnapshot;
  if (customId) {
    const customRole = await loadCustomRole(customId);
    if (!customRole || (action === "assign" && customRole.status !== "active")) throw staleRole();
    snapshot = { version: customRole.version, grants: normalizeCustomGrants(customRole).sort() };
  } else {
    snapshot = await loadSystemSnapshot(role as DevRole, requester);
  }
  if (row.baseRoleVersion !== snapshot.version || JSON.stringify(row.baseRoleGrants) !== JSON.stringify(snapshot.grants)) throw staleRole();
  const kind = (row.workflow as Partial<Workflow> | null)?.kind;
  // Accreditation can provision the designation's normal access, not additional saved grants.
  const accreditationDefault = source === "workflow" && (kind === "seller-entry" || kind === "registration") &&
    snapshot.grants.every((grant) => getRoleGrantIds({ ...requester.identity, roleAccess: {} }, role as DevRole).includes(grant));
  if (!accreditationDefault) {
    try {
      if (customId) assertCanDelegateAccess(requester, snapshot.grants);
      else assertCanAssignSystemRole(requester, role as DevRole, snapshot.grants);
    } catch (error) {
      if (error instanceof ApiError) throw markers.REQUESTER_INELIGIBLE;
      throw error;
    }
  }

  const existing = await loadAssignment(row.userId, role);
  const currentStatus = existing?.status ?? null;
  if (currentStatus !== row.baseStatus || (existing?.version ?? 0) !== row.baseAssignmentVersion) {
    throw conflict("stale_role_assignment", "The account's role assignment changed after this request was submitted. Reject it and ask for a fresh request.");
  }
  if (action === "assign" && currentStatus === "active") {
    throw conflict("stale_role_assignment", "This role is already assigned. Reject this request and ask for a fresh request.");
  }
  if (action === "remove" && currentStatus !== "active") {
    throw conflict("stale_role_assignment", "This role is no longer assigned. Reject this request and ask for a fresh request.");
  }
  if (action === "remove" && role === "super_admin") {
    const accounts = await loadAccounts();
    assertKeepsActiveSuperAdmin(accounts, row.userId, account.roleIds.filter((item) => item !== role));
  }

  const workflow = source === "workflow" ? row.workflow as Workflow : undefined;
  const accreditationCheck: TransactionFields[] = workflow && "accreditationId" in workflow ? [{
    variableDefinitions: "$originAccreditation: UUID!",
    fields: 'originAccreditation: accreditation_updateMany(where: { id: { eq: $originAccreditation }, memberId: { eq: $workflowMember }, adminStatus: { eq: "active" } }, data: { adminStatus: "active" }) @check(expr: "this == 1", message: "ACCREDITATION_NOT_APPROVED")',
    variables: { originAccreditation: workflow.accreditationId },
  }] : [];
  const assignment = guardedAssignment(approver, roleAssignmentFields("assignment", {
    userId: row.userId,
    role,
    baseAssignment: existing,
    status: action === "assign" ? "active" : "inactive",
  }), role, snapshot.version, [authority], action === "remove" && role === "super_admin" && isActiveSuperAdmin(account), [...accreditationCheck, {
    variableDefinitions: "$approvalId: UUID!, $decider: String!, $now: Timestamp!",
    fields: 'approval: userRoleApproval_updateMany(where: { id: { eq: $approvalId }, status: { eq: "pending" } }, data: { status: "approved", decidedById: $decider, decidedAt: $now }) @check(expr: "this == 1", message: "ALREADY_DECIDED")',
    variables: { approvalId: id, decider: actor.userId, now },
  }, targetStatusCheck(account, requester, workflow)]);
  try {
    await transact(actor, {
      ...assignment,
      audit: [
        action === "assign"
          ? { action: AUDIT_ACTIONS.ACCOUNT_ROLE_ASSIGNED, entityType: "account", entityId: row.userId, details: { module: "organization", newValue: role, approvalId: id, source, requestedById: row.requestedById } }
          : { action: AUDIT_ACTIONS.ACCOUNT_ROLE_REVOKED, entityType: "account", entityId: row.userId, details: { module: "organization", previousValue: role, approvalId: id, source, requestedById: row.requestedById } },
        {
          action: AUDIT_ACTIONS.ACCOUNT_ROLE_CHANGE_APPROVED,
          entityType: "account",
          entityId: row.userId,
          details: { module: "organization", approvalId: id, role, action, source, requestedById: row.requestedById },
        },
      ],
      markers,
    });
  } catch (error) {
    if (uniqueViolation(error)) {
      throw conflict("stale_role_assignment", "The account's role assignment changed while this request was being approved. Ask for a fresh request.");
    }
    throw error;
  }
  return approvalView(id);
}

export { approvalViews as roleApprovalViews };
