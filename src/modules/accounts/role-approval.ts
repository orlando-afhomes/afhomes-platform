import type { Account } from "@/modules/accounts/types";
import { customRoleIdOf } from "@/modules/identity/permissions";

/** Operation a non-Super account holds to request manual account role changes. */
export const ROLE_ASSIGN_REQUEST_OPERATION = "organization.roles.assign.request" as const;

export const CUSTOM_ROLE_PREFIX = "custom:";

export type RoleChangeAction = "assign" | "remove";
export type RoleApprovalStatus = "pending" | "approved" | "rejected";
/** Manual account-screen requests need organization.roles.assign.request; workflow requests come from provisioning and Sales Network actions. */
export type RoleApprovalSource = "manual" | "workflow";

/** Canonical `custom:<32hex>` assignment string, or null when the value is not a custom role. */
export function customRoleAssignment(role: string): string | null {
  const id = customRoleIdOf(role);
  return id ? `${CUSTOM_ROLE_PREFIX}${id}` : null;
}

export function isCustomRoleAssignment(role: string): boolean {
  return customRoleIdOf(role) !== null;
}

/** One pending or decided manual account role assignment/removal request. */
export type RoleApprovalView = {
  id: string;
  userId: string;
  userName: string;
  role: string;
  roleName: string;
  action: RoleChangeAction;
  status: RoleApprovalStatus;
  source: RoleApprovalSource;
  baseStatus: string | null;
  baseRoleVersion: number | null;
  requestedById: string;
  requestedByName: string;
  requestedAt: string;
  decidedById: string | null;
  decidedAt: string | null;
};

export type CustomRoleChoice = {
  id: string;
  /** `custom:<id>` string used in RoleAssignment and requests. */
  role: string;
  name: string;
  status: "active" | "deactivated";
  /** The acting account may assign or remove this custom role. */
  manageable: boolean;
};

export type RoleApprovalBoard = {
  approvals: RoleApprovalView[];
  customRoles: CustomRoleChoice[];
  /** Active Super Administrator or holder of organization.roles.assign.request. */
  canRequest: boolean;
  isSuperAdmin: boolean;
};

export type AccountRoleChangeResult = {
  account: Account;
  pendingApproval: boolean;
  approval: RoleApprovalView | null;
};
