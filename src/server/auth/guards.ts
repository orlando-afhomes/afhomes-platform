import "server-only";
import { ApiError } from "@/server/api/errors";
import { activeRoles } from "@/modules/identity/active-roles";
import {
  ACCESS_MANAGEMENT_OPERATIONS,
  ALL_OPERATIONS,
  DELEGABLE_MODULES,
  getGrantedModuleIds,
  getRoleGrantIds,
  hasModuleAction,
  hasOperationPermission,
  parseCrudGrant,
  RECORD_SCOPE_GROUPS,
  SUPER_ADMIN_ONLY_OPERATIONS,
  VIEW_ONLY_MODULES,
  type AdminModuleId,
  type AdminOperation,
} from "@/modules/identity/permissions";
import type { DevRole } from "@/modules/identity/types";
import type { Actor } from "@/server/auth/actor";

/** Organization guard messages shared with the API and the policies the screens render. */
export const SELF_MODIFICATION_ERROR = "You cannot change your own roles, department, permissions, or account status.";
export const PROTECTED_STAFF_ERROR = "Protected Super Administrator records can only be changed by a Super Administrator.";
export const PROTECTED_ACCOUNT_ERROR = "Protected Super Administrator account. Only a Super Administrator can change it.";
export const LAST_SUPER_ADMIN_ERROR = "The last active Super Administrator cannot be removed.";
export const OWN_ACCOUNT_ERROR = "This is your own account. Another administrator must change its roles or status.";
export const LINKED_ACCOUNT_ERROR = "Linked to a staff record. Name and email are managed in Staff Management.";
export const ADMIN_ACTIVATION_ERROR = "Only an Administrator or Super Administrator can activate an Administrator account.";

const DELEGABLE = new Set<AdminModuleId>(DELEGABLE_MODULES);

export function hasActiveRole(actor: Actor, role: DevRole): boolean {
  return activeRoles(actor.identity).includes(role);
}

export function isSuperAdmin(actor: Actor): boolean {
  return hasActiveRole(actor, "super_admin");
}

/** Modules the actor effectively holds: active System role grants plus active Custom roles. */
export function actorModules(actor: Actor): Set<AdminModuleId> {
  return getGrantedModuleIds(actor.identity);
}

/**
 * The same bounded-delegation rule for the full grid: `crud:` boxes, `op:` special
 * permissions and legacy plain module ids. The locked Super Administrator is the
 * only holder of the Super Administrator-only operations; no one may pass them on.
 */
export function assertCanDelegateAccess(actor: Actor, grantIds: readonly string[]): void {
  for (const grantId of grantIds) {
    if (grantId.startsWith("op:")) {
      const operation = grantId.slice(3) as AdminOperation;
      if (!ALL_OPERATIONS.has(operation)) {
        throw new ApiError(422, "invalid_grant", `Operation "${operation}" does not exist.`);
      }
      if (SUPER_ADMIN_ONLY_OPERATIONS.has(operation)) {
        throw new ApiError(403, "forbidden", `"${operation}" is reserved for the Super Administrator and cannot be assigned to a role.`);
      }
      if (ACCESS_MANAGEMENT_OPERATIONS.has(operation) && !isSuperAdmin(actor)) {
        throw new ApiError(403, "forbidden", `"${operation}" can only be assigned by a Super Administrator.`);
      }
      const scope = RECORD_SCOPE_GROUPS.find(({ operations }) => operations.some((entry) => entry.operation === operation));
      const coversScope = scope?.operations.slice(scope.operations.findIndex((entry) => entry.operation === operation) + 1)
        .some((entry) => hasOperationPermission(actor.identity, entry.operation));
      if (!coversScope && !hasOperationPermission(actor.identity, operation)) {
        throw new ApiError(403, "outside_scope", `"${operation}" is outside the acting account's authorized scope.`);
      }
      continue;
    }
    const crud = parseCrudGrant(grantId);
    if (crud) {
      if (!DELEGABLE.has(crud.moduleId)) {
        throw new ApiError(422, "module_not_delegable", `Module "${crud.moduleId}" cannot be delegated.`);
      }
      if (VIEW_ONLY_MODULES.has(crud.moduleId) && crud.action !== "view") {
        throw new ApiError(422, "invalid_grant", `Module "${crud.moduleId}" is view-only.`);
      }
      if (!hasModuleAction(actor.identity, crud.moduleId, crud.action)) {
        throw new ApiError(403, "outside_scope", `"${grantId}" is outside the acting account's authorized scope.`);
      }
      continue;
    }
    if (!DELEGABLE.has(grantId as AdminModuleId)) {
      throw new ApiError(422, "module_not_delegable", `Module "${grantId}" cannot be delegated.`);
    }
    if (!hasModuleAction(actor.identity, grantId as AdminModuleId, "view")) {
      throw new ApiError(403, "outside_scope", `Module "${grantId}" is outside the acting account's authorized scope.`);
    }
  }
}

/** Reserved roles require Super Administrator; other roles cannot pass on authority the requester lacks. */
export function assertCanAssignSystemRole(actor: Actor, role: DevRole, grants = getRoleGrantIds(actor.identity, role)): void {
  if (role === "super_admin" || role === "admin") {
    if (!isSuperAdmin(actor)) {
      throw new ApiError(403, "forbidden", "Only a Super Administrator can assign or revoke the Administrator or Super Administrator role.");
    }
    return;
  }
  if (isSuperAdmin(actor)) return;
  if (actor.identity.roleAccessUnavailable) {
    throw new ApiError(403, "outside_scope", "Current System role access could not be verified.");
  }
  assertCanDelegateAccess(actor, grants);
}

export function canAssignSystemRole(actor: Actor, role: DevRole): boolean {
  try {
    assertCanAssignSystemRole(actor, role);
    return true;
  } catch {
    return false;
  }
}
