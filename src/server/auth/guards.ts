import "server-only";
import { ApiError } from "@/server/api/errors";
import { activeRoles } from "@/modules/identity/active-roles";
import {
  ALL_OPERATIONS,
  DELEGABLE_MODULES,
  DELEGABLE_OPERATIONS,
  getGrantedModuleIds,
  getRoleModuleGrants,
  hasModuleAction,
  hasOperationPermission,
  parseCrudGrant,
  SUPER_ADMIN_ONLY_OPERATIONS,
  VIP_DOCUMENT_PRINT_OPERATION,
  VIEW_ONLY_MODULES,
  type AdminModuleId,
  type AdminOperation,
} from "@/modules/identity/permissions";
import type { DevRole } from "@/modules/identity/types";
import type { Actor } from "@/server/auth/actor";

/** Organization guard messages shared with the API and the policies the screens render. */
export const SELF_MODIFICATION_ERROR = "You cannot change your own roles, department, permissions, or account status.";
export const PROTECTED_ROLE_ERROR = "The protected Super Admin role can only be managed by a Super Administrator.";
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

/** Modules the actor effectively holds: system roles plus active department-role grants. */
export function actorModules(actor: Actor): Set<AdminModuleId> {
  return getGrantedModuleIds(actor.identity);
}

export function canManageRoleGrants(actor: Actor, role: { moduleIds: readonly string[]; isProtected?: boolean }): boolean {
  try {
    assertCanManageRoleGrants(actor, role);
    return true;
  } catch {
    return false;
  }
}

/** Assigning, changing, reactivating or deleting a role needs authority over everything it confers. */
export function assertCanManageRoleGrants(actor: Actor, role: { moduleIds: readonly string[]; isProtected?: boolean }): void {
  if (role.isProtected && !isSuperAdmin(actor)) throw new ApiError(403, "forbidden", PROTECTED_ROLE_ERROR);
  // Handing out or managing a role also needs every box and operation the role carries.
  assertCanDelegateAccess(
    actor,
    role.moduleIds.filter((id) => id.startsWith("crud:") || id.startsWith("op:") || DELEGABLE.has(id as AdminModuleId)),
    { departmentRole: true },
  );
}

function assertCanDesignateVipDocumentPrinting(actor: Actor): void {
  if (!hasOperationPermission(actor.identity, "organization.roles.manage")) {
    throw new ApiError(403, "outside_scope", "Print VIP Documents is outside the acting account's authorized scope.");
  }
}

/** Department roles can delegate only listed operations and modules within the actor's authority. */
export function assertCanDelegate(actor: Actor, moduleIds: readonly string[]): void {
  const granted = actorModules(actor);
  for (const moduleId of moduleIds) {
    const operation = DELEGABLE_OPERATIONS.find((entry) => entry.id === moduleId);
    if (operation) {
      // VIP document printing is designated by the role managers even though they do not print.
      if (operation.operation === VIP_DOCUMENT_PRINT_OPERATION) {
        assertCanDesignateVipDocumentPrinting(actor);
        continue;
      }
      if (!hasOperationPermission(actor.identity, operation.operation)) {
        throw new ApiError(403, "outside_scope", `"${operation.label}" is outside the acting account's authorized scope.`);
      }
      continue;
    }
    if (!DELEGABLE.has(moduleId as AdminModuleId)) {
      throw new ApiError(422, "module_not_delegable", `Module "${moduleId}" cannot be delegated through a department role.`);
    }
    if (!granted.has(moduleId as AdminModuleId)) {
      throw new ApiError(403, "outside_scope", `Module "${moduleId}" is outside the acting account's authorized scope.`);
    }
  }
}

/**
 * The same bounded-delegation rule for the full grid: `crud:` boxes, `op:` special
 * permissions and legacy plain module ids. The locked Super Administrator is the
 * only holder of the Super Administrator-only operations; no one may pass them on.
 */
export function assertCanDelegateAccess(actor: Actor, grantIds: readonly string[], scope: { departmentRole?: boolean } = {}): void {
  for (const grantId of grantIds) {
    if (grantId.startsWith("op:")) {
      const operation = grantId.slice(3) as AdminOperation;
      if (operation === VIP_DOCUMENT_PRINT_OPERATION) {
        if (!scope.departmentRole) throw new ApiError(422, "invalid_grant", "Print VIP Documents can only be granted through a department role.");
        assertCanDesignateVipDocumentPrinting(actor);
        continue;
      }
      if (!ALL_OPERATIONS.has(operation)) {
        throw new ApiError(422, "invalid_grant", `Operation "${operation}" does not exist.`);
      }
      if (SUPER_ADMIN_ONLY_OPERATIONS.has(operation) && !isSuperAdmin(actor)) {
        throw new ApiError(403, "forbidden", `"${operation}" is reserved for the Super Administrator.`);
      }
      if (!hasOperationPermission(actor.identity, operation)) {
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

/** Administrator and Super Administrator roles are reserved for a Super Administrator; others stay inside the actor's modules. */
export function assertCanAssignSystemRole(actor: Actor, role: DevRole): void {
  if (role === "super_admin" || role === "admin") {
    if (!isSuperAdmin(actor)) {
      throw new ApiError(403, "forbidden", "Only a Super Administrator can assign or revoke the Administrator or Super Administrator role.");
    }
    return;
  }
  if (isSuperAdmin(actor)) return;
  const granted = actorModules(actor);
  if (getRoleModuleGrants(role).some((moduleId) => !granted.has(moduleId))) {
    throw new ApiError(403, "outside_scope", `Role "${role}" grants authority outside the acting account's scope.`);
  }
}

export function canAssignSystemRole(actor: Actor, role: DevRole): boolean {
  try {
    assertCanAssignSystemRole(actor, role);
    return true;
  } catch {
    return false;
  }
}
