import type { MockAsyncOptions } from "@/data/contracts/async-options";
import type { Account, AccountPolicies, AccountStatus } from "@/modules/accounts/types";
import type { AccountRoleChangeResult, RoleApprovalBoard, RoleApprovalView } from "@/modules/accounts/role-approval";

export interface AccountRepository {
  list(options?: MockAsyncOptions): Promise<Account[]>;
  getPolicies(options?: MockAsyncOptions): Promise<AccountPolicies>;
  getById(id: string, options?: MockAsyncOptions): Promise<Account | null>;
  create(input: { displayName: string; email: string; roleIds: string[]; departmentId?: string | null }, options?: MockAsyncOptions): Promise<Account>;
  update(id: string, input: { displayName?: string; email?: string; departmentId?: string | null }, options?: MockAsyncOptions): Promise<Account>;
  assignRole(id: string, role: string, options?: MockAsyncOptions): Promise<AccountRoleChangeResult>;
  revokeRole(id: string, role: string, options?: MockAsyncOptions): Promise<AccountRoleChangeResult>;
  listRoleApprovals(options?: MockAsyncOptions): Promise<RoleApprovalBoard>;
  decideRoleApproval(id: string, decision: "approve" | "reject", options?: MockAsyncOptions): Promise<RoleApprovalView>;
  updateStatus(id: string, status: AccountStatus, options?: MockAsyncOptions): Promise<Account>;
  /** Requests a Firebase password-reset email, including for the signed-in user; no password is generated, shown or audited. */
  requestPasswordReset(id: string, options?: MockAsyncOptions): Promise<{ message: string; email?: string; resetLink?: string }>;
  /** Removes an inactive, unlinked, non-protected account the actor has authority over. */
  delete(id: string, options?: MockAsyncOptions): Promise<void>;
}
