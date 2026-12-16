import "server-only";
import { ApiError } from "@/server/api/errors";
import { AUDIT_ACTIONS } from "@/modules/audit/types";
import {
  ACCESS_MANAGEMENT_OPERATIONS,
  customRoleIdOf,
  hasModuleAction,
  hasOperationPermission,
  normalizeAccessGrants,
  RECORD_SCOPE_OPERATIONS,
  RULE_REQUIRED_OPERATIONS,
  SUPER_ADMIN_ONLY_OPERATIONS,
  SYSTEM_ROLES,
  type AdminOperation,
} from "@/modules/identity/permissions";
import type { CustomRoleAccess, DevIdentity, DevRole } from "@/modules/identity/types";
import type {
  CustomRole,
  CustomRoleCatalog,
  CustomRoleRequestView,
} from "@/data/contracts/custom-role";
import type { Actor } from "@/server/auth/actor";
import { activeApproverCheck, loadApprovalRequester, SUPER_ADMIN_MARKERS, superAdminLock } from "@/server/services/role-approval";
import {
  assertCanDelegateAccess,
  isSuperAdmin,
} from "@/server/auth/guards";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { dbRead, listAll, uniqueViolation } from "@/server/db";
import { canManageRoleAccess, ruleRequiredWithoutHolder } from "@/server/services/role-access";
import { conflict, invalid, newId, notFound, nowIso, transact } from "@/server/services/common";
import { manilaDateOf } from "@/shared/lib/dates";

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const normalizeStatus = (value: string | undefined): "active" | "deactivated" => (value === "deactivated" ? "deactivated" : "active");
const grantStrings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

function sameGrants(a: readonly string[], b: readonly string[]): boolean {
  const left = [...new Set(a)].sort();
  const right = [...new Set(b)].sort();
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function validateManagementBoundary(grants: readonly string[]): void {
  for (const grantId of grants) {
    if (!grantId.startsWith("op:")) continue;
    if (SUPER_ADMIN_ONLY_OPERATIONS.has(grantId.slice(3) as AdminOperation)) {
      throw new ApiError(403, "forbidden", `"${grantId.slice(3)}" stays Super Administrator-only.`);
    }
  }
}

// ---------------------------------------------------------------- rows and views
type CustomRoleRow = { id: string; name: string; grants: unknown; status: string; version: number; createdAt: string };
type AssignmentRow = { userId: string; role: string; status: string };
type RoleRequestRow = {
  id: string;
  targetType: string;
  targetId: string;
  proposedGrants: unknown;
  currentGrants: unknown;
  baseVersion: number;
  status: string;
  requestedById: string;
  requestedAt: string;
  decidedById: string | null;
  decidedAt: string | null;
};
type ActiveHolderRow = { id: string; roleAssignments_on_user: Array<{ role: string; status: string }> };
type AccessRow = { role: string; grants: unknown };

const CUSTOM_ROLE_FIELDS = "id name grants status version createdAt";
const ROLE_REQUEST_FIELDS = "id targetType targetId proposedGrants currentGrants baseVersion status requestedById requestedAt decidedById decidedAt";
async function loadCustomRoleRows(): Promise<CustomRoleRow[]> {
  const rows = await listAll<CustomRoleRow>("customRoles", CUSTOM_ROLE_FIELDS);
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

async function loadCustomRoleRow(id: string): Promise<CustomRoleRow | null> {
  const result = await dbRead<{ customRole: CustomRoleRow | null }>(`query($id: UUID!) { customRole(id: $id) { ${CUSTOM_ROLE_FIELDS} } }`, { id });
  return result.customRole ?? null;
}

async function loadCustomAssignmentRows(): Promise<AssignmentRow[]> {
  return listAll<AssignmentRow>("roleAssignments", "userId role status", {
    where: '{ role: { pattern: { like: "custom:%" } }, status: { eq: "active" } }',
    orderBy: "[{ userId: ASC }, { role: ASC }]",
  });
}

async function loadUserAssignments(userId: string): Promise<AssignmentRow[]> {
  const result = await dbRead<{ roleAssignments: AssignmentRow[] }>(
    "query($id: UUID!) { roleAssignments(where: { userId: { eq: $id } }) { userId role status } }",
    { id: userId },
  );
  return result.roleAssignments;
}

function activeCustomRoleIdsFor(rows: readonly AssignmentRow[], userId: string): Set<string> {
  const ids = new Set<string>();
  for (const row of rows) {
    if (row.userId !== userId || row.status !== "active") continue;
    const id = customRoleIdOf(row.role);
    if (id) ids.add(id);
  }
  return ids;
}

async function loadCustomRequestRows(): Promise<RoleRequestRow[]> {
  return listAll<RoleRequestRow>("roleAccessRequests", ROLE_REQUEST_FIELDS, {
    where: '{ targetType: { eq: "custom" } }',
    orderBy: "[{ requestedAt: DESC }]",
  });
}

async function loadCustomRequestRow(id: string): Promise<RoleRequestRow | null> {
  const result = await dbRead<{ roleAccessRequest: RoleRequestRow | null }>(
    `query($id: UUID!) { roleAccessRequest(id: $id) { ${ROLE_REQUEST_FIELDS} } }`,
    { id },
  );
  return result.roleAccessRequest ?? null;
}

async function displayNames(ids: readonly string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  const names = new Map<string, string>();
  if (unique.length === 0) return names;
  const result = await dbRead<{ userAccounts: Array<{ id: string; displayName: string; email: string }> }>(
    "query($ids: [UUID!]!) { userAccounts(where: { id: { in: $ids } }) { id displayName email } }",
    { ids: unique },
  );
  for (const account of result.userAccounts) names.set(account.id, account.displayName || account.email);
  return names;
}

async function mapCustomRequests(rows: readonly RoleRequestRow[], roleNames: ReadonlyMap<string, string>): Promise<CustomRoleRequestView[]> {
  const requesterNames = await displayNames(rows.map((row) => row.requestedById));
  return rows.map((row) => ({
    id: row.id,
    targetType: "custom" as const,
    targetId: row.targetId,
    label: roleNames.get(row.targetId) ?? "Custom role",
    proposedGrants: normalizeAccessGrants(grantStrings(row.proposedGrants)),
    currentGrants: normalizeAccessGrants(grantStrings(row.currentGrants)),
    baseVersion: row.baseVersion,
    status: row.status === "approved" || row.status === "rejected" ? row.status : "pending",
    requestedById: row.requestedById,
    requestedByName: requesterNames.get(row.requestedById) ?? "Staff account",
    requestedAt: row.requestedAt,
    decidedById: row.decidedById ?? null,
    decidedAt: row.decidedAt ?? null,
  }));
}

function customRoleView(
  actor: Actor,
  row: CustomRoleRow,
  context: {
    activeAssignmentsByRole: ReadonlyMap<string, readonly string[]>;
    pendingByRole: ReadonlyMap<string, string>;
    assignedToActor: ReadonlySet<string>;
  },
): CustomRole {
  const assignedAccountIds = context.activeAssignmentsByRole.get(row.id) ?? [];
  const pendingId = context.pendingByRole.get(row.id);
  return {
    id: row.id,
    name: row.name,
    grants: normalizeAccessGrants(grantStrings(row.grants)),
    status: normalizeStatus(row.status),
    version: row.version,
    createdAt: manilaDateOf(row.createdAt),
    pendingRequest: pendingId ? { id: pendingId, status: "pending" } : null,
    assignedCount: assignedAccountIds.length,
    editable: isSuperAdmin(actor) || (canManageRoleAccess(actor) && !context.assignedToActor.has(row.id)),
  };
}

function assignmentContext(actor: Actor, rows: readonly AssignmentRow[], pendingRequests: readonly RoleRequestRow[]) {
  const activeAssignmentsByRole = new Map<string, string[]>();
  for (const row of rows) {
    if (row.status !== "active") continue;
    const id = customRoleIdOf(row.role);
    if (!id) continue;
    const list = activeAssignmentsByRole.get(id) ?? [];
    list.push(row.userId);
    activeAssignmentsByRole.set(id, list);
  }
  const pendingByRole = new Map<string, string>();
  for (const request of pendingRequests) {
    if (request.targetType === "custom" && request.status === "pending") pendingByRole.set(request.targetId, request.id);
  }
  return {
    activeAssignmentsByRole,
    pendingByRole,
    assignedToActor: activeCustomRoleIdsFor(rows, actor.userId),
  };
}

// ---------------------------------------------------------------- reads
export async function listCustomRoles(actor: Actor): Promise<CustomRoleCatalog> {
  const canViewRoles = canManageRoleAccess(actor) || hasModuleAction(actor.identity, "roles", "view");
  const canViewAccounts = hasModuleAction(actor.identity, "accounts", "view");
  if (!canViewRoles && !canViewAccounts) throw new ApiError(403, "forbidden", "You do not have permission to view roles.");
  const [rows, assignmentRows, requestRows] = await Promise.all([
    loadCustomRoleRows(),
    loadCustomAssignmentRows(),
    canViewRoles ? loadCustomRequestRows() : Promise.resolve([]),
  ]);
  const roleNames = new Map(rows.map((row) => [row.id, row.name]));
  const context = assignmentContext(actor, assignmentRows, requestRows);
  const roles = rows.map((row) => customRoleView(actor, row, context));
  const requests = canViewRoles ? await mapCustomRequests(requestRows, roleNames) : [];
  return { roles, requests };
}

// ---------------------------------------------------------------- delegated edit checks
async function validateDelegatedCustomChange(
  actor: Actor,
  previous: readonly string[],
  proposed: readonly string[],
  roleId: string,
): Promise<void> {
  if (activeCustomRoleIdsFor(await loadUserAssignments(actor.userId), actor.userId).has(roleId)) {
    throw new ApiError(403, "forbidden", "You cannot change a role you are assigned to.");
  }
  const canAccess = hasOperationPermission(actor.identity, "organization.roles.access.manage");
  const canScope = hasOperationPermission(actor.identity, "organization.roles.scope.manage");
  if (!canAccess && !canScope) throw new ApiError(403, "forbidden", "You cannot manage role access.");
  const added = proposed.filter((grantId) => !previous.includes(grantId));
  const removed = previous.filter((grantId) => !proposed.includes(grantId));
  for (const grantId of [...added, ...removed]) {
    if (grantId.startsWith("op:") && ACCESS_MANAGEMENT_OPERATIONS.has(grantId.slice(3) as AdminOperation)) {
      throw new ApiError(403, "forbidden", "Only a Super Administrator can change role-access management permissions.");
    }
    const isScope = grantId.startsWith("op:") && RECORD_SCOPE_OPERATIONS.has(grantId.slice(3) as AdminOperation);
    if (isScope && !canScope) throw new ApiError(403, "forbidden", "You do not have permission to change record scope.");
    if (!isScope && !canAccess) throw new ApiError(403, "forbidden", "You do not have permission to change role permissions.");
  }
  validateManagementBoundary(proposed);
  assertCanDelegateAccess(actor, added);
}

// ---------------------------------------------------------------- rule-required holder check
async function missingRuleRequiredHolders(next: { id: string; grants: readonly string[]; status: "active" | "deactivated" }): Promise<AdminOperation[]> {
  const result = await dbRead<{
    userAccounts: ActiveHolderRow[];
    systemRoleAccesses: AccessRow[];
    customRoles: Array<{ id: string; grants: unknown; status: string }>;
    roleAssignments: AssignmentRow[];
  }>(`query {
    userAccounts(where: { status: { eq: "active" } }) { id roleAssignments_on_user { role status } }
    systemRoleAccesses { role grants }
    customRoles { id grants status }
    roleAssignments { userId role status }
  }`);
  const systemAccess: Partial<Record<DevRole, readonly string[]>> = {};
  for (const row of result.systemRoleAccesses) {
    if (SYSTEM_ROLES.includes(row.role as DevRole)) systemAccess[row.role as DevRole] = grantStrings(row.grants);
  }
  const customById = new Map(result.customRoles.map((role) => [role.id, { id: role.id, status: role.status, grants: grantStrings(role.grants) }]));
  customById.set(next.id, { id: next.id, status: next.status, grants: [...next.grants] });
  const activeCustomByUser = new Map<string, CustomRoleAccess[]>();
  for (const assignment of result.roleAssignments) {
    if (assignment.status !== "active") continue;
    const id = customRoleIdOf(assignment.role);
    if (!id) continue;
    const role = customById.get(id);
    if (!role || role.status !== "active") continue;
    const list = activeCustomByUser.get(assignment.userId) ?? [];
    list.push({ id, status: role.status, grants: role.grants });
    activeCustomByUser.set(assignment.userId, list);
  }
  const identities: DevIdentity[] = result.userAccounts.map((row) => {
    const roleAssignments = row.roleAssignments_on_user
      .filter((assignment) => assignment.status === "active" && SYSTEM_ROLES.includes(assignment.role as DevRole))
      .map((assignment) => ({ role: assignment.role as DevRole, status: "active" as const }));
    return {
      id: row.id,
      displayName: "",
      roles: roleAssignments.map((assignment) => assignment.role),
      roleAssignments,
      memberId: null,
      branchId: null,
      status: "active",
      staffId: null,
      roleAccess: systemAccess,
      customRoles: activeCustomByUser.get(row.id) ?? [],
    };
  });
  return RULE_REQUIRED_OPERATIONS.filter((operation) => ruleRequiredWithoutHolder(identities, operation));
}

function throwMissingHolders(missing: readonly AdminOperation[], confirmNoHolder: boolean | undefined, submitting: boolean): void {
  if (missing.length === 0 || confirmNoHolder) return;
  throw new ApiError(
    409,
    "rule_required_holder",
    `This change leaves no active holder for: ${missing.join(", ")}. Confirm the warning to ${submitting ? "submit" : "save"} it anyway.`,
    { operations: missing.join(",") },
  );
}

// ---------------------------------------------------------------- catalog CRUD
export async function createCustomRole(
  actor: Actor,
  input: { name: string; grants: string[]; status?: "active" | "deactivated" },
): Promise<CustomRole> {
  if (!isSuperAdmin(actor)) throw new ApiError(403, "forbidden", "Only a Super Administrator can create roles.");
  requireOperation(actor, "organization.roles.manage");
  requireModuleAction(actor, "roles", "create");
  const name = text(input.name);
  if (!name) throw invalid("Role name is required.", { name: "Role name is required." });
  if (name.length > 120) throw invalid("Role name is too long.", { name: "Use 120 characters or fewer." });
  if (!Array.isArray(input.grants)) throw invalid("The role grants are missing.", { grants: "Select at least one permission." });
  const grants = normalizeAccessGrants(input.grants);
  if (grants.length === 0) throw invalid("Select at least one permission.", { grants: "Select at least one permission." });
  validateManagementBoundary(grants);
  assertCanDelegateAccess(actor, grants);
  const roles = await loadCustomRoleRows();
  if (roles.some((role) => role.name.toLowerCase() === name.toLowerCase())) {
    throw conflict("role_exists", "A role with this name already exists.");
  }
  const id = newId();
  const status = normalizeStatus(input.status);
  try {
    await transact(actor, {
      variableDefinitions: "$d: CustomRole_Data!",
      fields: "role: customRole_insert(data: $d)",
      variables: { d: { id, name, grants, status, version: 1, createdById: actor.userId, updatedById: actor.userId } },
      audit: [{ action: AUDIT_ACTIONS.ROLE_CREATED, entityType: "custom-role", entityId: id, details: { module: "organization", newValue: `${name} [${grants.join(",")}]` } }],
    });
  } catch (error) {
    if (uniqueViolation(error)) throw conflict("role_exists", "A role with this name already exists.");
    throw error;
  }
  return {
    id,
    name,
    grants,
    status,
    version: 1,
    createdAt: manilaDateOf(nowIso()),
    pendingRequest: null,
    assignedCount: 0,
    editable: true,
  };
}

export async function updateCustomRole(
  actor: Actor,
  id: string,
  input: { name?: string; grants?: string[]; status?: "active" | "deactivated"; version: number; confirmNoHolder?: boolean },
): Promise<CustomRole> {
  if (!isSuperAdmin(actor) && !canManageRoleAccess(actor)) {
    throw new ApiError(403, "forbidden", "You do not have permission to manage role access.");
  }
  const row = await loadCustomRoleRow(id);
  if (!row) throw notFound("Role");
  const currentGrants = normalizeAccessGrants(grantStrings(row.grants));
  const currentStatus = normalizeStatus(row.status);
  if (input.version !== row.version) throw conflict("stale_role_access", "This role was changed by someone else. Reload and try again.");

  let nextName = row.name;
  if (input.name !== undefined) {
    const name = text(input.name);
    if (!name) throw invalid("Role name is required.", { name: "Role name is required." });
    if (name.length > 120) throw invalid("Role name is too long.", { name: "Use 120 characters or fewer." });
    nextName = name;
  }
  const nextGrants = input.grants === undefined ? currentGrants : normalizeAccessGrants(input.grants);
  if (input.grants !== undefined && nextGrants.length === 0) throw invalid("Select at least one permission.", { grants: "Select at least one permission." });
  const nextStatus = input.status === undefined ? currentStatus : normalizeStatus(input.status);
  const nameChanged = nextName !== row.name;
  const grantsChanged = !sameGrants(currentGrants, nextGrants);
  const statusChanged = nextStatus !== currentStatus;

  if (!isSuperAdmin(actor)) {
    if (statusChanged) throw new ApiError(403, "forbidden", "Only a Super Administrator can activate or deactivate a role.");
    if (nameChanged && grantsChanged) throw conflict("save_role_separately", "Save role details separately from permission changes.");
    if (nameChanged) throw new ApiError(403, "forbidden", "Only a Super Administrator can rename a role.");
    if (!grantsChanged) {
      const [assignments, requests] = await Promise.all([loadCustomAssignmentRows(), loadCustomRequestRows()]);
      return customRoleView(actor, row, assignmentContext(actor, assignments, requests));
    }
    validateManagementBoundary(nextGrants);
    await validateDelegatedCustomChange(actor, currentGrants, nextGrants, id);
    const missing = await missingRuleRequiredHolders({ id, grants: nextGrants, status: currentStatus });
    throwMissingHolders(missing, input.confirmNoHolder, true);
    const pending = (await loadCustomRequestRows()).some((request) => request.targetType === "custom" && request.targetId === id && request.status === "pending");
    if (pending) throw conflict("pending_request_exists", "This role already has an access change waiting for approval.");
    const requestId = newId();
    await transact(actor, {
      variableDefinitions: "$d: RoleAccessRequest_Data!",
      fields: "request: roleAccessRequest_insert(data: $d)",
      variables: {
        d: {
          id: requestId,
          targetType: "custom",
          targetId: id,
          proposedGrants: nextGrants,
          currentGrants,
          baseVersion: row.version,
          status: "pending",
          requestedById: actor.userId,
        },
      },
      audit: [{
        action: AUDIT_ACTIONS.ROLE_ACCESS_REQUESTED,
        entityType: "custom-role",
        entityId: id,
        details: {
          module: "organization",
          previousValue: currentGrants.join(","),
          newValue: nextGrants.join(","),
          requestId,
          ...(missing.length > 0 ? { warningConfirmed: missing.join(",") } : {}),
        },
      }],
    });
    const [assignments, requests] = await Promise.all([loadCustomAssignmentRows(), loadCustomRequestRows()]);
    return { ...customRoleView(actor, row, assignmentContext(actor, assignments, requests)), pendingApproval: true };
  }

  if (!nameChanged && !grantsChanged && !statusChanged) {
    const [assignments, requests] = await Promise.all([loadCustomAssignmentRows(), loadCustomRequestRows()]);
    return customRoleView(actor, row, assignmentContext(actor, assignments, requests));
  }
  if (nextName.toLowerCase() !== row.name.toLowerCase()) {
    const roles = await loadCustomRoleRows();
    if (roles.some((role) => role.id !== id && role.name.toLowerCase() === nextName.toLowerCase())) {
      throw conflict("role_exists", "A role with this name already exists.");
    }
  }
  validateManagementBoundary(nextGrants);
  assertCanDelegateAccess(actor, nextGrants);
  const missing = grantsChanged || statusChanged
    ? await missingRuleRequiredHolders({ id, grants: nextGrants, status: nextStatus })
    : [];
  throwMissingHolders(missing, input.confirmNoHolder, false);
  const now = nowIso();
  const changes: string[] = [];
  if (nameChanged) changes.push(`name:${row.name}->${nextName}`);
  if (grantsChanged) changes.push(`grants:${currentGrants.join(",")}->${nextGrants.join(",")}`);
  if (statusChanged) changes.push(`status:${currentStatus}->${nextStatus}`);
  try {
    await transact(actor, {
      variableDefinitions: "$id: UUID!, $version: Int!, $d: CustomRole_Data!",
      fields: `${superAdminLock}\nrole: customRole_updateMany(where: { id: { eq: $id }, version: { eq: $version } }, data: $d) @check(expr: "this == 1", message: "STALE_CUSTOM_ROLE")`,
      variables: {
        id,
        version: row.version,
        d: { name: nextName, grants: nextGrants, status: nextStatus, version: row.version + 1, updatedById: actor.userId, updatedAt: now },
      },
      audit: [{
        action: AUDIT_ACTIONS.ROLE_UPDATED,
        entityType: "custom-role",
        entityId: id,
        details: {
          module: "organization",
          previousValue: changes.join(";"),
          newValue: nextGrants.join(","),
          ...(missing.length > 0 ? { warningConfirmed: missing.join(",") } : {}),
        },
      }],
      markers: { STALE_CUSTOM_ROLE: conflict("stale_role_access", "This role was changed by someone else. Reload and try again.") },
    });
  } catch (error) {
    if (uniqueViolation(error)) throw conflict("role_exists", "A role with this name already exists.");
    throw error;
  }
  const [assignments, requests] = await Promise.all([loadCustomAssignmentRows(), loadCustomRequestRows()]);
  const updatedRow: CustomRoleRow = { ...row, name: nextName, grants: nextGrants, status: nextStatus, version: row.version + 1 };
  return customRoleView(actor, updatedRow, assignmentContext(actor, assignments, requests));
}

/** Safe delete box: deactivates the role, keeps its history and assignments. */
export async function deleteCustomRole(actor: Actor, id: string): Promise<void> {
  if (!isSuperAdmin(actor)) throw new ApiError(403, "forbidden", "Only a Super Administrator can deactivate a role.");
  requireOperation(actor, "organization.roles.manage");
  requireModuleAction(actor, "roles", "delete");
  const row = await loadCustomRoleRow(id);
  if (!row) throw notFound("Role");
  if (normalizeStatus(row.status) === "deactivated") return;
  const now = nowIso();
  await transact(actor, {
    variableDefinitions: "$id: UUID!, $version: Int!, $d: CustomRole_Data!",
    fields: `${superAdminLock}\nrole: customRole_updateMany(where: { id: { eq: $id }, version: { eq: $version } }, data: $d) @check(expr: "this == 1", message: "STALE_CUSTOM_ROLE")`,
    variables: {
      id,
      version: row.version,
      d: { status: "deactivated", version: row.version + 1, updatedById: actor.userId, updatedAt: now },
    },
    audit: [{ action: AUDIT_ACTIONS.ROLE_DELETED, entityType: "custom-role", entityId: id, details: { module: "organization", previousValue: "active", newValue: "deactivated" } }],
    markers: { STALE_CUSTOM_ROLE: conflict("stale_role_access", "This role was changed by someone else. Reload and try again.") },
  });
}

// ---------------------------------------------------------------- delegated request decision
export async function decideCustomRoleRequest(actor: Actor, id: string, decision: "approve" | "reject"): Promise<CustomRoleRequestView> {
  if (!isSuperAdmin(actor)) throw new ApiError(403, "forbidden", "Only an active Super Administrator can decide role-access requests.");
  if (decision !== "approve" && decision !== "reject") throw invalid("Choose approve or reject.");
  const request = await loadCustomRequestRow(id);
  if (!request || request.targetType !== "custom") throw notFound("Role-access request");
  if (request.status !== "pending") throw conflict("already_decided", "This request was already decided.");
  const now = nowIso();
  const roleNames = new Map((await loadCustomRoleRows()).map((row) => [row.id, row.name]));
  const approver = activeApproverCheck(actor);
  if (decision === "reject") {
    await transact(actor, {
      variableDefinitions: `$id: UUID!, $decider: String!, $now: Timestamp!, ${approver.variableDefinitions}`,
      fields: `${approver.fields}\nrequest: roleAccessRequest_updateMany(where: { id: { eq: $id }, status: { eq: "pending" } }, data: { status: "rejected", decidedById: $decider, decidedAt: $now }) @check(expr: "this == 1", message: "ALREADY_DECIDED")`,
      variables: { id, decider: actor.userId, now, ...approver.variables },
      audit: [{ action: AUDIT_ACTIONS.ROLE_ACCESS_REJECTED, entityType: "custom-role", entityId: request.targetId, details: { module: "organization", requestId: id } }],
      markers: { ...SUPER_ADMIN_MARKERS, ALREADY_DECIDED: conflict("already_decided", "This request was already decided.") },
    });
    return (await mapCustomRequests([{ ...request, status: "rejected", decidedById: actor.userId, decidedAt: now }], roleNames))[0];
  }

  const loadedRequester = await loadApprovalRequester(request.requestedById);
  if (!loadedRequester) throw SUPER_ADMIN_MARKERS.REQUESTER_INELIGIBLE;
  const { requester, authority } = loadedRequester;
  const role = await loadCustomRoleRow(request.targetId);
  if (!role) throw conflict("invalid_request", "This role no longer exists.");
  if (normalizeStatus(role.status) !== "active") throw conflict("invalid_request", "This role can no longer be changed.");
  const proposed = normalizeAccessGrants(grantStrings(request.proposedGrants));
  const snapshot = normalizeAccessGrants(grantStrings(request.currentGrants));
  const current = normalizeAccessGrants(grantStrings(role.grants));
  if (role.version !== request.baseVersion || !sameGrants(current, snapshot)) {
    throw conflict("stale_role_access", "The role changed after this request was submitted. Reject it and ask for a fresh proposal.");
  }
  try {
    await validateDelegatedCustomChange(requester, current, proposed, role.id);
  } catch (error) {
    if (error instanceof ApiError) throw conflict("requester_ineligible", "The requester no longer has authority for this change. Reject it and ask for a fresh proposal.");
    throw error;
  }
  try {
    await transact(actor, {
      variableDefinitions: `$requestId: UUID!, $roleId: UUID!, $roleVersion: Int!, $d: CustomRole_Data!, $decider: String!, $now: Timestamp!, ${approver.variableDefinitions}, ${authority.variableDefinitions}`,
      fields: [
        approver.fields, `query @redact { ${authority.fields} }`,
        'request: roleAccessRequest_updateMany(where: { id: { eq: $requestId }, status: { eq: "pending" } }, data: { status: "approved", decidedById: $decider, decidedAt: $now }) @check(expr: "this == 1", message: "ALREADY_DECIDED")',
        'role: customRole_updateMany(where: { id: { eq: $roleId }, version: { eq: $roleVersion } }, data: $d) @check(expr: "this == 1", message: "STALE_CUSTOM_ROLE")',
      ].join("\n"),
      variables: {
        requestId: id,
        roleId: role.id,
        roleVersion: role.version,
        decider: actor.userId,
        now,
        ...approver.variables,
        ...authority.variables,
        d: { grants: proposed, version: role.version + 1, updatedById: actor.userId, updatedAt: now },
      },
      audit: [
        {
          action: AUDIT_ACTIONS.ROLE_UPDATED,
          entityType: "custom-role",
          entityId: role.id,
          details: { module: "organization", previousValue: snapshot.join(","), newValue: proposed.join(","), requestId: id },
        },
        {
          action: AUDIT_ACTIONS.ROLE_ACCESS_APPROVED,
          entityType: "custom-role",
          entityId: role.id,
          details: { module: "organization", previousValue: snapshot.join(","), newValue: proposed.join(","), requestId: id },
        },
      ],
      markers: {
        ...SUPER_ADMIN_MARKERS,
        STALE_CUSTOM_ROLE: conflict("stale_role_access", "The role changed while this request was being approved. Ask for a fresh proposal."),
        ALREADY_DECIDED: conflict("already_decided", "This request was already decided."),
      },
    });
  } catch (error) {
    if (uniqueViolation(error)) throw conflict("stale_role_access", "The role changed while this request was being approved. Ask for a fresh proposal.");
    throw error;
  }
  return (await mapCustomRequests([{ ...request, status: "approved", decidedById: actor.userId, decidedAt: now }], roleNames))[0];
}
