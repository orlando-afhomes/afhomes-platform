import type { MockAsyncOptions } from "@/data/contracts/async-options";
import type { AdminOperation, SpecialPermissionGroup } from "@/modules/identity/permissions";
import type { DevRole } from "@/modules/identity/types";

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
  locked: boolean;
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
  specials: ReadonlyArray<SpecialPermissionGroup>;
  ruleRequired: readonly AdminOperation[];
  requests: RoleAccessRequestView[];
};

export interface RoleAccessRepository {
  list(options?: MockAsyncOptions): Promise<BuiltInRoleAccessList>;
  save(
    role: DevRole,
    input: { grants: string[]; version: number; confirmNoHolder?: boolean },
  ): Promise<BuiltInRoleAccess>;
  decide(id: string, decision: "approve" | "reject"): Promise<RoleAccessRequestView>;
}
