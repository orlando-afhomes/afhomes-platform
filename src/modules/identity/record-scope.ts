import type { DevIdentity } from "@/modules/identity/types";
import type { OrgMember } from "@/modules/organization/types";
import type { Customer } from "@/modules/customers/types";


import { activeRoles } from "./active-roles";
import { hasModuleAction, hasOperationPermission } from "./permissions";

export type MemberScope = { members: readonly OrgMember[] };
export type CustomerScope = { customers: readonly Pick<Customer, "id" | "ownerMemberId">[] };

/** Roles with unrestricted record scope in the mock repositories. */
export const BROAD_ROLES = new Set(["super_admin", "admin", "clerk"]);

/** Contracts, sales and payments are also visible to Finance without being in the sales team. */
export const BROAD_BUSINESS_ROLES = new Set(["super_admin", "admin", "finance", "clerk"]);

/** Own follows the closing seller. Team follows the sales attribution recorded on the deal. */
export function canSeeContractRecord(identity: DevIdentity, contract: { sellerMemberId?: string | null; genealogy: ReadonlyArray<{ memberId: string }> }): boolean {
  if (!isActiveIdentity(identity)) return false;
  if (hasOperationPermission(identity, "sales.viewAll")) return true;
  const memberId = identity.memberId;
  if (!memberId) return false;
  const own = contract.sellerMemberId === memberId;
  return (own && hasOperationPermission(identity, "sales.viewOwn")) ||
    (hasOperationPermission(identity, "sales.viewTeam") && (own || (contract.genealogy ?? []).some((entry) => entry.memberId === memberId)));
}

export function canRequestNonStandardLevelChange(identity: DevIdentity, contract: Parameters<typeof canSeeContractRecord>[1]): boolean {
  if (!hasModuleAction(identity, "sales", "view") || !canSeeContractRecord(identity, contract)) return false;
  return hasModuleAction(identity, "sales", "edit") || hasOperationPermission(identity, "sales.viewOwn") || hasOperationPermission(identity, "sales.viewTeam");
}

export function canConfirmNonStandardLevelChange(identity: DevIdentity, approvedBy: string | null): boolean {
  if (identity.id === approvedBy) return activeRoles(identity).includes("super_admin");
  return hasOperationPermission(identity, "finance.verify");
}

export function isActiveIdentity(identity: DevIdentity) {
  return identity.status === "active";
}

export function activeIdentityRoles(identity: DevIdentity): string[] {
  if (!isActiveIdentity(identity)) return [];
  return activeRoles(identity);
}

/** A Clerk can correct only the receipt they entered. Office administrators retain their override. */
export function canCorrectPayment(identity: DevIdentity, submittedBy: string): boolean {
  return isActiveIdentity(identity) && (identity.id === submittedBy || hasOperationPermission(identity, "finance.verify"));
}

/** Everyone below `memberId`. One pass groups people by parent, then a walk collects them, so 14,000 sellers stay fast. */
export function getDescendantIds(memberId: string, members: readonly OrgMember[], visited = new Set<string>()): Set<string> {
  const childrenByParent = new Map<string, OrgMember[]>();
  for (const member of members) {
    if (!member.parentId) continue;
    const list = childrenByParent.get(member.parentId);
    if (list) list.push(member);
    else childrenByParent.set(member.parentId, [member]);
  }
  const result = new Set<string>();
  const pending = [memberId];
  while (pending.length > 0) {
    const current = pending.pop()!;
    for (const child of childrenByParent.get(current) ?? []) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      result.add(child.id);
      pending.push(child.id);
    }
  }
  return result;
}

export function getVisibleMemberIds(identity: DevIdentity, store: MemberScope): Set<string> {
  if (!isActiveIdentity(identity)) return new Set();
  if (hasOperationPermission(identity, "customers.viewAll")) {
    return new Set(store.members.map((member) => member.id));
  }
  const member = identity.memberId ? store.members.find((item) => item.id === identity.memberId) : null;
  const own = hasOperationPermission(identity, "sales.viewOwn") || hasOperationPermission(identity, "sales.viewTeam");
  const team = hasOperationPermission(identity, "sales.viewTeam");
  if (!member || (!own && !team)) return new Set();
  const visible = new Set<string>([member.id]);
  if (team) {
    for (const descendant of getDescendantIds(member.id, store.members)) visible.add(descendant);
  }
  return visible;
}

export function getCustomerScopeOwners(identity: DevIdentity, store: MemberScope): Set<string> {
  if (!isActiveIdentity(identity) || !identity.memberId) return new Set();
  const owners = hasOperationPermission(identity, "customers.viewDownline")
    ? getDescendantIds(identity.memberId, store.members) : new Set<string>();
  if (hasOperationPermission(identity, "customers.viewOwn")) owners.add(identity.memberId);
  return owners;
}

export function getVisibleCustomerIds(identity: DevIdentity, store: CustomerScope, visibleMembers: Set<string>): Set<string> {
  if (!isActiveIdentity(identity)) return new Set();
  if (hasOperationPermission(identity, "customers.viewAll")) {
    return new Set(store.customers.map((customer) => customer.id));
  }
  const own = hasOperationPermission(identity, "customers.viewOwn");
  const downline = hasOperationPermission(identity, "customers.viewDownline");
  return new Set(store.customers.filter(({ ownerMemberId }) => ownerMemberId !== null && (
    ownerMemberId === identity.memberId ? own : (downline && visibleMembers.has(ownerMemberId))
  )).map(({ id }) => id));
}

export function canManageCustomers(identity: DevIdentity) {
  return isActiveIdentity(identity) && (hasModuleAction(identity, "customers", "edit") || hasOperationPermission(identity, "customers.draft"));
}

export type UplineSummary = {
  id: string;
  displayName: string;
  designation: string;
};

export function getUplineSummaries(identity: DevIdentity, store: MemberScope): UplineSummary[] {
  if (!isActiveIdentity(identity)) return [];
  const member = identity.memberId ? store.members.find((item) => item.id === identity.memberId) : null;
  if (!member) return [];
  const result: UplineSummary[] = [];
  const visited = new Set<string>();
  let current = member.parentId ? store.members.find((item) => item.id === member.parentId) : null;
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    result.push({ id: current.id, displayName: current.displayName, designation: current.designation });
    current = current.parentId ? store.members.find((item) => item.id === current!.parentId) : null;
  }
  return result;
}
