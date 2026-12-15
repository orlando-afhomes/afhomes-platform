import "server-only";
import { ApiError } from "@/server/api/errors";
import { AUDIT_ACTIONS } from "@/modules/audit/types";
import {
  BUILT_IN_OPERATIONS,
  crudGrant,
  DELEGABLE_MODULES,
  getDefaultRoleGrantIds,
  hasOperationPermission,
  MODULE_ACTIONS,
  normalizeAccessGrants,
  RULE_REQUIRED_OPERATIONS,
  SPECIAL_PERMISSION_GROUPS,
  SUPER_ADMIN_ONLY_OPERATIONS,
  SYSTEM_ROLES,
  type AdminOperation,
} from "@/modules/identity/permissions";
import type { DevIdentity, DevRole } from "@/modules/identity/types";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction } from "@/server/auth/authorize";
import { assertCanDelegateAccess, hasActiveRole, isSuperAdmin } from "@/server/auth/guards";
import { dbRead, uniqueViolation } from "@/server/db";
import { conflict, newId, nowIso, transact } from "@/server/services/common";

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
};

export type BuiltInRoleAccessList = {
  roles: BuiltInRoleAccess[];
  specials: typeof SPECIAL_PERMISSION_GROUPS;
  ruleRequired: readonly AdminOperation[];
};

type RoleAccessRow = { id: string; role: string; grants: unknown; version: number };
type HolderRow = {
  id: string;
  status: string;
  roleAssignments_on_user: Array<{ role: string; status: string }>;
  staff: { id: string; status: string; departmentRole: { status: string; moduleIds: unknown; department: { status: string } | null } | null } | null;
};

function grantStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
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

/** The Administrator may edit every role except the two protected built-in roles; only a Super Administrator may edit the Administrator. */
export function canEditBuiltInRole(actor: Actor, role: DevRole): boolean {
  if (role === "super_admin") return false;
  if (isSuperAdmin(actor)) return true;
  if (!hasActiveRole(actor, "admin")) return false;
  return role !== "admin";
}

export async function listBuiltInRoleAccess(actor: Actor): Promise<BuiltInRoleAccessList> {
  requireModuleAction(actor, "roles", "view");
  const rows = savedMap(await savedRows());
  return {
    roles: SYSTEM_ROLES.map((role) => {
      const row = rows.get(role);
      // The locked Super Administrator always shows every box and permission.
      const grants = role === "super_admin"
        ? [
            ...DELEGABLE_MODULES.flatMap((moduleId) => MODULE_ACTIONS.map((action) => crudGrant(moduleId, action))),
            ...[...BUILT_IN_OPERATIONS].map((operation) => `op:${operation}`),
          ]
        : normalizeAccessGrants(row ? grantStrings(row.grants) : getDefaultRoleGrantIds(role));
      return {
        role,
        label: ROLE_LABELS[role],
        locked: role === "super_admin",
        editable: canEditBuiltInRole(actor, role),
        saved: row !== undefined,
        version: row?.version ?? 0,
        grants,
        defaults: [...getDefaultRoleGrantIds(role)],
      };
    }),
    specials: SPECIAL_PERMISSION_GROUPS,
    ruleRequired: RULE_REQUIRED_OPERATIONS,
  };
}

/**
 * Whether a rule-required approval would have no active holder outside the locked
 * Super Administrator role. The locked role is always full and cannot be edited, so
 * it is not counted as the normal approval chain the warning protects.
 */
export function ruleRequiredWithoutHolder(identities: readonly DevIdentity[], operation: AdminOperation): boolean {
  return !identities.some((identity) => !identity.roles.includes("super_admin") && hasOperationPermission(identity, operation));
}

function activeIdentity(row: HolderRow, roleAccess: Partial<Record<DevRole, readonly string[]>>): DevIdentity {
  const roleAssignments = row.roleAssignments_on_user
    .filter((assignment) => assignment.status === "active" && SYSTEM_ROLES.includes(assignment.role as DevRole))
    .map((assignment) => ({ role: assignment.role as DevRole, status: "active" as const }));
  const departmentActive = row.staff?.status === "active"
    && row.staff.departmentRole?.status === "active"
    && row.staff.departmentRole.department?.status === "active";
  return {
    id: row.id,
    displayName: "",
    roles: roleAssignments.map((assignment) => assignment.role),
    roleAssignments,
    memberId: null,
    branchId: null,
    status: "active",
    staffId: row.staff?.id ?? null,
    departmentRoleModuleIds: departmentActive ? grantStrings(row.staff?.departmentRole?.moduleIds) : [],
    roleAccess,
  };
}

async function missingRuleRequiredHolders(
  role: DevRole,
  nextGrants: readonly string[],
): Promise<{ missing: AdminOperation[]; version: { id: string; version: number } | null }> {
  const result = await dbRead<{
    userAccounts: HolderRow[];
    systemRoleAccesses: RoleAccessRow[];
    roleAccessVersions: Array<{ id: string; version: number }>;
  }>(
    `query { userAccounts(where: { status: { eq: "active" } }) {
      id status
      roleAssignments_on_user { role status }
      staff { id status departmentRole { status moduleIds department { status } } }
    }
    systemRoleAccesses { id role grants version }
    roleAccessVersions(limit: 1) { id version } }`,
  );
  const access: Partial<Record<DevRole, readonly string[]>> = {};
  for (const row of result.systemRoleAccesses) {
    if (SYSTEM_ROLES.includes(row.role as DevRole)) access[row.role as DevRole] = grantStrings(row.grants);
  }
  access[role] = nextGrants;
  const identities = result.userAccounts.map((row) => activeIdentity(row, access));
  return {
    missing: RULE_REQUIRED_OPERATIONS.filter((operation) => ruleRequiredWithoutHolder(identities, operation)),
    version: result.roleAccessVersions[0] ?? null,
  };
}

export async function saveBuiltInRoleAccess(
  actor: Actor,
  role: DevRole,
  input: { grants: string[]; version: number; confirmNoHolder?: boolean },
): Promise<BuiltInRoleAccess> {
  requireModuleAction(actor, "roles", "edit");
  if (!SYSTEM_ROLES.includes(role)) throw new ApiError(404, "not_found", "Built-in role not found.");
  if (role === "super_admin") throw new ApiError(403, "forbidden", "The Super Administrator role is locked.");
  if (!canEditBuiltInRole(actor, role)) {
    throw new ApiError(403, "forbidden", "Only a Super Administrator can edit this role.");
  }
  if (!Array.isArray(input.grants)) throw new ApiError(422, "validation_failed", "The role grants are missing.");
  const grants = normalizeAccessGrants(input.grants);
  for (const grantId of grants) {
    if (grantId.startsWith("op:")) {
      const operation = grantId.slice(3) as AdminOperation;
      if (SUPER_ADMIN_ONLY_OPERATIONS.has(operation)) {
        throw new ApiError(403, "forbidden", `"${operation}" stays Super Administrator-only.`);
      }
    }
  }

  const rows = await savedRows();
  const row = savedMap(rows).get(role);
  const currentVersion = row?.version ?? 0;
  if (input.version !== currentVersion) {
    throw conflict("stale_role_access", "This role was changed by someone else. Reload and try again.");
  }
  // An edit may retain a grant the editor does not hold (for example the
  // Administrator keeping Finance's reconciliation grant). Only newly added
  // grants must stay inside the editor's own authority.
  const previousGrants = row ? grantStrings(row.grants) : getDefaultRoleGrantIds(role);
  const addedGrants = grants.filter((grant) => !previousGrants.includes(grant));
  assertCanDelegateAccess(actor, addedGrants);

  const { missing, version: globalVersion } = await missingRuleRequiredHolders(role, grants);
  if (missing.length > 0 && !input.confirmNoHolder) {
    throw new ApiError(
      409,
      "rule_required_holder",
      `This change leaves no active holder for: ${missing.join(", ")}. Confirm the warning to save it anyway.`,
      { operations: missing.join(",") },
    );
  }

  const previous = previousGrants.join(",");
  const now = nowIso();
  const nextVersion = currentVersion + 1;
  const data = {
    grants,
    version: nextVersion,
    updatedById: actor.userId,
    updatedAt: now,
  };
  const definitions = ["$now: Timestamp!"];
  const fields: string[] = [];
  const variables: Record<string, unknown> = { now };
  // A shared version row serializes saves across different roles. The holder check
  // above read that version with the role grids; if another save committed first,
  // this bump matches nothing and the whole save (including its audit) rolls back.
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
    fields.push('access: systemRoleAccess_updateMany(where: { id: { eq: $id }, version: { eq: $roleVersion } }, data: $d) @check(expr: "this == 1", message: "STALE_ROLE_ACCESS")');
    variables.id = row.id;
    variables.roleVersion = row.version;
    variables.d = data;
  } else {
    definitions.push("$d: SystemRoleAccess_Data!");
    fields.push("access: systemRoleAccess_insert(data: $d)");
    variables.d = { id: newId(), role, ...data };
  }
  try {
    await transact(actor, {
      variableDefinitions: definitions.join(", "),
      fields: fields.join("\n"),
      variables,
      audit: [{
        action: AUDIT_ACTIONS.ROLE_UPDATED,
        entityType: "system-role",
        entityId: role,
        details: {
          module: "organization",
          previousValue: previous,
          newValue: grants.join(","),
          ...(missing.length > 0 ? { warningConfirmed: missing.join(",") } : {}),
        },
      }],
      markers: { STALE_ROLE_ACCESS: conflict("stale_role_access", "This role access changed by someone else. Reload and try again.") },
    });
  } catch (error) {
    // Two first saves can both try to create the shared version row; one loses the
    // unique race and must reload exactly like a stale version.
    if (uniqueViolation(error)) throw conflict("stale_role_access", "This role access changed by someone else. Reload and try again.");
    throw error;
  }

  return {
    role,
    label: ROLE_LABELS[role],
    locked: false,
    editable: canEditBuiltInRole(actor, role),
    saved: true,
    version: currentVersion + 1,
    grants,
    defaults: [...getDefaultRoleGrantIds(role)],
  };
}
