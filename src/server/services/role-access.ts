import "server-only";
import { ApiError } from "@/server/api/errors";
import { AUDIT_ACTIONS } from "@/modules/audit/types";
import { activeRoles } from "@/modules/identity/active-roles";
import {
  ACCESS_MANAGEMENT_OPERATIONS,
  ALL_OPERATIONS,
  crudGrant,
  customRoleIdOf,
  DELEGABLE_MODULES,
  getDefaultRoleGrantIds,
  hasModuleAction,
  hasOperationPermission,
  MODULE_ACTIONS,
  normalizeAccessGrants,
  RECORD_SCOPE_OPERATIONS,
  RULE_REQUIRED_OPERATIONS,
  SPECIAL_PERMISSION_GROUPS,
  SUPER_ADMIN_ONLY_OPERATIONS,
  SYSTEM_ROLES,
  type AdminOperation,
} from "@/modules/identity/permissions";
import type { DevIdentity, DevRole } from "@/modules/identity/types";
import type { Actor } from "@/server/auth/actor";
import { activeApproverCheck, loadApprovalRequester, SUPER_ADMIN_MARKERS, type TransactionFields } from "@/server/services/role-approval";
import { assertCanDelegateAccess, isSuperAdmin } from "@/server/auth/guards";
import { dbRead, listAll, uniqueViolation } from "@/server/db";
import { conflict, newId, notFound, nowIso, transact } from "@/server/services/common";

const ROLE_LABELS: Record<DevRole, string> = {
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

export type RoleAccessRequestView = {
  id: string;
  targetType: "system";
  targetId: string;
  label: string;
  proposedGrants: string[];
  currentGrants: string[];
  baseVersion: number;
  status: "pending" | "approved" | "rejected";
  requestedById: string;
  requestedByName: string;
  requestedAt: string;
  decidedById: string | null;
  decidedAt: string | null;
};

export type BuiltInRoleAccess = {
  role: DevRole;
  label: string;
  /** The Super Administrator role is shown locked and is never stored. */
  locked: boolean;
  /** The signed-in editor may open and save this grid. */
  editable: boolean;
  saved: boolean;
  version: number;
  grants: string[];
  defaults: string[];
  pendingApproval?: boolean;
  pendingRequest?: { id: string; status: "pending" } | null;
};

export type BuiltInRoleAccessList = {
  roles: BuiltInRoleAccess[];
  specials: typeof SPECIAL_PERMISSION_GROUPS;
  ruleRequired: readonly AdminOperation[];
  requests: RoleAccessRequestView[];
};

type RoleAccessRow = { id: string; role: string; grants: unknown; version: number };
type RequestRow = {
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
type HolderRow = {
  id: string;
  roleAssignments_on_user: Array<{ role: string; status: string }>;
};

type CustomRoleHolder = { id: string; grants: unknown; status: string };

function grantStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function sameGrants(a: readonly string[], b: readonly string[]): boolean {
  const left = [...new Set(a)].sort();
  const right = [...new Set(b)].sort();
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

async function savedRows(): Promise<RoleAccessRow[]> {
  const result = await dbRead<{ systemRoleAccesses: RoleAccessRow[] }>(
    `query { systemRoleAccesses { id role grants version } }`,
  );
  return result.systemRoleAccesses;
}

function savedMap(rows: RoleAccessRow[]): Map<DevRole, RoleAccessRow> {
  const map = new Map<DevRole, RoleAccessRow>();
  for (const row of rows) {
    if (SYSTEM_ROLES.includes(row.role as DevRole)) map.set(row.role as DevRole, row);
  }
  return map;
}

async function currentSystemGrants(role: DevRole): Promise<{ grants: string[]; version: number; row: RoleAccessRow | undefined }> {
  const row = savedMap(await savedRows()).get(role);
  return {
    grants: normalizeAccessGrants(row ? grantStrings(row.grants) : getDefaultRoleGrantIds(role)),
    version: row?.version ?? 0,
    row,
  };
}

export function canManageRoleAccess(actor: Actor): boolean {
  return isSuperAdmin(actor)
    || hasOperationPermission(actor.identity, "organization.roles.access.manage")
    || hasOperationPermission(actor.identity, "organization.roles.scope.manage");
}

/** Only a Super Administrator may edit the locked Super Administrator and Administrator roles; delegated editors edit other roles. */
export function canEditBuiltInRole(actor: Actor, role: DevRole): boolean {
  if (role === "super_admin") return false;
  if (isSuperAdmin(actor)) return true;
  if (role === "admin") return false;
  if (!canManageRoleAccess(actor)) return false;
  return !activeRoles(actor.identity).includes(role);
}

export async function listBuiltInRoleAccess(actor: Actor): Promise<BuiltInRoleAccessList> {
  if (!canManageRoleAccess(actor) && !hasModuleAction(actor.identity, "roles", "view")) {
    throw new ApiError(403, "forbidden", "You do not have permission to view roles.");
  }
  const rows = savedMap(await savedRows());
  const requests = await listRequests();
  return {
    roles: SYSTEM_ROLES.map((role) => {
      const row = rows.get(role);
      // The locked Super Administrator always shows every box and permission.
      const grants = role === "super_admin"
        ? [
            ...DELEGABLE_MODULES.flatMap((moduleId) => MODULE_ACTIONS.map((action) => crudGrant(moduleId, action))),
            ...[...ALL_OPERATIONS].map((operation) => `op:${operation}`),
          ]
        : normalizeAccessGrants(row ? grantStrings(row.grants) : getDefaultRoleGrantIds(role));
      const pendingRequest = requests.find((item) => item.targetType === "system" && item.targetId === role && item.status === "pending");
      return {
        role,
        label: ROLE_LABELS[role],
        locked: role === "super_admin",
        editable: canEditBuiltInRole(actor, role),
        saved: row !== undefined,
        version: row?.version ?? 0,
        grants,
        defaults: [...getDefaultRoleGrantIds(role)],
        pendingRequest: pendingRequest ? { id: pendingRequest.id, status: "pending" as const } : null,
      };
    }),
    specials: SPECIAL_PERMISSION_GROUPS,
    ruleRequired: RULE_REQUIRED_OPERATIONS,
    requests,
  };
}

/** Whether a rule-required approval would have no active holder outside the locked Super Administrator role. */
export function ruleRequiredWithoutHolder(identities: readonly DevIdentity[], operation: AdminOperation): boolean {
  return !identities.some((identity) => !identity.roles.includes("super_admin") && hasOperationPermission(identity, operation));
}

function activeIdentity(
  row: HolderRow,
  roleAccess: Partial<Record<DevRole, readonly string[]>>,
  customRolesById: ReadonlyMap<string, CustomRoleHolder>,
): DevIdentity {
  const roleAssignments = row.roleAssignments_on_user
    .filter((assignment) => assignment.status === "active" && SYSTEM_ROLES.includes(assignment.role as DevRole))
    .map((assignment) => ({ role: assignment.role as DevRole, status: "active" as const }));
  const customRoles = row.roleAssignments_on_user
    .filter((assignment) => assignment.status === "active")
    .map((assignment) => customRoleIdOf(assignment.role))
    .filter((id): id is string => id !== null)
    .map((id) => customRolesById.get(id))
    .filter((role): role is CustomRoleHolder => role !== undefined)
    .map((role) => ({ id: role.id, status: role.status, grants: grantStrings(role.grants) }));
  return {
    id: row.id,
    displayName: "",
    roles: roleAssignments.map((assignment) => assignment.role),
    roleAssignments,
    memberId: null,
    branchId: null,
    status: "active",
    staffId: null,
    roleAccess,
    customRoles,
  };
}

async function missingRuleRequiredHolders(
  role: DevRole,
  nextGrants: readonly string[],
): Promise<{ missing: AdminOperation[]; version: { id: string; version: number } | null }> {
  const result = await dbRead<{
    userAccounts: HolderRow[];
    systemRoleAccesses: RoleAccessRow[];
    customRoles: CustomRoleHolder[];
    roleAccessVersions: Array<{ id: string; version: number }>;
  }>(
    `query { userAccounts(where: { status: { eq: "active" } }) {
      id
      roleAssignments_on_user { role status }
    }
    systemRoleAccesses { id role grants version }
    customRoles { id grants status }
    roleAccessVersions(limit: 1) { id version } }`,
  );
  const access: Partial<Record<DevRole, readonly string[]>> = {};
  for (const row of result.systemRoleAccesses) {
    if (SYSTEM_ROLES.includes(row.role as DevRole)) access[row.role as DevRole] = grantStrings(row.grants);
  }
  access[role] = nextGrants;
  const customRolesById = new Map(result.customRoles.map((row) => [row.id, row]));
  const identities = result.userAccounts.map((row) => activeIdentity(row, access, customRolesById));
  return {
    missing: RULE_REQUIRED_OPERATIONS.filter((operation) => ruleRequiredWithoutHolder(identities, operation)),
    version: result.roleAccessVersions[0] ?? null,
  };
}

function validateManagementBoundary(grants: readonly string[]): void {
  for (const grantId of grants) {
    if (!grantId.startsWith("op:")) continue;
    if (SUPER_ADMIN_ONLY_OPERATIONS.has(grantId.slice(3) as AdminOperation)) {
      throw new ApiError(403, "forbidden", `"${grantId.slice(3)}" stays Super Administrator-only.`);
    }
  }
}

type ProposalTarget = { role: DevRole };

/** A delegated editor may propose only what their own permissions and record scope cover, never their own role or management authority. */
function validateDelegatedChange(actor: Actor, previous: readonly string[], proposed: readonly string[], target: ProposalTarget): void {
  if (target.role === "admin" && !isSuperAdmin(actor)) {
    throw new ApiError(403, "forbidden", "Only a Super Administrator can change the Administrator role.");
  }
  if (activeRoles(actor.identity).includes(target.role)) {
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
  assertCanDelegateAccess(actor, added);
}

async function systemApplyTransaction(
  actor: Actor,
  role: DevRole,
  grants: string[],
  row: RoleAccessRow | undefined,
  globalVersion: { id: string; version: number } | null,
  now: string,
  options?: { requestId: string; authority: TransactionFields },
) {
  const currentVersion = row?.version ?? 0;
  const nextVersion = currentVersion + 1;
  const data = { grants, version: nextVersion, updatedById: actor.userId, updatedAt: now };
  const approver = activeApproverCheck(actor);
  const definitions = ["$now: Timestamp!", approver.variableDefinitions];
  const fields = [approver.fields];
  const variables: Record<string, unknown> = { now, ...approver.variables };
  if (options) {
    definitions.push(options.authority.variableDefinitions);
    fields.push(`query @redact { ${options.authority.fields} }`);
    Object.assign(variables, options.authority.variables);
  }
  if (globalVersion) {
    definitions.push("$globalId: UUID!", "$globalVersion: Int!");
    fields.push('globalBump: roleAccessVersion_updateMany(where: { id: { eq: $globalId }, version: { eq: $globalVersion } }, data: { version_update: { inc: 1 }, updatedAt: $now }) @check(expr: "this == 1", message: "STALE_ROLE_ACCESS")');
    variables.globalId = globalVersion.id;
    variables.globalVersion = globalVersion.version;
  } else {
    definitions.push("$global: RoleAccessVersion_Data!");
    fields.push("globalInsert: roleAccessVersion_insert(data: $global)");
    variables.global = { id: newId(), key: "role-access", version: 1, updatedAt: now };
  }
  if (row) {
    definitions.push("$id: UUID!", "$roleVersion: Int!", "$d: SystemRoleAccess_Data!");
    fields.push("access: systemRoleAccess_updateMany(where: { id: { eq: $id }, version: { eq: $roleVersion } }, data: $d) @check(expr: \"this == 1\", message: \"STALE_ROLE_ACCESS\")");
    variables.id = row.id;
    variables.roleVersion = row.version;
    variables.d = data;
  } else {
    definitions.push("$d: SystemRoleAccess_Data!");
    fields.push("access: systemRoleAccess_insert(data: $d)");
    variables.d = { id: newId(), role, ...data };
  }
  if (options) {
    definitions.push("$requestId: UUID!", "$decider: String!", "$decidedAt: Timestamp!");
    fields.push('requestApproved: roleAccessRequest_updateMany(where: { id: { eq: $requestId }, status: { eq: "pending" } }, data: { status: "approved", decidedById: $decider, decidedAt: $decidedAt }) @check(expr: "this == 1", message: "ALREADY_DECIDED")');
    variables.requestId = options.requestId;
    variables.decider = actor.userId;
    variables.decidedAt = now;
  }
  return { definitions: definitions.join(", "), fields: fields.join("\n"), variables };
}

async function saveDirect(actor: Actor, role: DevRole, grants: string[], confirmNoHolder = false): Promise<BuiltInRoleAccess> {
  const current = await currentSystemGrants(role);
  const previousGrants = current.grants;
  const { missing, version: globalVersion } = await missingRuleRequiredHolders(role, grants);
  if (missing.length > 0 && !confirmNoHolder) {
    throw new ApiError(409, "rule_required_holder", `This change leaves no active holder for: ${missing.join(", ")}. Confirm the warning to save it anyway.`, { operations: missing.join(",") });
  }
  const now = nowIso();
  const tx = await systemApplyTransaction(actor, role, grants, current.row, globalVersion, now);
  try {
    await transact(actor, {
      variableDefinitions: tx.definitions,
      fields: tx.fields,
      variables: tx.variables,
      audit: [{ action: AUDIT_ACTIONS.ROLE_UPDATED, entityType: "system-role", entityId: role, details: { module: "organization", previousValue: previousGrants.join(","), newValue: grants.join(","), ...(missing.length > 0 ? { warningConfirmed: missing.join(",") } : {}) } }],
      markers: {
        ...SUPER_ADMIN_MARKERS,
        STALE_ROLE_ACCESS: conflict("stale_role_access", "This role access changed by someone else. Reload and try again."),
        ALREADY_DECIDED: conflict("already_decided", "This request was already decided."),
      },
    });
  } catch (error) {
    if (uniqueViolation(error)) throw conflict("stale_role_access", "This role access changed by someone else. Reload and try again.");
    throw error;
  }
  return {
    role,
    label: ROLE_LABELS[role],
    locked: false,
    editable: canEditBuiltInRole(actor, role),
    saved: true,
    version: current.version + 1,
    grants,
    defaults: [...getDefaultRoleGrantIds(role)],
  };
}

async function queueSystemRequest(actor: Actor, role: DevRole, grants: string[], current: { grants: string[]; version: number }, confirmNoHolder = false): Promise<BuiltInRoleAccess> {
  validateDelegatedChange(actor, current.grants, grants, { role });
  const { missing } = await missingRuleRequiredHolders(role, grants);
  if (missing.length > 0 && !confirmNoHolder) {
    throw new ApiError(409, "rule_required_holder", `This change leaves no active holder for: ${missing.join(", ")}. Confirm the warning to submit it anyway.`, { operations: missing.join(",") });
  }
  const pending = (await listRequests()).some((item) => item.targetType === "system" && item.targetId === role && item.status === "pending");
  if (pending) throw conflict("pending_request_exists", "This role already has an access change waiting for approval.");
  const id = newId();
  await transact(actor, {
    variableDefinitions: "$d: RoleAccessRequest_Data!",
    fields: "request: roleAccessRequest_insert(data: $d)",
    variables: { d: { id, targetType: "system", targetId: role, proposedGrants: grants, currentGrants: current.grants, baseVersion: current.version, status: "pending", requestedById: actor.userId } },
    audit: [{ action: AUDIT_ACTIONS.ROLE_ACCESS_REQUESTED, entityType: "system-role", entityId: role, details: { module: "organization", previousValue: current.grants.join(","), newValue: grants.join(","), requestId: id, ...(missing.length > 0 ? { warningConfirmed: missing.join(",") } : {}) } }],
  });
  return {
    role,
    label: ROLE_LABELS[role],
    locked: false,
    editable: canEditBuiltInRole(actor, role),
    saved: current.version > 0,
    version: current.version,
    grants: current.grants,
    defaults: [...getDefaultRoleGrantIds(role)],
    pendingApproval: true,
  };
}

export async function saveBuiltInRoleAccess(
  actor: Actor,
  role: DevRole,
  input: { grants: string[]; version: number; confirmNoHolder?: boolean },
): Promise<BuiltInRoleAccess> {
  if (!SYSTEM_ROLES.includes(role)) throw new ApiError(404, "not_found", "Built-in role not found.");
  if (!Array.isArray(input.grants)) throw new ApiError(422, "validation_failed", "The role grants are missing.");
  if (role === "super_admin") throw new ApiError(403, "forbidden", "The Super Administrator role is locked.");
  const grants = normalizeAccessGrants(input.grants);
  validateManagementBoundary(grants);
  const current = await currentSystemGrants(role);
  if (input.version !== current.version) {
    throw conflict("stale_role_access", "This role was changed by someone else. Reload and try again.");
  }
  if (isSuperAdmin(actor)) {
    if (sameGrants(grants, current.grants)) {
      return { role, label: ROLE_LABELS[role], locked: false, editable: true, saved: current.row !== undefined, version: current.version, grants, defaults: [...getDefaultRoleGrantIds(role)] };
    }
    return saveDirect(actor, role, grants, input.confirmNoHolder);
  }
  if (!canManageRoleAccess(actor)) throw new ApiError(403, "forbidden", "You do not have permission to manage role access.");
  if (!canEditBuiltInRole(actor, role)) throw new ApiError(403, "forbidden", "You cannot change this role.");
  if (sameGrants(grants, current.grants)) {
    return { role, label: ROLE_LABELS[role], locked: false, editable: canEditBuiltInRole(actor, role), saved: current.row !== undefined, version: current.version, grants, defaults: [...getDefaultRoleGrantIds(role)] };
  }
  return queueSystemRequest(actor, role, grants, current, input.confirmNoHolder);
}

async function listRequests(): Promise<RoleAccessRequestView[]> {
  const rows = await listAll<RequestRow>(
    "roleAccessRequests",
    "id targetType targetId proposedGrants currentGrants baseVersion status requestedById requestedAt decidedById decidedAt",
    { where: '{ targetType: { eq: "system" } }', orderBy: "[{ requestedAt: DESC }]" },
  );
  const requesterIds = [...new Set(rows.map((row) => row.requestedById))];
  const requesterNames = new Map<string, string>();
  if (requesterIds.length > 0) {
    const accounts = await dbRead<{ userAccounts: Array<{ id: string; displayName: string }> }>(
      "query($ids: [UUID!]!) { userAccounts(where: { id: { in: $ids } }) { id displayName } }",
      { ids: requesterIds },
    );
    for (const account of accounts.userAccounts) requesterNames.set(account.id, account.displayName);
  }
  return rows.map((row) => ({
    id: row.id,
    targetType: "system" as const,
    targetId: row.targetId,
    label: ROLE_LABELS[row.targetId as DevRole] ?? row.targetId,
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

async function loadRequest(id: string): Promise<RequestRow | null> {
  const result = await dbRead<{ roleAccessRequest: RequestRow | null }>(
    `query($id: UUID!) { roleAccessRequest(id: $id) { id targetType targetId proposedGrants currentGrants baseVersion status requestedById requestedAt decidedById decidedAt } }`,
    { id },
  );
  return result.roleAccessRequest ?? null;
}

export async function decideRoleAccessRequest(actor: Actor, id: string, decision: "approve" | "reject"): Promise<RoleAccessRequestView> {
  if (!isSuperAdmin(actor)) throw new ApiError(403, "forbidden", "Only an active Super Administrator can decide role-access requests.");
  if (decision !== "approve" && decision !== "reject") throw new ApiError(422, "validation_failed", "Choose approve or reject.");
  const request = await loadRequest(id);
  if (!request) throw notFound("Role-access request");
  if (request.status !== "pending") throw conflict("already_decided", "This request was already decided.");
  if (request.targetType !== "system") throw notFound("Role-access request");
  const proposed = normalizeAccessGrants(grantStrings(request.proposedGrants));
  const snapshot = normalizeAccessGrants(grantStrings(request.currentGrants));
  const now = nowIso();
  if (decision === "reject") {
    const approver = activeApproverCheck(actor);
    await transact(actor, {
      variableDefinitions: `$id: UUID!, $decider: String!, $now: Timestamp!, ${approver.variableDefinitions}`,
      fields: `${approver.fields}\nrequest: roleAccessRequest_updateMany(where: { id: { eq: $id }, status: { eq: "pending" } }, data: { status: "rejected", decidedById: $decider, decidedAt: $now }) @check(expr: "this == 1", message: "ALREADY_DECIDED")`,
      variables: { id, decider: actor.userId, now, ...approver.variables },
      audit: [{ action: AUDIT_ACTIONS.ROLE_ACCESS_REJECTED, entityType: "system-role", entityId: request.targetId, details: { module: "organization", requestId: id } }],
      markers: { ...SUPER_ADMIN_MARKERS, ALREADY_DECIDED: conflict("already_decided", "This request was already decided.") },
    });
    return { ...(await listRequests()).find((item) => item.id === id)! };
  }

  const loadedRequester = await loadApprovalRequester(request.requestedById);
  if (!loadedRequester) throw SUPER_ADMIN_MARKERS.REQUESTER_INELIGIBLE;
  const { requester, authority } = loadedRequester;
  {
    const role = request.targetId as DevRole;
    if (!SYSTEM_ROLES.includes(role) || role === "super_admin") throw conflict("invalid_request", "This role can no longer be changed.");
    const current = await currentSystemGrants(role);
    if (current.version !== request.baseVersion || !sameGrants(current.grants, snapshot)) {
      throw conflict("stale_role_access", "The role changed after this request was submitted. Reject it and ask for a fresh proposal.");
    }
    try {
      validateDelegatedChange(requester, current.grants, proposed, { role });
    } catch (error) {
      if (error instanceof ApiError) throw conflict("requester_ineligible", "The requester no longer has authority for this change. Reject it and ask for a fresh proposal.");
      throw error;
    }
    const global = await dbRead<{ roleAccessVersions: Array<{ id: string; version: number }> }>("query { roleAccessVersions(limit: 1) { id version } }");
    const tx = await systemApplyTransaction(actor, role, proposed, current.row, global.roleAccessVersions[0] ?? null, now, {
      requestId: id, authority,
    });
    try {
      await transact(actor, {
        variableDefinitions: tx.definitions,
        fields: tx.fields,
        variables: tx.variables,
        audit: [{
          action: AUDIT_ACTIONS.ROLE_UPDATED,
          entityType: "system-role",
          entityId: role,
          details: { module: "organization", previousValue: snapshot.join(","), newValue: proposed.join(","), requestId: id },
        }, {
          action: AUDIT_ACTIONS.ROLE_ACCESS_APPROVED,
          entityType: "system-role",
          entityId: role,
          details: { module: "organization", previousValue: snapshot.join(","), newValue: proposed.join(","), requestId: id },
        }],
        markers: {
          ...SUPER_ADMIN_MARKERS,
          STALE_ROLE_ACCESS: conflict("stale_role_access", "The role changed while this request was being approved. Ask for a fresh proposal."),
          ALREADY_DECIDED: conflict("already_decided", "This request was already decided."),
        },
      });
    } catch (error) {
      if (uniqueViolation(error)) throw conflict("stale_role_access", "The role changed while this request was being approved. Ask for a fresh proposal.");
      throw error;
    }
  }
  return { ...(await listRequests()).find((item) => item.id === id)! };
}
