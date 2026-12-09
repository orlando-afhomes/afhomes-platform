import "server-only";
import { ApiError } from "@/server/api/errors";
import { listAll } from "@/server/db";
import type { Actor } from "@/server/auth/actor";
import { getGrantedModuleIds, hasModuleAction, hasOperationPermission, type AdminModuleId, type AdminOperation, type ModuleAction } from "@/modules/identity/permissions";
import { getVisibleMemberIds } from "@/modules/identity/record-scope";
import type { OrgMember } from "@/modules/organization/types";

/** 403 unless the actor's active roles grant the operation. Reuses the same grant tables as the screens. */
export function requireOperation(actor: Actor, operation: AdminOperation): void {
  if (!hasOperationPermission(actor.identity, operation)) {
    throw new ApiError(403, "forbidden", "You do not have permission to do this.");
  }
}

/** 403 unless the actor's active roles grant the module that owns the surface (its View box). */
export function requireModule(actor: Actor, moduleId: AdminModuleId): void {
  if (!getGrantedModuleIds(actor.identity).has(moduleId)) {
    throw new ApiError(403, "forbidden", "You do not have permission to do this.");
  }
}

/**
 * 403 unless the actor holds the module's View, Create, Edit or Delete box
 * (owner decision, 2026-12-09). Create, Edit and Delete imply View.
 */
export function requireModuleAction(actor: Actor, moduleId: AdminModuleId, action: ModuleAction): void {
  if (!hasModuleAction(actor.identity, moduleId, action)) {
    throw new ApiError(403, "forbidden", "You do not have permission to do this.");
  }
}

/** 403 unless at least one of the modules that legitimately reads the same data is granted. */
export function requireAnyModule(actor: Actor, moduleIds: readonly AdminModuleId[]): void {
  const granted = getGrantedModuleIds(actor.identity);
  if (!moduleIds.some((moduleId) => granted.has(moduleId))) {
    throw new ApiError(403, "forbidden", "You do not have permission to do this.");
  }
}

type MemberRow = { id: string; displayName: string; designation: string; branchId: string; status: string; parent: { id: string } | null };

// Fields record scope needs. The rest of OrgMember is not read from the database yet.
const SCOPE_FIELDS = "id displayName designation branchId status parent { id }";
const toScopeMember = (row: MemberRow) => ({
  id: row.id,
  displayName: row.displayName,
  designation: row.designation,
  branchId: row.branchId,
  status: row.status,
  parentId: row.parent?.id ?? null,
}) as unknown as OrgMember;

export async function loadScopeMembers(): Promise<OrgMember[]> {
  return (await listAll<MemberRow>("members", SCOPE_FIELDS)).map(toScopeMember);
}

/** Only the named members, for office roles that see everyone and need nothing but the records a request names. */
export async function loadScopeMembersByIds(ids: readonly string[]): Promise<OrgMember[]> {
  if (ids.length === 0) return [];
  const rows = await listAll<MemberRow>("members", SCOPE_FIELDS, { where: "{ id: { in: $ids } }", variableDefinitions: "$ids: [UUID!]!", variables: { ids: [...ids] } });
  return rows.map(toScopeMember);
}

/** Members the actor may see: everyone for office roles, the downline for IST, themselves for OST. */
export async function visibleMemberIdsFor(actor: Actor): Promise<Set<string>> {
  return getVisibleMemberIds(actor.identity, { members: await loadScopeMembers() });
}
